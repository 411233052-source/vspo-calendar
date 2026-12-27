import { memo, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { calcRemainingDHMS, calcRemainingMWDH } from '../utils/countdown'
import type { UiLang } from '../utils/i18n'
import { t } from '../utils/i18n'

type TimeFormat = 'dhms' | 'mwdh'

type CountdownDisplayProps = {
  targetDate: Date
  format: TimeFormat
  className?: string
  uiLang: UiLang
}

type FlipNumberProps = {
  value: string | number
  minDigits?: number
  numberClassName: string
  /** 整組數字最小寬度，減少位數變化時排版抖動 */
  groupMinWidthClass?: string
}

const DIGIT_CLASS =
  'col-start-1 row-start-1 flex transform-gpu items-center justify-center font-bold tabular-nums leading-none tracking-[-0.05em]'

function FlipNumber({
  value,
  minDigits,
  numberClassName,
  groupMinWidthClass,
}: FlipNumberProps) {
  const reducedMotion = useReducedMotion()
  const str = useMemo(() => {
    if (typeof value === 'number') {
      return minDigits != null
        ? String(value).padStart(minDigits, '0')
        : String(value)
    }
    return minDigits != null ? value.padStart(minDigits, '0') : value
  }, [value, minDigits])

  const chars = str.split('')

  return (
    <span
      className={`inline-flex w-full items-baseline justify-center text-center tabular-nums ${numberClassName} ${groupMinWidthClass ?? ''}`}
    >
      {chars.map((ch, i) => (
        <span
          key={i}
          className="relative inline-grid min-w-[0.62em] place-items-center overflow-hidden align-baseline [height:1em]"
        >
          {reducedMotion ? (
            <span className={DIGIT_CLASS}>{ch}</span>
          ) : (
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={`${i}-${ch}`}
                className={DIGIT_CLASS}
                initial={{ y: 15, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -15, opacity: 0 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
              >
                {ch}
              </motion.span>
            </AnimatePresence>
          )}
        </span>
      ))}
    </span>
  )
}

type CountSegmentProps = {
  value: string | number
  unit: string
  numberClassName: string
  unitClassName: string
  /** 補零位數；不傳則依數字原樣拆位 */
  minDigits?: number
  groupMinWidthClass?: string
}

function CountSegment({
  value,
  unit,
  numberClassName,
  unitClassName,
  minDigits,
  groupMinWidthClass,
}: CountSegmentProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-2">
      <div className="flex w-full items-center justify-center text-center">
        <FlipNumber
          value={value}
          minDigits={minDigits}
          numberClassName={numberClassName}
          groupMinWidthClass={groupMinWidthClass}
        />
      </div>
      <div className="flex w-full items-center justify-center text-center">
        <span className={unitClassName}>{unit}</span>
      </div>
    </div>
  )
}

function CountdownDisplayInner({
  targetDate,
  format,
  className,
  uiLang,
}: CountdownDisplayProps) {
  const [nowTime, setNowTime] = useState(Date.now)
  const tr = (key: string) => t(uiLang, key)

  useEffect(() => {
    const refresh = () => setNowTime(Date.now())
    const id = window.setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const remainingDHMS = useMemo(
    () => format === 'dhms' ? calcRemainingDHMS(targetDate, nowTime) : { days: 0, hours: 0, minutes: 0, seconds: 0 },
    [targetDate, nowTime, format],
  )
  const remainingMWDH = useMemo(
    () => format === 'mwdh' ? calcRemainingMWDH(targetDate, nowTime) : { months: 0, weeks: 0, days: 0, hours: 0 },
    [targetDate, nowTime, format],
  )

  const labelClass =
    'font-noto-jp mb-4 text-xs font-black uppercase tracking-[0.55em] text-white/45 md:text-sm'
  const rowClass =
    'flex flex-wrap items-start justify-center gap-x-2 gap-y-3 sm:gap-x-4 md:gap-x-7 lg:gap-x-10'

  const numberClassName =
    'font-oswald text-[clamp(4.25rem,13vw,12rem)] font-bold tabular-nums leading-none tracking-[-0.05em] text-white drop-shadow-lg md:text-[clamp(6rem,11vw,12rem)]'

  const unitClassName =
    'font-noto-jp text-center text-[clamp(0.95rem,2.1vw,1.35rem)] font-black leading-none text-white/38 md:text-[1.5rem] lg:text-[2rem]'

  const colonClassName =
    'font-oswald mt-[36px] select-none text-4xl font-light leading-none tracking-[-0.03em] text-white/22 opacity-80 md:mt-[48px] md:text-5xl lg:mt-[56px] lg:text-6xl'
  const segmentSlotClass = 'flex w-[8.5rem] items-center justify-center sm:w-[10rem] md:w-[11rem]'
  const colonSlotClass = 'flex w-8 items-start justify-center text-center sm:w-10 md:w-12'

  if (format === 'dhms') {
    return (
      <div className={`flex flex-col items-center ${className || ''}`}>
        <div className={labelClass}>{tr('countdown.remaining')}</div>

        {/* 第一排：日 : 時間 */}
        <div className={rowClass}>
          <div className={segmentSlotClass}>
            <CountSegment
              value={remainingDHMS.days}
              unit={tr('countdown.days')}
              minDigits={2}
              numberClassName={numberClassName}
              unitClassName={unitClassName}
              groupMinWidthClass="min-w-[2.75ch] sm:min-w-[3ch]"
            />
          </div>
          <div className={colonSlotClass} aria-hidden>
            <span className={colonClassName}>:</span>
          </div>
          <div className={segmentSlotClass}>
            <CountSegment
              value={remainingDHMS.hours}
              unit={tr('countdown.hours')}
              minDigits={2}
              numberClassName={numberClassName}
              unitClassName={unitClassName}
              groupMinWidthClass="min-w-[2.15ch]"
            />
          </div>
        </div>

        {/* 第二排：分 : 秒 */}
        <div className={`${rowClass} mt-3 sm:mt-5`}>
          <div className={segmentSlotClass}>
            <CountSegment
              value={remainingDHMS.minutes}
              unit={tr('countdown.mins')}
              minDigits={2}
              numberClassName={numberClassName}
              unitClassName={unitClassName}
              groupMinWidthClass="min-w-[2.15ch]"
            />
          </div>
          <div className={colonSlotClass} aria-hidden>
            <span className={colonClassName}>:</span>
          </div>
          <div className={segmentSlotClass}>
            <CountSegment
              value={remainingDHMS.seconds}
              unit={tr('countdown.secs')}
              minDigits={2}
              numberClassName={numberClassName}
              unitClassName={unitClassName}
              groupMinWidthClass="min-w-[2.15ch]"
            />
          </div>
        </div>

        <div className={`${labelClass} mt-4`}>{tr('countdown.until')}</div>
      </div>
    )
  }

  // mwdh format
  return (
    <div className={`flex flex-col items-center ${className || ''}`}>
      <div className={labelClass}>{tr('countdown.remaining')}</div>

      {/* 第一排：月 : 週 */}
      <div className={rowClass}>
        <div className={segmentSlotClass}>
          <CountSegment
            value={remainingMWDH.months}
            unit={tr('countdown.month')}
            minDigits={2}
            numberClassName={numberClassName}
            unitClassName={unitClassName}
            groupMinWidthClass="min-w-[2.25ch]"
          />
        </div>
        <div className={colonSlotClass} aria-hidden>
          <span className={colonClassName}>:</span>
        </div>
        <div className={segmentSlotClass}>
          <CountSegment
            value={remainingMWDH.weeks}
            unit={tr('countdown.week')}
            minDigits={2}
            numberClassName={numberClassName}
            unitClassName={unitClassName}
            groupMinWidthClass="min-w-[2.25ch]"
          />
        </div>
      </div>

      {/* 第二排：日 : 時間 */}
      <div className={`${rowClass} mt-3 sm:mt-5`}>
        <div className={segmentSlotClass}>
          <CountSegment
            value={remainingMWDH.days}
            unit={tr('countdown.days')}
            minDigits={2}
            numberClassName={numberClassName}
            unitClassName={unitClassName}
            groupMinWidthClass="min-w-[2.25ch]"
          />
        </div>
        <div className={colonSlotClass} aria-hidden>
          <span className={colonClassName}>:</span>
        </div>
        <div className={segmentSlotClass}>
          <CountSegment
            value={remainingMWDH.hours}
            unit={tr('countdown.hours')}
            minDigits={2}
            numberClassName={numberClassName}
            unitClassName={unitClassName}
            groupMinWidthClass="min-w-[2.15ch]"
          />
        </div>
      </div>

      <div className={`${labelClass} mt-4`}>{tr('countdown.until')}</div>
    </div>
  )
}

export const CountdownDisplay = memo(CountdownDisplayInner)
