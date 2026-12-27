import { lazy, Suspense, useMemo, useState } from 'react'
import type { VspoEventType } from '../utils/dateUtils'
import { EVENT_TYPE_FILTERS } from '../utils/eventModalUtils'
import { getEventTypeLabel, getEventVisualMeta } from '../utils/eventVisuals'
import { getHistoryRecords, type HistoryGroupBy } from '../utils/historyTimeline'
import { interpolate, t, type UiLang } from '../utils/i18n'
import type { EventPreview } from './EventActionModal'
import { GooeyChips, GooeySegmented } from './Gooey'
import { MemberCombobox } from './MemberCombobox'

// vis-timeline 體積較大，切到活動時間軸時才下載
const HistoryTimeline = lazy(() => import('./HistoryTimeline'))

type HistoryViewProps = {
  uiLang: UiLang
  nowTime: number
  onPreview: (preview: EventPreview) => void
}

const MESSAGE_CLASS = 'flex h-full items-center justify-center px-4 text-center text-sm text-slate-300'

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}

export function HistoryView({ uiLang, nowTime, onPreview }: HistoryViewProps) {
  const tr = (key: string) => t(uiLang, key)
  const [query, setQuery] = useState('')
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [types, setTypes] = useState<VspoEventType[]>([])
  const [groupBy, setGroupBy] = useState<HistoryGroupBy>('member')

  const records = useMemo(
    () => getHistoryRecords({ memberIds, types }, nowTime),
    [memberIds, types, nowTime],
  )
  const hasActiveFilters = query.trim() !== '' || memberIds.length > 0 || types.length > 0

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
    <div className="flex min-h-0 w-full flex-1 flex-col gap-2 px-4 pb-4 pt-3 md:gap-3 md:px-8 md:pb-6">
      {/* z-20：成員選單要蓋在時間軸上面 */}
      <div className="relative z-20 flex shrink-0 flex-col gap-2">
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
          <div className="min-w-0 lg:w-[40rem]">
            <GooeyChips
              label={tr('eventModal.typeLabel')}
              options={typeOptions}
              selected={types}
              onToggle={(type) => setTypes((prev) => toggle(prev, type))}
              gridClassName="grid-cols-6 sm:grid-cols-5 [&>*]:col-span-2 sm:[&>*]:col-span-1 [&>*:nth-child(n+4)]:col-span-3 sm:[&>*:nth-child(n+4)]:col-span-1"
            />
          </div>
        </div>

        <div className="flex min-h-9 items-center gap-3 text-xs text-white/70">
          <GooeySegmented
            label={tr('history.groupBy')}
            options={[
              { value: 'member', label: tr('history.groupMember') },
              { value: 'type', label: tr('history.groupType') },
            ]}
            value={groupBy}
            onChange={setGroupBy}
            className="w-40 shrink-0 sm:w-52"
          />
          <span aria-live="polite" className="whitespace-nowrap">
            {interpolate(tr('eventModal.resultCount'), { n: records.length })}
          </span>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setMemberIds([])
                setTypes([])
              }}
              className="ml-auto min-h-8 whitespace-nowrap rounded-md border border-cyan-400/40 px-2.5 font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/15 hover:text-white"
            >
              {tr('eventModal.clearFilters')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="relative z-0 min-h-0 flex-1">
        {records.length === 0 ? (
          <p className={MESSAGE_CLASS}>{tr('history.empty')}</p>
        ) : (
          <Suspense fallback={<p className={MESSAGE_CLASS}>{tr('history.loading')}</p>}>
            <HistoryTimeline
              records={records}
              groupBy={groupBy}
              uiLang={uiLang}
              nowTime={nowTime}
              onPreview={onPreview}
            />
          </Suspense>
        )}
      </div>
    </div>
  )
}
