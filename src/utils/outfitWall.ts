import { getHistoryRecords, type HistoryRecord } from './historyTimeline'
import { streams } from './streams'

export type OutfitFilters = { memberIds: readonly string[]; years: readonly string[] }

/** 資料日期本身就是日本日期，年份直接取字串，不經過時區換算 */
const yearOf = (date: string) => date.slice(0, 4)

/** 有新衣裝紀錄的年份，由新到舊 */
export const OUTFIT_YEARS: readonly string[] = Array.from(
  new Set(streams.filter(({ type }) => type === 'new_outfit').map(({ date }) => yearOf(date))),
).sort().reverse()

/** 新衣裝紀錄，由新到舊；空的篩選條件代表全部 */
export function getOutfitRecords(
  { memberIds, years }: OutfitFilters,
  nowTime: number,
): HistoryRecord[] {
  return getHistoryRecords({ memberIds, types: ['new_outfit'] }, nowTime)
    .filter(({ stream }) => years.length === 0 || years.includes(yearOf(stream.date)))
    .reverse()
}
