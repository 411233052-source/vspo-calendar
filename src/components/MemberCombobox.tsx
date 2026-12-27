import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { members } from '../utils/dateUtils'
import { getMemberName, interpolate, t, type UiLang } from '../utils/i18n'
import { searchMembers } from '../utils/memberSearch'

type MemberComboboxProps = {
  uiLang: UiLang
  query: string
  onQueryChange: (value: string) => void
  selectedIds: readonly string[]
  onToggleMember: (memberId: string) => void
}

/** 可搜尋的成員多選欄位：輸入即篩選，選取後變成標籤。 */
export function MemberCombobox({
  uiLang,
  query,
  onQueryChange,
  selectedIds,
  onToggleMember,
}: MemberComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const tr = (key: string) => t(uiLang, key)

  const options = useMemo(() => searchMembers(query), [query])
  const showList = isOpen && options.length > 0

  // iOS 點到不可聚焦的區域時不會觸發 blur，因此另外監聽外部點擊
  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [isOpen])

  const moveTo = (index: number) => {
    setActiveIndex(index)
    document.getElementById(`${listId}-${index}`)?.scrollIntoView({ block: 'nearest' })
  }

  const pick = (memberId: string) => {
    onToggleMember(memberId)
    onQueryChange('')
    setActiveIndex(-1)
    inputRef.current?.focus()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // 日文／中文輸入法選字中的 Enter、方向鍵交還給輸入法
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (options.length === 0) return
      setIsOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      moveTo(activeIndex < 0 && step < 0
        ? options.length - 1
        : (activeIndex + step + options.length) % options.length)
    } else if (event.key === 'Enter') {
      const option = showList ? options[activeIndex] : undefined
      if (option) {
        event.preventDefault()
        pick(option.id)
      }
    } else if (event.key === 'Escape' && showList) {
      // 先收合選單，不要連同整個視窗一起關閉
      event.preventDefault()
      event.stopPropagation()
      setIsOpen(false)
    } else if (event.key === 'Backspace' && query === '' && selectedIds.length > 0) {
      onToggleMember(selectedIds[selectedIds.length - 1]!)
    }
  }

  return (
    <div
      ref={rootRef}
      className="relative min-w-0 flex-1 basis-full md:basis-0"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false)
      }}
    >
      <div
        className="flex max-h-28 min-h-10 cursor-text flex-wrap items-center gap-1.5 overflow-y-auto rounded-lg border border-slate-600 bg-slate-800/90 px-2 py-1.5 transition-colors focus-within:border-sky-400 focus-within:ring-2 focus-within:ring-sky-500/40"
        onClick={() => {
          inputRef.current?.focus()
          setIsOpen(true)
        }}
      >
        {selectedIds.map((id) => {
          const member = members.find((m) => m.id === id)
          if (!member) return null
          const name = getMemberName(member, uiLang)
          return (
            <span
              key={id}
              className="inline-flex max-w-full items-center gap-1 rounded-md border bg-slate-700 py-0.5 pl-2 pr-0.5 text-xs font-semibold text-white"
              style={{ borderColor: member.themeColor }}
            >
              <span className="truncate">{name}</span>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleMember(id)
                }}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-white/70 hover:bg-white/10 hover:text-white"
                aria-label={interpolate(tr('eventModal.removeMember'), { name })}
              >
                ×
              </button>
            </span>
          )
        })}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={tr('eventModal.searchLabel')}
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            showList && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined
          }
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            const next = event.target.value
            onQueryChange(next)
            setActiveIndex(next.trim() ? 0 : -1)
            setIsOpen(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder={selectedIds.length === 0 ? tr('eventModal.searchPlaceholder') : ''}
          className="h-7 min-w-[7rem] flex-1 bg-transparent px-1 text-base text-white outline-none placeholder:text-white/55 md:text-sm"
          autoComplete="off"
          spellCheck={false}
        />
      </div>

      {showList ? (
        <ul
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={tr('eventModal.searchLabel')}
          className="absolute left-0 right-0 top-full z-20 mt-1.5 max-h-64 overflow-y-auto rounded-lg border border-slate-600 bg-slate-900 p-1 shadow-2xl"
          // 保持輸入框焦點，連續選取時手機鍵盤不會跳動
          onMouseDown={(event) => event.preventDefault()}
        >
          {options.map((member, index) => {
            const isSelected = selectedIds.includes(member.id)
            return (
              <li
                key={member.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={isSelected}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => pick(member.id)}
                className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 ${
                  index === activeIndex ? 'bg-slate-700' : ''
                }`}
              >
                <img
                  src={member.image_url}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 shrink-0 rounded-full object-cover"
                  style={{ backgroundColor: member.themeColor }}
                />
                <span className="min-w-0 flex-1 truncate text-sm text-white">
                  {member.name_jp}
                  <span className="ml-2 text-xs text-white/60">{member.name_en}</span>
                </span>
                {isSelected ? <span className="pr-1 text-sm text-cyan-300">✓</span> : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
