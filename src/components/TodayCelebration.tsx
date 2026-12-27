import { getEventMemberId, type VspoEvent } from '../utils/dateUtils'
import {
  formatEventListDate,
  getMemberName,
  interpolate,
  t,
  type UiLang,
} from '../utils/i18n'
import { resolveMemberGlowHex } from '../utils/memberGlowColors'

type TodayCelebrationProps = {
  event: VspoEvent
  /** 今天（日本日期）的所有活動；兩個以上時顯示切換列 */
  todayEvents: readonly VspoEvent[]
  onSelect: (event: VspoEvent) => void
  uiLang: UiLang
}

const ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' })
const ORDINAL_SUFFIX: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: 'st',
  two: 'nd',
  few: 'rd',
}

function formatGreeting(event: VspoEvent, uiLang: UiLang): string {
  if (event.type === 'birthday') return t(uiLang, 'today.birthday')
  const years = event.years ?? 1
  const n = uiLang === 'en'
    ? `${years}${ORDINAL_SUFFIX[ordinalRules.select(years)] ?? 'th'}`
    : years
  return interpolate(t(uiLang, 'today.anniversary'), { n })
}

/** 當天主卡內容：取代倒數數字，與倒數共用外框與標題 */
export function TodayCelebration({
  event,
  todayEvents,
  onSelect,
  uiLang,
}: TodayCelebrationProps) {
  const glowHex = resolveMemberGlowHex(getEventMemberId(event), event.member.themeColor)
  // 中日文沒有空格，指定只能在祝賀詞前換行，避免斷在詞中間
  const phrases = formatGreeting(event, uiLang).split(/(?=おめでとう|快樂)/)

  return (
    <div className="flex w-[min(20rem,82vw)] max-w-full animate-fade-in-up flex-col items-center gap-5 text-center [container-type:inline-size] sm:w-[34rem] md:gap-7">
      <span
        className="font-noto-jp rounded-full border px-5 py-1.5 text-sm font-black tracking-[0.2em] text-white md:text-base"
        style={{ borderColor: glowHex, backgroundColor: `${glowHex}33` }}
      >
        {t(uiLang, 'today.badge')}
      </span>

      <p
        className={`w-full text-[clamp(2rem,15cqw,5rem)] leading-[1.15] text-white drop-shadow-lg [text-wrap:balance] ${
          uiLang === 'en' ? 'font-oswald font-bold' : 'font-noto-jp font-black'
        }`}
      >
        {phrases.map((phrase) => (
          <span key={phrase} className="inline-block">{phrase}</span>
        ))}
      </p>

      <p className="font-noto-jp text-base font-bold text-white/70 md:text-xl">
        {interpolate(t(uiLang, 'today.dateJst'), {
          date: formatEventListDate(event.date, uiLang),
        })}
      </p>

      {todayEvents.length > 1 ? (
        <div
          role="group"
          aria-label={t(uiLang, 'today.switch')}
          className="flex w-full flex-wrap justify-center gap-2 px-2"
        >
          {todayEvents.map((item) => {
            const { member } = item
            const name = getMemberName(member, uiLang)
            const isSelected = item === event
            return (
              <button
                key={`${getEventMemberId(item)}-${item.type}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelect(item)}
                className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full border py-1 pl-1.5 pr-3 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 md:text-sm ${
                  isSelected
                    ? 'border-white/60 bg-white/20 text-white'
                    : 'border-white/10 bg-black/40 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span
                  className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold text-white"
                  style={{ backgroundColor: member.themeColor }}
                  aria-hidden
                >
                  {name.charAt(0)}
                  <img
                    src={member.image_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 h-full w-full object-cover"
                    onError={(e) => { e.currentTarget.hidden = true }}
                  />
                </span>
                {name}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
