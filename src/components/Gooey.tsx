import { useId, type ReactNode } from 'react'

function GooFilter({ id }: { id: string }) {
  return (
    <svg className="pointer-events-none absolute h-0 w-0" aria-hidden focusable="false">
      <filter id={id}>
        <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
        <feColorMatrix
          in="blur"
          values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8"
        />
      </filter>
    </svg>
  )
}

export type GooeyOption<T extends string> = {
  value: T
  label: ReactNode
}

const BUTTON_CLASS =
  'relative flex min-h-8 min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 text-center sm:px-2 text-xs font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-cyan-300'

type GooeySegmentedProps<T extends string> = {
  label: string
  options: readonly GooeyOption<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

/** 單選切換：底色以兩顆水滴滑到選取項。濾鏡只套在底色層，文字保持銳利。 */
export function GooeySegmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: GooeySegmentedProps<T>) {
  const filterId = `goo-${useId()}`
  const index = Math.max(0, options.findIndex((option) => option.value === value))
  const blobStyle = {
    width: `${100 / options.length}%`,
    transform: `translateX(${index * 100}%)`,
  }

  return (
    <div
      role="group"
      aria-label={label}
      className={`relative rounded-lg bg-white/5 p-0.5 ring-1 ring-inset ring-white/10 ${className}`}
    >
      <GooFilter id={filterId} />
      <div
        className="pointer-events-none absolute inset-0.5"
        style={{ filter: `url(#${filterId})` }}
        aria-hidden
      >
        <span className="goo-blob goo-blob-trail" style={blobStyle} />
        <span className="goo-blob goo-blob-lead" style={blobStyle} />
      </div>
      <div
        className="relative grid"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={`${BUTTON_CLASS} ${
              option.value === value ? 'text-white' : 'text-white/70 hover:text-white'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

type GooeyChipsProps<T extends string> = {
  label: string
  options: readonly GooeyOption<T>[]
  selected: readonly T[]
  onToggle: (value: T) => void
  /** 按鈕層與底色層共用的格線 class，確保兩層永遠對齊 */
  gridClassName: string
}

/** 多選標籤：相鄰的選取項底色會像水滴般融合。 */
export function GooeyChips<T extends string>({
  label,
  options,
  selected,
  onToggle,
  gridClassName,
}: GooeyChipsProps<T>) {
  const filterId = `goo-${useId()}`
  const grid = `grid gap-1 ${gridClassName}`

  return (
    <div
      role="group"
      aria-label={label}
      className="relative rounded-lg bg-white/5 p-0.5 ring-1 ring-inset ring-white/10"
    >
      <GooFilter id={filterId} />
      <div
        className={`pointer-events-none absolute inset-0.5 ${grid}`}
        style={{ filter: `url(#${filterId})` }}
        aria-hidden
      >
        {options.map((option) => (
          <span
            key={option.value}
            className={`goo-chip ${selected.includes(option.value) ? 'goo-chip-on' : ''}`}
          />
        ))}
      </div>
      <div className={`relative ${grid}`}>
        {options.map((option) => {
          const isOn = selected.includes(option.value)
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={isOn}
              onClick={() => onToggle(option.value)}
              className={`${BUTTON_CLASS} ${isOn ? 'text-white' : 'text-white/70 hover:text-white'}`}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
