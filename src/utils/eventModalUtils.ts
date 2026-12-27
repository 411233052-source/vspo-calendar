import {
  getEventMemberId,
  getJSTWallClockParts,
  jstMidnight,
  jstDateFromYmd,
  members,
  type VspoEvent,
  type VspoEventType,
} from './dateUtils'
import {
  formatEventListDate,
  getMemberName,
  interpolate,
  t,
  type UiLang,
} from './i18n'
import { getEventTypeLabel } from './eventVisuals'
import { memberSearchTerms, normalizeSearchText } from './memberSearch'
import { streams, type StreamRecord } from './streams'

export const EVENT_TYPE_FILTERS: readonly VspoEventType[] = [
  'birthday',
  'anniversary',
  'new_outfit',
  '3d_debut',
  'debut',
]

/** 一覽中的一筆：未來活動，或附帶影片的過去紀錄 */
export type EventListItem = {
  event: VspoEvent
  stream?: StreamRecord
}

export type EventListFilters = {
  query: string
  memberIds: readonly string[]
  types: readonly VspoEventType[]
  generations: readonly string[]
}

/** 週年紀念卡片：1 週年與每 5 週年視為重大紀念 */
export function isMilestoneEvent(event: VspoEvent): boolean {
  const years = event.years ?? 0
  return event.type === 'anniversary' && years > 0 && (years === 1 || years % 5 === 0)
}

/** 這三類沒有「下一次」日期，只存在於正式直播紀錄 */
const ARCHIVE_ONLY_TYPES: ReadonlySet<VspoEventType> = new Set([
  'new_outfit',
  '3d_debut',
  'debut',
])

const memberById = new Map(members.map((member) => [member.id, member]))

const ARCHIVE_ITEMS: readonly EventListItem[] = streams
  .flatMap((stream) => {
    const member = memberById.get(stream.member_id)
    if (!member || !stream.video_id || !ARCHIVE_ONLY_TYPES.has(stream.type)) return []
    const event: VspoEvent = {
      type: stream.type,
      date: jstDateFromYmd(stream.date),
      member,
      memberId: member.id,
    }
    return [{ event, stream }]
  })
  .sort((a, b) => b.event.date.getTime() - a.event.date.getTime())

/**
 * 沒有篩選時只列未來活動；選了成員或新衣裝／3D／初配信時，再加上過去紀錄。
 */
export function filterEventItems(
  upcoming: readonly VspoEvent[],
  { query, memberIds, types, generations }: EventListFilters,
  nowTime: number,
  lang: UiLang,
): { upcoming: VspoEvent[]; archive: EventListItem[] } {
  const q = normalizeSearchText(query)
  const matches = (event: VspoEvent, stream?: StreamRecord) =>
    (memberIds.length === 0 || memberIds.includes(event.memberId)) &&
    (types.length === 0 || types.includes(event.type)) &&
    (generations.length === 0 || generations.includes(event.member.generation)) &&
    (!q || eventSearchBlob(event, lang, stream?.title).includes(q))

  const wantsArchive =
    memberIds.length > 0 || types.some((type) => ARCHIVE_ONLY_TYPES.has(type))
  return {
    upcoming: upcoming
      .filter((event) => matches(event))
      .sort((a, b) => a.date.getTime() - b.date.getTime()),
    archive: wantsArchive
      ? ARCHIVE_ITEMS.filter(({ event, stream }) =>
          event.date.getTime() <= nowTime && matches(event, stream))
      : [],
  }
}

export type EventListGroup = { key: string; label: string; items: EventListItem[] }

export function groupArchiveByYear(
  items: readonly EventListItem[],
  lang: UiLang,
): EventListGroup[] {
  const byYear = new Map<number, EventListItem[]>()
  for (const item of items) {
    const { year } = getJSTWallClockParts(item.event.date)
    const group = byYear.get(year)
    if (group) group.push(item)
    else byYear.set(year, [item])
  }
  return Array.from(byYear, ([year, group]) => ({
    key: `past-${year}`,
    label: interpolate(t(lang, 'eventModal.pastYear'), { year }),
    items: group,
  }))
}

export type EventSectionKey =
  | 'today'
  | 'this_week'
  | 'this_month'
  | 'next_month'
  | 'two_three_months'
  | 'three_six_months'
  | 'six_nine_months'
  | 'nine_plus_months'

function sectionLabel(key: EventSectionKey, uiLang: UiLang): string {
  if (key === 'today') return t(uiLang, 'eventModal.sectionToday')
  if (key === 'this_week') return t(uiLang, 'eventModal.sectionThisWeek')
  if (key === 'this_month') return t(uiLang, 'eventModal.sectionThisMonth')
  if (key === 'next_month') return t(uiLang, 'eventModal.sectionNextMonth')
  if (key === 'two_three_months')
    return t(uiLang, 'eventModal.sectionTwoThreeMonths')
  if (key === 'three_six_months')
    return t(uiLang, 'eventModal.sectionThreeSixMonths')
  if (key === 'six_nine_months')
    return t(uiLang, 'eventModal.sectionSixNineMonths')
  return t(uiLang, 'eventModal.sectionNinePlusMonths')
}

function monthDiffJst(a: Date, b: Date): number {
  const pa = getJSTWallClockParts(a)
  const pb = getJSTWallClockParts(b)
  return (pb.year - pa.year) * 12 + (pb.monthIndex - pa.monthIndex)
}

export function groupEventsByTimelineWindow(
  events: VspoEvent[],
  now: Date,
  lang: UiLang,
): { key: EventSectionKey; label: string; events: VspoEvent[] }[] {
  const pNow = getJSTWallClockParts(now)
  const startOfNow = jstMidnight(pNow.year, pNow.monthIndex, pNow.day)
  const dayMs = 24 * 60 * 60 * 1000
  const weekEnd = new Date(startOfNow.getTime() + 7 * dayMs)

  const groups: { key: EventSectionKey; label: string; events: VspoEvent[] }[] =
    [
      { key: 'today', label: sectionLabel('today', lang), events: [] },
      { key: 'this_week', label: sectionLabel('this_week', lang), events: [] },
      { key: 'this_month', label: sectionLabel('this_month', lang), events: [] },
      { key: 'next_month', label: sectionLabel('next_month', lang), events: [] },
      {
        key: 'two_three_months',
        label: sectionLabel('two_three_months', lang),
        events: [],
      },
      {
        key: 'three_six_months',
        label: sectionLabel('three_six_months', lang),
        events: [],
      },
      {
        key: 'six_nine_months',
        label: sectionLabel('six_nine_months', lang),
        events: [],
      },
      {
        key: 'nine_plus_months',
        label: sectionLabel('nine_plus_months', lang),
        events: [],
      },
    ]

  events.forEach((event) => {
    const pe = getJSTWallClockParts(event.date)
    const eventDay = jstMidnight(pe.year, pe.monthIndex, pe.day)
    const diffDays = Math.floor(
      (eventDay.getTime() - startOfNow.getTime()) / dayMs,
    )
    const mDiff = monthDiffJst(startOfNow, eventDay)

    if (diffDays === 0) {
      groups[0].events.push(event)
    } else if (diffDays > 0 && eventDay < weekEnd) {
      groups[1].events.push(event)
    } else if (mDiff === 0) {
      groups[2].events.push(event)
    } else if (mDiff === 1) {
      groups[3].events.push(event)
    } else if (mDiff >= 2 && mDiff <= 3) {
      groups[4].events.push(event)
    } else if (mDiff > 3 && mDiff <= 6) {
      groups[5].events.push(event)
    } else if (mDiff > 6 && mDiff <= 9) {
      groups[6].events.push(event)
    } else {
      groups[7].events.push(event)
    }
  })

  return groups.filter((g) => g.events.length > 0)
}

export function eventSearchBlob(event: VspoEvent, lang: UiLang, title = ''): string {
  const { member, date, type, years } = event
  const y = years != null ? String(years) : ''
  return [
    ...memberSearchTerms(member),
    getMemberName(member, lang),
    member.generation,
    formatEventListDate(date, lang),
    String(getJSTWallClockParts(date).year),
    type,
    getEventTypeLabel(type, lang),
    y,
    title,
  ]
    .map(normalizeSearchText)
    .join('|')
}

/** 與 EventModal 卡片 key / scroll 錨點一致 */
export function getEventModalCardKey(event: VspoEvent): string {
  return `${event.type}-${getEventMemberId(event)}-${event.date.getTime()}`
}

/** 供卡片 button id 與 scrollIntoView 使用（合法 HTML id 字元） */
export function getEventModalCardDomId(eventKey: string): string {
  const safe = eventKey.replace(/[^a-zA-Z0-9_-]/g, '_')
  return `event-modal-card-${safe}`
}
