import { useEffect, useRef, useState } from 'react'

interface Props {
  /** The departments this person may ask; `home` marks their own. */
  departments: { id: string; name: string; home?: boolean }[]
  departmentId: string | null
  /** True while the question goes to every department. */
  general: boolean
  onGeneral: () => void
  onDepartment: (id: string) => void
}

/** At the head of the chat: the general chat, or one department picked from a short list. */
export default function ModeSwitch({ departments, departmentId, general, onGeneral, onDepartment }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  // one's own departments first, then the rest of the company: any may be asked
  const homes = departments.filter((d) => d.home !== false)
  const others = departments.filter((d) => d.home === false)
  const pick = (id: string) => { onDepartment(id); setOpen(false) }
  const option = (d: { id: string; name: string }, tip?: string) => (
    <li key={d.id} role="option" aria-selected={!general && d.id === departmentId} tabIndex={0} className="side__option" title={tip}
      onClick={() => pick(d.id)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(d.id) } }}>
      {d.name}
      {!general && d.id === departmentId && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
    </li>
  )
  const single = departments.length < 2
  return (
    <div className="mode" ref={root} role="group" aria-label="نوع الدردشة">
      <button type="button" className="mode__tab" aria-pressed={general} disabled={single}
        title={single ? 'تحتاج الدردشة العامة إلى أكثر من قسم' : undefined}
        onClick={() => { setOpen(false); onGeneral() }}>
        عام
      </button>
      <button type="button" className="mode__tab" aria-pressed={!general} aria-haspopup="listbox" aria-expanded={open}
        aria-controls="mode-departments" disabled={departments.length === 0} onClick={() => setOpen((v) => !v)}>
        الأقسام
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ul id="mode-departments" className="side__menu" role="listbox" aria-label="الأقسام">
          <li role="presentation" className="side__menu-group">{homes.length > 1 ? 'أقسامك' : 'قسمك'}</li>
          {homes.map((d) => option(d))}
          {others.length > 0 && <li role="presentation" className="side__menu-group">أقسام الشركة</li>}
          {others.map((d) => option(d, 'يجيب من المستندات المتاحة لك، أو يحوّل سؤالك لموظفي القسم'))}
        </ul>
      )}
    </div>
  )
}
