import type { VspoEvent } from './dateUtils'
import { getJSTWallClockParts } from './dateUtils'
import { formatEventListDate, formatEventTitle, getMemberName, t, type UiLang } from './i18n'

type EventVisualMeta = {
  icon: string
  softBgClass: string
  softTextClass: string
  shortLabel: string
}

const EVENT_VISUALS: Record<VspoEvent['type'], EventVisualMeta> = {
  birthday: { icon: '🎂', softBgClass: 'bg-pink-400/20', softTextClass: 'text-pink-100', shortLabel: '生日' },
  anniversary: { icon: '⭐️', softBgClass: 'bg-violet-400/20', softTextClass: 'text-violet-100', shortLabel: '周年' },
  debut: { icon: '🎙️', softBgClass: 'bg-sky-400/20', softTextClass: 'text-sky-100', shortLabel: '初配信' },
  '3d_debut': { icon: '✨', softBgClass: 'bg-cyan-400/20', softTextClass: 'text-cyan-100', shortLabel: '3D 披露' },
  new_outfit: { icon: '👗', softBgClass: 'bg-emerald-400/20', softTextClass: 'text-emerald-100', shortLabel: '新衣裝' },
}

export function getEventVisualMeta(eventType: VspoEvent['type']): EventVisualMeta {
  return EVENT_VISUALS[eventType]
}

/** 依介面語言顯示的活動類型名稱 */
export function getEventTypeLabel(eventType: VspoEvent['type'], uiLang: UiLang): string {
  return t(uiLang, `eventType.${eventType}`)
}

export function buildEventTitlePair(event: VspoEvent, uiLang: UiLang): {
  shortTitle: string
  fullTitle: string
} {
  const memberName = getMemberName(event.member, uiLang)
  const visual = getEventVisualMeta(event.type)
  const shortTitle = `${memberName} ${visual.shortLabel}`
  let fullTitle = shortTitle
  if (event.type === 'anniversary') {
    fullTitle = formatEventTitle(memberName, 'anniversary', uiLang, {
      anniversaryYears: event.years ?? 0,
    })
  } else if (event.type === 'birthday') {
    fullTitle = formatEventTitle(memberName, 'birthday', uiLang, {
      birthdayYear: getJSTWallClockParts(event.date).year,
    })
  }
  return { shortTitle, fullTitle }
}

export function buildEventModalDateLabel(event: VspoEvent, uiLang: UiLang): string {
  return formatEventListDate(event.date, uiLang)
}
