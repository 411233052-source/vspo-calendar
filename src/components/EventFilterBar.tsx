import { memo } from 'react'
import type { RefObject } from 'react'
import type { VspoEventType } from '../utils/dateUtils'
import { EVENT_TYPE_FILTERS } from '../utils/eventModalUtils'
import { getEventTypeLabel, getEventVisualMeta } from '../utils/eventVisuals'
import type { UiLang } from '../utils/i18n'
import { interpolate, t } from '../utils/i18n'
import { GooeyChips } from './Gooey'
import { MemberCombobox } from './MemberCombobox'

type EventFilterBarProps = {
  uiLang: UiLang
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  selectedMemberIds: string[]
  onToggleMember: (memberId: string) => void
  onScrollToCurrent: () => void
  sortAscending: boolean
  onToggleSort: () => void
  genDropdownRef: RefObject<HTMLDivElement | null>
  isGenDropdownOpen: boolean
  onGenDropdownOpenChange: (open: boolean) => void
  allGenerations: string[]
  selectedGens: string[]
  onToggleGeneration: (gen: string) => void
  onToggleAllGenerations: () => void
  selectedTypes: VspoEventType[]
  onToggleType: (type: VspoEventType) => void
  resultCount: number
  hasActiveFilters: boolean
  onClearFilters: () => void
}

const TOOL_BUTTON_CLASS =
  'flex h-10 min-w-10 items-center justify-center whitespace-nowrap rounded-lg border border-slate-600 bg-slate-800/90 px-3 text-sm font-semibold text-white/90 transition-transform hover:bg-slate-700 active:scale-95'

function EventFilterBarInner({
  uiLang,
  searchQuery,
  onSearchQueryChange,
  selectedMemberIds,
  onToggleMember,
  onScrollToCurrent,
  sortAscending,
  onToggleSort,
  genDropdownRef,
  isGenDropdownOpen,
  onGenDropdownOpenChange,
  allGenerations,
  selectedGens,
  onToggleGeneration,
  onToggleAllGenerations,
  selectedTypes,
  onToggleType,
  resultCount,
  hasActiveFilters,
  onClearFilters,
}: EventFilterBarProps) {
  const tr = (key: string) => t(uiLang, key)
  const sortLabel = tr(sortAscending ? 'eventModal.sortTitleAsc' : 'eventModal.sortTitleDesc')
  const typeOptions = EVENT_TYPE_FILTERS.map((type) => ({
    value: type,
    label: (
      <>
        <span aria-hidden>{getEventVisualMeta(type).icon}</span>
        <span className="truncate">{getEventTypeLabel(type, uiLang)}</span>
      </>
    ),
  }))

  return (
    <div className="relative z-[50] flex shrink-0 flex-col gap-2.5 px-4 pb-3 md:px-6 md:pb-4">
      <div className="relative z-10 flex flex-wrap items-start gap-2">
        <MemberCombobox
          uiLang={uiLang}
          query={searchQuery}
          onQueryChange={onSearchQueryChange}
          selectedIds={selectedMemberIds}
          onToggleMember={onToggleMember}
        />

        <div className="relative" ref={genDropdownRef}>
          <button
            type="button"
            onClick={() => onGenDropdownOpenChange(!isGenDropdownOpen)}
            aria-expanded={isGenDropdownOpen}
            className={TOOL_BUTTON_CLASS}
          >
            {tr('eventModal.gen')} ({selectedGens.length}/{allGenerations.length})
          </button>
          {isGenDropdownOpen ? (
            <div className="absolute left-0 top-full z-10 mt-1.5 flex w-56 flex-col gap-1 rounded-lg border border-slate-600 bg-slate-900 p-1 shadow-2xl md:left-auto md:right-0">
              <button
                type="button"
                onClick={onToggleAllGenerations}
                className="w-full rounded-md px-3 py-2 text-left text-xs font-semibold text-cyan-200 hover:bg-slate-700"
              >
                {selectedGens.length === allGenerations.length
                  ? tr('eventModal.deselectAllGen')
                  : tr('eventModal.selectAllGen')}
              </button>
              {allGenerations.map((gen) => {
                const isSelected = selectedGens.includes(gen)
                return (
                  <button
                    type="button"
                    key={gen}
                    aria-pressed={isSelected}
                    onClick={() => onToggleGeneration(gen)}
                    className={`w-full rounded-md px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-sky-700 text-white'
                        : 'bg-slate-800 text-white/90 hover:bg-slate-700'
                    }`}
                  >
                    {gen}
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onToggleSort}
          className={TOOL_BUTTON_CLASS}
          title={sortLabel}
          aria-label={sortLabel}
        >
          ↑↓
        </button>

        <button
          type="button"
          onClick={onScrollToCurrent}
          className={TOOL_BUTTON_CLASS}
          title={tr('eventModal.scrollToCurrent')}
          aria-label={tr('eventModal.scrollToCurrent')}
        >
          ◎
        </button>
      </div>

      <GooeyChips
        label={tr('eventModal.typeLabel')}
        options={typeOptions}
        selected={selectedTypes}
        onToggle={onToggleType}
        gridClassName="grid-cols-6 sm:grid-cols-5 [&>*]:col-span-2 sm:[&>*]:col-span-1 [&>*:nth-child(n+4)]:col-span-3 sm:[&>*:nth-child(n+4)]:col-span-1"
      />

      <div className="flex min-h-7 items-center justify-between gap-3 text-xs text-white/70">
        <span aria-live="polite">
          {interpolate(tr('eventModal.resultCount'), { n: resultCount })}
        </span>
        {hasActiveFilters ? (
          <button
            type="button"
            onClick={onClearFilters}
            className="min-h-7 rounded-md border border-cyan-400/40 px-2.5 font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/15 hover:text-white"
          >
            {tr('eventModal.clearFilters')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export const EventFilterBar = memo(EventFilterBarInner)
