import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { getJSTDayStart } from '../utils/dateUtils'
import type { HistoryRecord } from '../utils/historyTimeline'
import { getMemberName, interpolate, t, type UiLang } from '../utils/i18n'
import { resolveMemberGlowHex } from '../utils/memberGlowColors'
import { getOutfitRecords, OUTFIT_YEARS } from '../utils/outfitWall'
import { getStreamThumbnailUrl } from '../utils/streams'
import type { EventPreview } from './EventActionModal'
import { GooeyChips } from './Gooey'
import { MemberCombobox } from './MemberCombobox'
import { RevealImage } from './RevealImage'

type OutfitWallProps = {
  uiLang: UiLang
  nowTime: number
  onPreview: (preview: EventPreview) => void
}

const ROW_GAP_PX = 12
/** 需與清單的 auto-rows-[4px] 一致；用 1px 時手機總列數會超過 Firefox 的 10,000 列上限而重疊 */
const ROW_UNIT_PX = 4
const YEAR_OPTIONS = OUTFIT_YEARS.map((year) => ({ value: year, label: year }))

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

type OutfitCardProps = {
  record: HistoryRecord
  uiLang: UiLang
  onOpen: (record: HistoryRecord) => void
}

const OutfitCard = memo(function OutfitCard({ record, uiLang, onOpen }: OutfitCardProps) {
  const { event, stream } = record
  const { member } = event
  return (
    <button
      type="button"
      onClick={() => onOpen(record)}
      className="group block w-full overflow-hidden rounded-xl border border-white/10 bg-slate-900 text-left transition-colors hover:border-white/30 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
    >
      <RevealImage
        wrapperClassName="relative aspect-video w-full overflow-hidden bg-slate-800"
        className="h-full w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
        src={getStreamThumbnailUrl(stream)}
        placeholder
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
      />
      <span
        className="block h-0.5"
        style={{ backgroundColor: resolveMemberGlowHex(member.id, member.themeColor) }}
        aria-hidden
      />
      <span className="block space-y-1 p-2.5 sm:p-3">
        <span className="block text-sm font-bold leading-snug text-white">
          {getMemberName(member, uiLang)}
        </span>
        <time dateTime={stream.date} className="block text-xs font-semibold tabular-nums text-cyan-200">
          {stream.date.replaceAll('-', '/')}
        </time>
        <span className="block text-xs leading-relaxed text-white/70 [overflow-wrap:anywhere]">
          {stream.title}
        </span>
      </span>
    </button>
  )
})

/**
 * 瀑布流：格線列高很小，卡片依實際高度跨列，瀏覽器會自動補進最短的一欄。
 * DOM 順序維持由新到舊，鍵盤與報讀順序不受排版影響。
 */
function useMasonry(records: readonly HistoryRecord[]) {
  const listRef = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const cards = Array.from(list.children, (item) => item.firstElementChild as HTMLElement)
    const fit = (targets: readonly HTMLElement[]) => {
      // 先全部量完再寫入，避免反覆重排
      const heights = targets.map((card) => card.offsetHeight)
      targets.forEach((card, index) => {
        card.parentElement!.style.gridRowEnd = `span ${Math.ceil((heights[index]! + ROW_GAP_PX) / ROW_UNIT_PX)}`
      })
    }
    fit(cards)
    const observer = new ResizeObserver((entries) =>
      fit(entries.map(({ target }) => target as HTMLElement).filter((card) => card.isConnected)))
    cards.forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [records])
  return listRef
}

export function OutfitWall({ uiLang, nowTime, onPreview }: OutfitWallProps) {
  const tr = (key: string) => t(uiLang, key)
  const [query, setQuery] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [years, setYears] = useState<string[]>([])

  // nowTime 每分鐘更新，但紀錄只有日本日期變更時才可能不同
  const today = getJSTDayStart(nowTime)
  const records = useMemo(() => getOutfitRecords({ memberIds, years }, today), [memberIds, years, today])
  const listRef = useMasonry(records)
  const hasActiveFilters = query.trim() !== '' || memberIds.length > 0 || years.length > 0

  const handleOpen = useCallback(
    ({ event, stream }: HistoryRecord) =>
      onPreview({ event, video: { id: stream.video_id, title: stream.title } }),
    [onPreview],
  )

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-3 pt-3">
      {/* z-20：成員選單要蓋在卡片上面 */}
      <div className="relative z-20 flex shrink-0 flex-col gap-2 px-4 md:px-8">
        <div className="relative z-10 flex flex-col gap-2 lg:flex-row lg:items-start">
          <div className="relative z-10 flex min-w-0 lg:flex-1">
            <MemberCombobox
              uiLang={uiLang}
              query={query}
              onQueryChange={setQuery}
              selectedIds={memberIds}
              onToggleMember={(id) => setMemberIds((prev) => toggle(prev, id))}
            />
          </div>
          <div className="min-w-0 lg:w-[34rem]">
            <GooeyChips
              label={tr('outfits.yearLabel')}
              options={YEAR_OPTIONS}
              selected={years}
              onToggle={(year) => setYears((prev) => toggle(prev, year))}
              gridClassName="grid-cols-4 sm:grid-cols-8"
            />
          </div>
        </div>
        <div className="flex min-h-8 items-center gap-3 text-xs text-white/70">
          <span aria-live="polite" className="whitespace-nowrap">
            {interpolate(tr('eventModal.resultCount'), { n: records.length })}
          </span>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setMemberIds([])
                setYears([])
              }}
              className="ml-auto min-h-8 whitespace-nowrap rounded-md border border-cyan-400/40 px-2.5 font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/15 hover:text-white"
            >
              {tr('eventModal.clearFilters')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="relative z-0 min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable] px-4 pb-6 pt-1 md:px-8">
        {records.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-300">{tr('history.empty')}</p>
        ) : (
          <ul
            ref={listRef}
            aria-label={tr('history.viewOutfits')}
            className="grid auto-rows-[4px] grid-cols-2 gap-x-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          >
            {records.map((record) => (
              <li key={record.id} className="min-w-0">
                <OutfitCard record={record} uiLang={uiLang} onOpen={handleOpen} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
