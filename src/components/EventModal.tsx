import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { scrollBehavior } from '../utils/motion'
import { Modal } from './Modal'
import { motion } from 'framer-motion'
import type { VspoEvent, VspoEventType } from '../utils/dateUtils'
import { members } from '../utils/dateUtils'
import type { UiLang } from '../utils/i18n'
import { t } from '../utils/i18n'
import {
  type EventListGroup,
  type EventListItem,
  filterEventItems,
  getEventModalCardDomId,
  getEventModalCardKey,
  groupArchiveByYear,
  groupEventsByTimelineWindow,
} from '../utils/eventModalUtils'
import type { EventPreview } from './EventActionModal'
import { EventCard } from './EventCard'
import { EventFilterBar } from './EventFilterBar'

type EventModalProps = {
  isOpen: boolean
  onClose: () => void
  onSelectEvent: (event: VspoEvent) => void
  uiLang: UiLang
  currentEvent: VspoEvent
  events: VspoEvent[]
  nowTime: number
  onPreview: (preview: EventPreview) => void
  vfxEnabled: boolean
}

function itemKey({ event, stream }: EventListItem): string {
  const key = getEventModalCardKey(event)
  return stream ? `${key}-${stream.video_id}` : key
}

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
}

function EventModalInner({
  isOpen,
  onClose,
  onSelectEvent,
  uiLang,
  currentEvent,
  events,
  nowTime,
  onPreview,
  vfxEnabled,
}: EventModalProps) {
  const [selectedGens, setSelectedGens] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedTypes, setSelectedTypes] = useState<VspoEventType[]>([])
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([])
  const [sortAscending, setSortAscending] = useState(true)
  const [isGenDropdownOpen, setIsGenDropdownOpen] = useState(false)
  const genDropdownRef = useRef<HTMLDivElement>(null)

  const allGenerations = useMemo(() => {
    const gens = new Set<string>()
    members.forEach((member) => {
      if (member.generation) {
        gens.add(member.generation)
      }
    })
    return Array.from(gens).sort()
  }, [])

  const { groups, resultCount } = useMemo(() => {
    const { upcoming, archive } = filterEventItems(
      events,
      {
        query: searchQuery,
        memberIds: selectedMemberIds,
        types: selectedTypes,
        generations: selectedGens,
      },
      nowTime,
      uiLang,
    )
    // 由近到遠：未來活動依日期遞增，過去紀錄依日期遞減；反向時整份倒過來
    const nearestFirst: EventListGroup[] = [
      ...groupEventsByTimelineWindow(upcoming, new Date(nowTime), uiLang).map(
        ({ key, label, events: list }) => ({
          key,
          label,
          items: list.map((event) => ({ event })),
        }),
      ),
      ...groupArchiveByYear(archive, uiLang),
    ]
    return {
      groups: sortAscending
        ? nearestFirst
        : nearestFirst
            .map((group) => ({ ...group, items: [...group.items].reverse() }))
            .reverse(),
      resultCount: upcoming.length + archive.length,
    }
  }, [events, searchQuery, selectedMemberIds, selectedTypes, selectedGens, nowTime, uiLang, sortAscending])

  const hasActiveFilters =
    searchQuery !== '' || selectedMemberIds.length > 0 ||
    selectedTypes.length > 0 || selectedGens.length > 0

  const currentEventKey = getEventModalCardKey(currentEvent)

  const scrollToCurrentEvent = useCallback(() => {
    const el = document.getElementById(getEventModalCardDomId(currentEventKey))
    el?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })
  }, [currentEventKey])

  const toggleGeneration = useCallback((gen: string) => {
    setSelectedGens((prev) => toggleValue(prev, gen))
  }, [])

  const toggleAllGenerations = useCallback(() => {
    setSelectedGens((prev) =>
      prev.length === allGenerations.length ? [] : [...allGenerations],
    )
  }, [allGenerations])

  const toggleMember = useCallback((memberId: string) => {
    setSelectedMemberIds((prev) => toggleValue(prev, memberId))
  }, [])

  const toggleType = useCallback((type: VspoEventType) => {
    setSelectedTypes((prev) => toggleValue(prev, type))
  }, [])

  const clearFilters = useCallback(() => {
    setSearchQuery('')
    setSelectedMemberIds([])
    setSelectedTypes([])
    setSelectedGens([])
  }, [])

  const handleSelect = useCallback(
    ({ event, stream }: EventListItem) => {
      if (stream) onPreview({ event, video: { id: stream.video_id, title: stream.title } })
      else onSelectEvent(event)
    },
    [onPreview, onSelectEvent],
  )

  const toggleSort = useCallback(() => {
    setSortAscending((v) => !v)
  }, [])

  useEffect(() => {
    if (!isOpen) return
    scrollToCurrentEvent()
  }, [isOpen, currentEventKey, scrollToCurrentEvent])

  useEffect(() => {
    if (!isGenDropdownOpen) return
    const onMouseDown = (e: MouseEvent) => {
      const el = genDropdownRef.current
      if (el && !el.contains(e.target as Node)) {
        setIsGenDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [isGenDropdownOpen])

  const tr = (key: string) => t(uiLang, key)

  return (
    <Modal isOpen={isOpen} onClose={onClose} label={tr('eventModal.title')}>
      <div className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center p-4">
        <motion.div
          className="pointer-events-auto flex h-[88dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900/95 text-white shadow-2xl backdrop-blur-md"
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
        >
          <div className="relative z-[100] flex shrink-0 flex-col border-b border-white/10 bg-slate-900/95 backdrop-blur-sm">
            <div className="relative z-[50] flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2 md:px-6 md:pt-4 md:pb-3">
              <h2
                id="event-modal-title"
                className="text-lg font-bold tracking-tight md:text-2xl"
              >
                {tr('eventModal.title')}
              </h2>
              <button
                type="button"
                onClick={onClose}
                className="-mr-2 shrink-0 p-2 text-white/70 transition-transform transition-colors hover:text-white active:scale-95"
                aria-label={tr('eventModal.close')}
              >
                <svg
                  className="h-6 w-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <EventFilterBar
              uiLang={uiLang}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onScrollToCurrent={scrollToCurrentEvent}
              sortAscending={sortAscending}
              onToggleSort={toggleSort}
              genDropdownRef={genDropdownRef}
              isGenDropdownOpen={isGenDropdownOpen}
              onGenDropdownOpenChange={setIsGenDropdownOpen}
              allGenerations={allGenerations}
              selectedGens={selectedGens}
              onToggleGeneration={toggleGeneration}
              onToggleAllGenerations={toggleAllGenerations}
              selectedMemberIds={selectedMemberIds}
              onToggleMember={toggleMember}
              selectedTypes={selectedTypes}
              onToggleType={toggleType}
              resultCount={resultCount}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearFilters}
            />
          </div>

          <div className="relative z-0 isolate min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
            {resultCount === 0 ? (
              <p className="py-12 text-center text-sm text-white/70">
                {tr('eventModal.empty')}
              </p>
            ) : (
              <div className="space-y-8">
                {groups.map((group) => (
                  <section key={group.key} className="space-y-3">
                    <h3 className="flex items-center gap-3 text-sm font-bold text-cyan-200">
                      <span>{group.label}</span>
                      <span className="text-xs font-semibold tabular-nums text-white/60">
                        {group.items.length}
                      </span>
                      <span className="h-px flex-1 bg-white/15" aria-hidden />
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:gap-4 lg:grid-cols-3">
                      {group.items.map((item) => {
                        const key = itemKey(item)
                        return (
                          <EventCard
                            key={key}
                            item={item}
                            isCurrent={key === currentEventKey}
                            onSelect={handleSelect}
                            uiLang={uiLang}
                            domId={getEventModalCardDomId(key)}
                            beamAnimated={vfxEnabled}
                          />
                        )
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </Modal>
  )
}

export const EventModal = memo(EventModalInner)
