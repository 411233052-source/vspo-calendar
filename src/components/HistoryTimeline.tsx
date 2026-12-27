import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import * as vis from 'vis-timeline/standalone'
import type { DataGroup, DataItem, MomentConstructor, Timeline, TimelineOptions } from 'vis-timeline/standalone'
import 'vis-timeline/styles/vis-timeline-graph2d.min.css'
import './HistoryTimeline.css'
import { members, type VspoEventType, type VspoMember } from '../utils/dateUtils'
import { getEventTypeLabel, getEventVisualMeta } from '../utils/eventVisuals'
import type { HistoryGroupBy, HistoryRecord } from '../utils/historyTimeline'
import { getMemberName, t, type UiLang } from '../utils/i18n'
import { resolveMemberGlowHex } from '../utils/memberGlowColors'
import type { EventPreview } from './EventActionModal'

export type HistoryTimelineProps = {
  records: HistoryRecord[]
  groupBy: HistoryGroupBy
  uiLang: UiLang
  nowTime: number
  onPreview: (preview: EventPreview) => void
}

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_SPAN_MS = 548 * DAY_MS // 約 18 個月
const DEFAULT_PADDING_MS = 30 * DAY_MS
// 顯示全部期間時，右緣也要留得下最新的圖示
const FUTURE_PADDING_MS = 90 * DAY_MS
const RANGE_START_MS = Date.parse('2018-07-01T00:00:00+09:00')
const TYPE_ORDER: readonly VspoEventType[] = ['birthday', 'anniversary', 'new_outfit', '3d_debut', 'debut']

type AxisDate = { year(): number; month(): number; date(): number }

// The standalone bundle exports its own moment, but the shipped types omit it.
const { moment: visMoment } = vis as unknown as {
  moment: (input?: unknown) => { utcOffset(minutes: number): unknown }
}
const jstMoment = ((input?: unknown) => visMoment(input).utcOffset(9 * 60)) as unknown as MomentConstructor

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** vis passes a moment (already in JST), although its types say Date. */
function axisFormat(uiLang: UiLang): TimelineOptions['format'] {
  const month = (date: AxisDate) => uiLang === 'en' ? EN_MONTHS[date.month()] : `${date.month() + 1}月`
  return {
    minorLabels: (raw, scale) => {
      const date = raw as unknown as AxisDate
      if (scale === 'year') return String(date.year())
      return scale === 'month' ? month(date) : String(date.date())
    },
    majorLabels: (raw, scale) => {
      const date = raw as unknown as AxisDate
      if (scale === 'year') return ''
      const year = uiLang === 'en' ? String(date.year()) : `${date.year()}年`
      if (scale === 'month') return year
      return uiLang === 'en' ? `${month(date)} ${year}` : `${year}${month(date)}`
    },
  }
}

function rangeLimits(nowTime: number) {
  const max = nowTime + FUTURE_PADDING_MS
  return { min: RANGE_START_MS, max, zoomMin: 21 * DAY_MS, zoomMax: max - RANGE_START_MS }
}

function el(tag: 'span' | 'div', className: string, text?: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function avatar(member: VspoMember): HTMLImageElement {
  const img = document.createElement('img')
  img.className = 'history-avatar'
  img.alt = ''
  img.draggable = false
  img.decoding = 'async'
  img.referrerPolicy = 'no-referrer'
  img.src = member.image_url.trim().replace(/^http:\/\//i, 'https://')
  return img
}

function setMemberColor(node: HTMLElement, member: VspoMember) {
  node.style.setProperty('--history-member', resolveMemberGlowHex(member.id, member.themeColor))
}

function itemNode({ event }: HistoryRecord, groupBy: HistoryGroupBy): HTMLElement {
  const node = el('div', `history-pill history-type-${event.type}`)
  setMemberColor(node, event.member)
  // 依類型分列時，圖示已在列首，改用頭像分辨成員
  if (groupBy === 'type') node.append(avatar(event.member))
  node.append(el('span', 'history-icon', getEventVisualMeta(event.type).icon))
  return node
}

function describe({ event, stream }: HistoryRecord, uiLang: UiLang): string {
  const date = stream.date.replaceAll('-', '/')
  return `${date} ${getMemberName(event.member, uiLang)} ${getEventTypeLabel(event.type, uiLang)}`
}

function tooltipNode(record: HistoryRecord, uiLang: UiLang): HTMLElement {
  const node = el('div', 'history-tip')
  node.append(
    el('div', 'history-tip-date', describe(record, uiLang)),
    el('div', 'history-tip-title', record.stream.title),
  )
  return node
}

function rowKey({ event }: HistoryRecord, groupBy: HistoryGroupBy): string {
  return groupBy === 'member' ? event.memberId : event.type
}

function buildGroups(records: HistoryRecord[], groupBy: HistoryGroupBy, uiLang: UiLang) {
  const label = (id: string, order: number, icon: HTMLElement, name: string, color?: VspoMember) => {
    const content = el('div', 'history-label')
    if (color) setMemberColor(content, color)
    icon.setAttribute('aria-hidden', 'true')
    content.append(icon, el('span', 'history-label-name', name))
    return { id, order, content, title: name } satisfies DataGroup & { order: number }
  }
  if (groupBy === 'type') {
    return TYPE_ORDER.map((type, order) =>
      label(type, order, el('span', 'history-label-icon', getEventVisualMeta(type).icon), getEventTypeLabel(type, uiLang)))
  }
  const present = new Set(records.map(({ event }) => event.memberId))
  return members
    .filter((member) => present.has(member.id))
    .map((member, order) => label(member.id, order, avatar(member), getMemberName(member, uiLang), member))
}

/** vis keeps the rows in step with the label column's scroll position. */
function scrollToRow(host: HTMLElement, row: number) {
  host.querySelectorAll('.vis-left .vis-label')[row]?.scrollIntoView({ block: 'nearest' })
}

export default function HistoryTimeline({
  records,
  groupBy,
  uiLang,
  nowTime,
  onPreview,
}: HistoryTimelineProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const timelineRef = useRef<Timeline | null>(null)
  const recordsRef = useRef(new Map<string, HistoryRecord>())
  const signatureRef = useRef('')
  const pressRef = useRef<{ x: number; y: number } | null>(null)
  const revealRef = useRef<{ row: number; until: number } | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const active = activeId ? records.find((record) => record.id === activeId) : undefined

  function open(record: HistoryRecord | undefined) {
    if (!record) return
    const { event, stream } = record
    onPreview({ event, video: { id: stream.video_id, title: stream.title } })
  }
  const openRef = useRef(open)
  const activeIdRef = useRef(activeId)
  useEffect(() => {
    openRef.current = open
    activeIdRef.current = activeId
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    // nowTime ticks in the parent; skip the rebuild when nothing visible changed.
    const signature = [groupBy, uiLang, ...records.map(({ id }) => id)].join('|')
    if (timelineRef.current && signature === signatureRef.current) return
    signatureRef.current = signature

    const byId = new Map(records.map((record) => [record.id, record]))
    recordsRef.current = byId
    const items: DataItem[] = records.map((record) => ({
      id: record.id,
      group: rowKey(record, groupBy),
      start: record.event.date,
      content: '',
    }))
    const groups = buildGroups(records, groupBy, uiLang)
    const localized: TimelineOptions = {
      format: axisFormat(uiLang),
      template: (item: { id: string }) => {
        const record = byId.get(item.id)
        return record ? itemNode(record, groupBy) : ''
      },
      tooltip: {
        delay: 250,
        overflowMethod: 'cap',
        // vis accepts an element here (inserted as is, not parsed as HTML).
        template: (item) => {
          const record = byId.get(String(item.id))
          return (record ? tooltipNode(record, uiLang) : '') as string
        },
      },
    }

    let timeline = timelineRef.current
    if (timeline) {
      // Empty first, so old items never meet the new rows or template.
      timeline.setItems([])
      timeline.setOptions(localized)
      timeline.setGroups(groups)
      timeline.setItems(items)
      // Replacing the items drops the highlight.
      const selected = activeIdRef.current
      timeline.setSelection(selected && byId.has(selected) ? [selected] : [])
    } else {
      const { max, ...limits } = rangeLimits(nowTime)
      const recentEnd = nowTime + DEFAULT_PADDING_MS
      const recentStart = recentEnd - DEFAULT_SPAN_MS
      const hasRecent = records.some(({ event }) => event.date.getTime() >= recentStart)
      timeline = new vis.Timeline(host, items, groups, {
        ...limits,
        ...localized,
        max,
        start: hasRecent ? recentStart : limits.min,
        end: hasRecent ? recentEnd : max,
        type: 'box',
        align: 'center',
        height: '100%',
        orientation: { axis: 'top', item: 'top' },
        maxMinorChars: 3,
        margin: { axis: 4, item: { horizontal: 2, vertical: 4 } },
        groupOrder: 'order',
        moment: jstMoment,
        rtl: false,
        selectable: true,
        editable: false,
        showCurrentTime: true,
        verticalScroll: true,
        zoomKey: 'ctrlKey',
      })
      timeline.on('click', (props: { item?: string | number | null }) => {
        if (props.item == null) {
          setActiveId(null)
          return
        }
        const id = String(props.item)
        setActiveId(id)
        openRef.current(recordsRef.current.get(id))
      })
      // Row heights settle over a few redraws after a jump, so keep the row in view until then.
      timeline.on('changed', () => {
        const reveal = revealRef.current
        if (reveal && performance.now() < reveal.until) scrollToRow(host, reveal.row)
      })
      timelineRef.current = timeline
      return
    }

    // A narrower filter may leave the current window empty: show everything instead.
    const { start, end } = timeline.getWindow()
    const visible = records.some(({ event }) => event.date >= start && event.date <= end)
    if (!visible && records.length > 0) {
      const { min, max } = rangeLimits(nowTime)
      timeline.setWindow(min, max, { animation: false })
    }
  }, [records, groupBy, uiLang, nowTime])

  useEffect(() => {
    timelineRef.current?.setCurrentTime(nowTime)
  }, [nowTime])

  useEffect(() => () => {
    timelineRef.current?.destroy()
    timelineRef.current = null
  }, [])

  function motion() {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    return { animation: reduced ? false : { duration: 220, easingFunction: 'easeInOutQuad' } } as { animation: boolean }
  }

  function showAll() {
    const { min, max } = rangeLimits(nowTime)
    timelineRef.current?.setWindow(min, max, motion())
  }

  function select(record: HistoryRecord, time: number) {
    const timeline = timelineRef.current
    if (!timeline) return
    setActiveId(record.id)
    timeline.setSelection(record.id)
    const { start, end } = timeline.getWindow()
    const edge = (end.getTime() - start.getTime()) * 0.05
    const date = record.event.date.getTime()
    if (date < start.getTime() + edge || date > end.getTime() - edge) {
      timeline.moveTo(record.event.date, { animation: false })
    }
    const row = rows().findIndex(([key]) => key === rowKey(record, groupBy))
    revealRef.current = { row, until: time + 500 }
    if (hostRef.current) scrollToRow(hostRef.current, row)
  }

  /** Rows as displayed, each with its records in date order. */
  function rows(): [string, HistoryRecord[]][] {
    const keys = groupBy === 'type' ? TYPE_ORDER : members.map(({ id }) => id)
    const all = keys.map((key): [string, HistoryRecord[]] =>
      [key, records.filter((record) => rowKey(record, groupBy) === key)])
    return groupBy === 'type' ? all : all.filter(([, list]) => list.length > 0)
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey || records.length === 0) return
    if (event.key === 'Enter' || event.key === ' ') {
      if (!active) return
      event.preventDefault()
      open(active)
      return
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    if (!active) {
      select(records[records.length - 1], event.timeStamp)
      return
    }
    const filled = rows().filter(([, list]) => list.length > 0)
    const row = filled.findIndex(([key]) => key === rowKey(active, groupBy))
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const list = filled[row][1]
      const next = list[list.indexOf(active) + (event.key === 'ArrowRight' ? 1 : -1)]
      if (next) select(next, event.timeStamp)
      return
    }
    const list = filled[row + (event.key === 'ArrowDown' ? 1 : -1)]?.[1]
    if (!list) return
    const distance = (record: HistoryRecord) =>
      Math.abs(record.event.date.getTime() - active.event.date.getTime())
    select(list.reduce((best, record) => distance(record) < distance(best) ? record : best), event.timeStamp)
  }

  function handlePointerDown(event: PointerEvent) {
    pressRef.current = { x: event.clientX, y: event.clientY }
    revealRef.current = null
  }

  const buttonClass =
    'flex h-9 min-w-9 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-2.5 text-sm font-medium text-slate-100 transition-colors hover:border-cyan-500 hover:bg-cyan-900/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400'

  return (
    <div className="history-timeline flex h-full min-h-0 w-full min-w-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          type="button"
          className={buttonClass}
          aria-label={t(uiLang, 'history.zoomIn')}
          title={t(uiLang, 'history.zoomIn')}
          onClick={() => timelineRef.current?.zoomIn(0.6, motion())}
        >
          ＋
        </button>
        <button
          type="button"
          className={buttonClass}
          aria-label={t(uiLang, 'history.zoomOut')}
          title={t(uiLang, 'history.zoomOut')}
          onClick={() => timelineRef.current?.zoomOut(0.6, motion())}
        >
          －
        </button>
        <button type="button" className={buttonClass} onClick={showAll}>
          {t(uiLang, 'history.fitAll')}
        </button>
        <span className="text-xs text-slate-300">{t(uiLang, 'history.hint')}</span>
      </div>
      <div
        ref={hostRef}
        role="application"
        tabIndex={0}
        aria-label={t(uiLang, 'history.aria')}
        className="history-surface relative min-h-0 flex-1"
        onKeyDown={handleKeyDown}
        onPointerDownCapture={handlePointerDown}
        onClickCapture={(event) => {
          // Dragging moves the item along with the pointer, so its release still counts as a click.
          const press = pressRef.current
          if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) event.stopPropagation()
        }}
      />
      <p className="sr-only" aria-live="polite">
        {active ? `${describe(active, uiLang)} ${active.stream.title}` : ''}
      </p>
    </div>
  )
}
