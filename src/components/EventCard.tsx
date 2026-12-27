import { memo, useState } from 'react'
import {
  isMilestoneEvent,
  type EventListItem,
} from '../utils/eventModalUtils'
import {
  buildEventTitlePair,
  getEventTypeLabel,
  getEventVisualMeta,
} from '../utils/eventVisuals'
import { formatEventListDate, getMemberName, type UiLang } from '../utils/i18n'
import { getStreamThumbnailUrl } from '../utils/streams'
import { BorderBeam } from './BorderBeam'
import { RevealImage } from './RevealImage'

export type EventCardProps = {
  item: EventListItem
  isCurrent: boolean
  /** 穩定引用，由父層 useCallback 提供 */
  onSelect: (item: EventListItem) => void
  uiLang: UiLang
  /** 與 getEventModalCardDomId(eventKey) 一致，供捲動錨定 */
  domId: string
  beamAnimated: boolean
}

function isLightThemeColor(hex: string): boolean {
  const h = hex.replace('#', '').trim()
  if (h.length !== 6 || !/^[0-9a-f]+$/i.test(h)) return false
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.72
}

function EventCardAvatar({
  imageUrl,
  themeColor,
  displayName,
}: {
  imageUrl: string
  themeColor: string
  displayName: string
}) {
  const [hasImageError, setHasImageError] = useState(false)
  const normalizedImageUrl = imageUrl.trim().replace(/^http:\/\//i, 'https://')

  if (normalizedImageUrl.length > 0 && !hasImageError) {
    return (
      <img
        src={normalizedImageUrl}
        alt=""
        className="h-11 w-11 shrink-0 rounded-full object-cover object-center ring-1 ring-white/20"
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setHasImageError(true)}
      />
    )
  }

  return (
    <div
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold ring-1 ring-white/20 ${
        isLightThemeColor(themeColor) ? 'text-slate-900' : 'text-white'
      }`}
      style={{ backgroundColor: themeColor }}
      aria-hidden
    >
      {displayName.charAt(0)}
    </div>
  )
}

function EventCardInner({
  item,
  isCurrent,
  onSelect,
  uiLang,
  domId,
  beamAnimated,
}: EventCardProps) {
  const { event, stream } = item
  const { member, date, type } = event
  const theme = member.themeColor
  const memberLabel = getMemberName(member, uiLang)
  const visual = getEventVisualMeta(type)
  const title = stream ? memberLabel : buildEventTitlePair(event, uiLang).fullTitle
  const isMilestone = !stream && isMilestoneEvent(event)

  return (
    <button
      type="button"
      id={domId}
      onClick={() => onSelect(item)}
      className={`group relative flex w-full flex-col overflow-hidden rounded-xl border border-white/10 bg-white/5 text-left transition duration-200 motion-safe:hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 motion-safe:active:scale-[0.98] ${
        isCurrent ? 'ring-2' : ''
      }`}
      style={
        isCurrent
          ? ({ '--tw-ring-color': theme } as { [k: string]: string })
          : undefined
      }
    >
      {stream ? (
        <RevealImage
          wrapperClassName="relative aspect-video w-full overflow-hidden bg-slate-800"
          className="h-full w-full object-cover"
          src={getStreamThumbnailUrl(stream)}
          placeholder
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ) : null}

      <div className="relative flex w-full flex-1 items-center gap-3 py-3.5 pl-4 pr-3.5">
        <span
          className="absolute inset-y-3 left-0 w-1 rounded-r-full"
          style={{ backgroundColor: theme }}
          aria-hidden
        />
        <EventCardAvatar
          imageUrl={member.image_url}
          themeColor={theme}
          displayName={memberLabel}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isMilestone ? 'liquid-metal' : `${visual.softBgClass} ${visual.softTextClass}`
              }`}
            >
              <span aria-hidden>{visual.icon}</span>
              <span className="truncate">{getEventTypeLabel(type, uiLang)}</span>
            </span>
            <time className="shrink-0 text-xs font-semibold tabular-nums text-white/80">
              {formatEventListDate(date, uiLang)}
            </time>
          </div>
          <div className="mt-1.5 line-clamp-2 text-sm font-bold leading-snug text-white">
            {title}
          </div>
          {stream ? (
            <div className="mt-0.5 line-clamp-1 text-xs text-white/65" title={stream.title}>
              {stream.title}
            </div>
          ) : null}
        </div>
      </div>
      {isMilestone ? <BorderBeam color={theme} animated={beamAnimated} /> : null}
    </button>
  )
}

export const EventCard = memo(EventCardInner)
