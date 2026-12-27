import { jstDateFromYmd, members, type VspoEvent, type VspoEventType } from './dateUtils'
import { streams, type StreamRecord } from './streams'

export type HistoryGroupBy = 'member' | 'type'
export type HistoryFilters = { memberIds: readonly string[]; types: readonly VspoEventType[] }
export type HistoryRecord = { id: string; event: VspoEvent; stream: StreamRecord }

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000
const memberById = new Map(members.map((member) => [member.id, member]))

/** 正式直播紀錄＋成員資料，依日期由舊到新 */
const ALL_RECORDS: readonly HistoryRecord[] = streams
  .flatMap((stream): HistoryRecord[] => {
    const member = memberById.get(stream.member_id)
    if (!member || !stream.video_id) return []
    const event: VspoEvent = {
      type: stream.type,
      date: jstDateFromYmd(stream.date),
      member,
      memberId: member.id,
    }
    if (stream.type === 'anniversary') {
      // 紀念直播可能提前或延後幾天，因此取最接近的整數週年
      const elapsed = event.date.getTime() - jstDateFromYmd(member.debut_date).getTime()
      const years = Math.round(elapsed / YEAR_MS)
      if (years > 0) event.years = years
    }
    // 同一支影片可能同時是生日與新衣裝，或由多位成員共用
    const id = [member.id, stream.type, stream.date, stream.video_id].join(':')
    return [{ id, event, stream }]
  })
  .sort((a, b) => a.event.date.getTime() - b.event.date.getTime())

/** 空的篩選條件代表全部；日本時間尚未到來的日期不列入 */
export function getHistoryRecords(
  { memberIds, types }: HistoryFilters,
  nowTime: number,
): HistoryRecord[] {
  return ALL_RECORDS.filter(({ event }) =>
    event.date.getTime() <= nowTime &&
    (memberIds.length === 0 || memberIds.includes(event.memberId)) &&
    (types.length === 0 || types.includes(event.type)))
}
