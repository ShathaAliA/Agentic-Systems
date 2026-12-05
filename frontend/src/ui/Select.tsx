import { Children, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react'

interface Option { value: string; label: ReactNode }

/** `<option>` children, arrays included, read as plain value/label pairs. */
function readOptions(children: ReactNode): Option[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child) || child.type !== 'option') return []
    const { value, children: label } = (child as ReactElement<{ value?: string; children?: ReactNode }>).props
    return [{ value: String(value ?? ''), label }]
  })
}

interface Props {
  value: string
  onChange: (value: string) => void
  children: ReactNode
  'aria-label'?: string
  className?: string
}

/**
 * A dropdown in the landing menu's style, used in place of a native `<select>`.
 * Takes the same `<option>` children; a button opens a listbox driven by the keyboard
 * (arrows, Home, End, Enter, Escape) or the pointer.
 */
export default function Select({ value, onChange, children, 'aria-label': label, className = '' }: Props) {
  const options = readOptions(children)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const id = useId()
  const selected = Math.max(0, options.findIndex((o) => o.value === value))

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    list.current?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  function show() { setActive(selected); setOpen(true) }
  function pick(i: number) {
    setOpen(false)
    button.current?.focus()
    if (options[i] && options[i].value !== value) onChange(options[i].value)
  }

  function onListKey(e: React.KeyboardEvent) {
    const last = options.length - 1
    const moves: Record<string, number> = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last }
    if (e.key in moves) { e.preventDefault(); setActive(moves[e.key]) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active) }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); button.current?.focus() }
    else if (e.key === 'Tab') setOpen(false)
  }

  return (
    <div className={`sel ${className}`.trim()} ref={root}>
      <button
        ref={button}
        type="button"
        className="ad-select sel__btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={label}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show() } }}
      >
        <span className="sel__value">{options[selected]?.label}</span>
        <svg className="sel__caret" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          className="sel__panel"
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={onListKey}
          // inside a <label>, a click here would otherwise be forwarded to the button and reopen the list
          onClick={(e) => e.preventDefault()}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              data-i={i}
              role="option"
              aria-selected={i === selected}
              className={`sel__item${i === active ? ' sel__item--active' : ''}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(i)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
