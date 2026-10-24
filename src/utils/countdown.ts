import { getJSTWallClockParts } from './dateUtils'

export function calcRemainingDHMS(targetDate: Date, nowTime: number) {
  const seconds = Math.floor(Math.max(0, targetDate.getTime() - nowTime) / 1000)
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor((seconds % 86_400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
  }
}

/** Whole JST calendar months (clamped at month end), then 24-hour days. */
export function calcRemainingMWDH(targetDate: Date, nowTime: number) {
  if (targetDate.getTime() <= nowTime) return { months: 0, weeks: 0, days: 0, hours: 0 }
  const now = new Date(nowTime)
  const n = getJSTWallClockParts(now)
  const t = getJSTWallClockParts(targetDate)
  const anchor = (months: number) => {
    const lastDay = new Date(Date.UTC(n.year, n.monthIndex + months + 1, 0)).getUTCDate()
    return Date.UTC(n.year, n.monthIndex + months, Math.min(n.day, lastDay),
      n.hour - 9, n.minute, n.second, now.getUTCMilliseconds())
  }
  let months = (t.year - n.year) * 12 + t.monthIndex - n.monthIndex
  if (anchor(months) > targetDate.getTime()) months--
  months = Math.max(0, months)
  const hours = Math.floor((targetDate.getTime() - anchor(months)) / 3_600_000)
  const days = Math.floor(hours / 24)
  return { months, weeks: Math.floor(days / 7), days: days % 7, hours: hours % 24 }
}
