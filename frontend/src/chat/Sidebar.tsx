import { useEffect, useRef, useState } from 'react'
import type { Conversation, Usage } from '../api/chat'
import Meter from '../ui/Meter'
import { fmtWhen } from './format'

type Tab = 'all' | 'fav' | 'archived'

interface Props {
  conversations: Conversation[]
  /** Each conversation's first question, once read; a conversation without one is named by its date. */
  titles: Record<string, string | null>
  favourites: string[]
  archived: string[]
  /** The departments this person may ask, with the one the next question goes to. */
  departments: { id: string; name: string; home?: boolean }[]
  departmentId: string | null
  onDepartment: (id: string) => void
  /** The departments of a combined question; null while asking a single one. */
  combined: string[] | null
  onCombine: () => void
  activeId: string | null
  open: boolean
  usage: Usage | null
  onToggleFavourite: (id: string) => void
  onToggleArchived: (id: string) => void
  /** Renames one's own conversation; an empty name goes back to its first question. */
  onRename: (id: string, title: string) => Promise<void>
  onSelect: (id: string) => void
  onClose: () => void
}

const SPARK = 'M12 3l1.8 4.6L18 9l-4.2 1.4L12 15l-1.8-4.6L6 9l4.2-1.4z'

/** The department the questions go to, chosen from a short list under the chip; closes on an outside click or Escape. */
function DepartmentPicker({ departments, value, combined, onChange, onCombine }: { departments: { id: string; name: string; home?: boolean }[]; value: string | null; combined: string[] | null; onChange: (id: string) => void; onCombine: () => void }) {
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
  const chosen = departments.find((d) => d.id === value)
  // one's own departments first, then the rest of the company: any may be asked
  const homes = departments.filter((d) => d.home !== false)
  const others = departments.filter((d) => d.home === false)
  const option = (d: { id: string; name: string }, tip?: string) => (
    <li key={d.id} role="option" aria-selected={!combined && d.id === value} tabIndex={0} className="side__option" title={tip}
      onClick={() => { onChange(d.id); setOpen(false) }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange(d.id); setOpen(false) } }}>
      {d.name}
      {!combined && d.id === value && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
    </li>
  )
  if (!chosen) return <p className="side__empty">لا يوجد قسم مرتبط بحسابك.</p>
  return (
    <div className="side__picker" ref={root}>
      <button type="button" className="side__dept" aria-haspopup="listbox" aria-expanded={open} aria-controls="side-departments" onClick={() => setOpen((v) => !v)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SPARK} /></svg>
        <span className="side__dept-name">{combined ? `عدة أقسام (${combined.length})` : chosen.name}</span>
        <svg className="side__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ul id="side-departments" className="side__menu" role="listbox" aria-label="الأقسام">
          <li role="presentation" className="side__menu-group">{homes.length > 1 ? 'أقسامك' : 'قسمك'}</li>
          {homes.map((d) => option(d))}
          {others.length > 0 && <li role="presentation" className="side__menu-group">أقسام الشركة</li>}
          {others.map((d) => option(d, 'يجيب من المستندات المتاحة لك، أو يحوّل سؤالك لموظفي القسم'))}
          {departments.length > 1 && (
            <li role="option" aria-selected={Boolean(combined)} tabIndex={0} className="side__option side__option--many"
              onClick={() => { setOpen(false); onCombine() }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(false); onCombine() } }}>
              عدة أقسام…
              {combined && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

const STAR = 'M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z'
const ARCHIVE = 'M4.5 8.5 6.5 5h11l2 3.5 M4.5 8.5h15V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18z M12 11v5 M9.5 13.5 12 16l2.5-2.5'

/** A row's small menu: rename. Taking a conversation off the list is done by archiving it. */
function RowMenu({ title, onRename }: { title: string; onRename: () => void }) {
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
  return (
    <div className="side__more" ref={root}>
      <button type="button" className="side__more-btn" aria-haspopup="menu" aria-expanded={open} aria-label={`خيارات «${title}»`} onClick={() => setOpen((v) => !v)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>
      </button>
      {open && (
        <div className="side__more-menu" role="menu">
          <button type="button" role="menuitem" className="side__more-item" onClick={() => { setOpen(false); onRename() }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" /></svg>إعادة التسمية
          </button>
        </div>
      )}
    </div>
  )
}

/** The name field that replaces a row while it is being renamed: Enter saves, Escape cancels. */
function RenameField({ initial, onSave, onCancel }: { initial: string; onSave: (title: string) => Promise<void>; onCancel: () => void }) {
  const [value, setValue] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function save() {
    if (busy) return
    if (value.trim() === initial.trim()) { onCancel(); return }
    setBusy(true); setFailed(false)
    try { await onSave(value) } catch { setFailed(true); setBusy(false) }
  }
  return (
    <form className="side__rename" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <input
        className="side__rename-input"
        aria-label="اسم المحادثة"
        maxLength={120}
        value={value}
        disabled={busy}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel() } }}
        onBlur={() => void save()}
      />
      {failed && <span className="side__rename-error" role="alert">تعذّر الحفظ</span>}
    </form>
  )
}

export default function Sidebar({
  conversations, titles, favourites, archived, departments, departmentId, onDepartment, combined, onCombine, activeId, open, usage, onToggleFavourite, onToggleArchived, onRename, onSelect, onClose,
}: Props) {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [renaming, setRenaming] = useState<string | null>(null)
  const nameOf = (c: Conversation) => c.title || titles[c.conversation_id] || fmtWhen(c.created_at)
  // The API lists oldest first; people expect the newest on top.
  const all = [...conversations].reverse()
  const inTab = all.filter((c) => {
    const id = c.conversation_id
    if (tab === 'archived') return archived.includes(id)
    if (tab === 'fav') return favourites.includes(id)
    return !archived.includes(id)
  })
  const needle = query.trim().toLowerCase()
  const items = needle ? inTab.filter((c) => nameOf(c).toLowerCase().includes(needle)) : inTab
  const tabs: { id: Tab; label: string }[] = [{ id: 'all', label: 'الكل' }, { id: 'fav', label: 'المفضلة' }, { id: 'archived', label: 'المؤرشفة' }]

  return (
    <aside className="side" data-open={open} aria-label="المحادثات">
      <div className="side__top">
        <button type="button" className="side__close" onClick={onClose} aria-label="إغلاق القائمة">✕</button>
      </div>

      <section className="side__group">
        <h2 className="side__title">القسم</h2>
        <DepartmentPicker departments={departments} value={departmentId} combined={combined} onChange={onDepartment} onCombine={onCombine} />
      </section>

      <section className="side__group side__group--list">
        <h2 className="side__title" id="side-convos">محادثاتك</h2>
        <div className="side__tabs" role="tablist" aria-labelledby="side-convos">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`side-tab-${t.id}`}
              className="side__tab"
              aria-selected={tab === t.id}
              aria-controls="side-panel"
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <label className="side__search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></svg>
          <span className="visually-hidden">ابحث في محادثاتك</span>
          <input type="search" className="side__search-input" placeholder="ابحث في محادثاتك" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && (
            <button type="button" className="side__search-clear" aria-label="مسح البحث" onClick={() => setQuery('')}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
            </button>
          )}
        </label>
        <div id="side-panel" role="tabpanel" aria-labelledby={`side-tab-${tab}`} className="side__panel">
          {items.length === 0 ? (
            <p className="side__empty">
              {needle ? `لا توجد محادثة باسم «${query.trim()}».`
                : tab === 'all' ? 'لا توجد محادثات بعد.'
                : tab === 'fav' ? 'لا محادثات مفضلة بعد. علّم محادثة بالنجمة.'
                : 'لا محادثات مؤرشفة. أرشف محادثة من زر الصندوق بجانب النجمة.'}
            </p>
          ) : (
            <ul className="side__list">
              {items.map((c) => {
                const id = c.conversation_id
                const title = nameOf(c)
                const starred = favourites.includes(id)
                const shelved = archived.includes(id)
                if (renaming === id) {
                  return (
                    <li key={id} className="side__row side__row--editing">
                      <RenameField initial={title} onCancel={() => setRenaming(null)}
                        onSave={async (next) => { await onRename(id, next); setRenaming(null) }} />
                    </li>
                  )
                }
                return (
                  <li key={id} className="side__row">
                    <button
                      type="button"
                      className="side__item"
                      aria-current={id === activeId ? 'true' : undefined}
                      title={title}
                      onClick={() => onSelect(id)}
                    >
                      {title}
                    </button>
                    <button
                      type="button"
                      className="side__star"
                      aria-pressed={starred}
                      aria-label={starred ? `إزالة «${title}» من المفضلة` : `إضافة «${title}» إلى المفضلة`}
                      onClick={() => onToggleFavourite(id)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR} /></svg>
                    </button>
                    <button
                      type="button"
                      className="side__star side__archive"
                      aria-pressed={shelved}
                      aria-label={shelved ? `إعادة «${title}» من الأرشيف` : `أرشفة «${title}»`}
                      title={shelved ? 'إلغاء الأرشفة' : 'أرشفة'}
                      onClick={() => onToggleArchived(id)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ARCHIVE} /></svg>
                    </button>
                    <RowMenu title={title} onRename={() => setRenaming(id)} />
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {usage?.configured && usage.daily_remaining !== null && (
        <section className="side__usage" aria-label="حدّ الاستخدام">
          <Meter label="أسئلة اليوم" used={usage.daily_used_or_held} left={usage.daily_remaining} />
        </section>
      )}
    </aside>
  )
}
