import { Children, isValidElement, useId, useState, type ReactElement, type ReactNode } from 'react'
import Modal from '../admin/Modal'

export function Panel({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="ad-panel" aria-label={title}>
      <div className="ad-head">
        <h2 className="ad-h2">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

/**
 * A titled section. With `collapsible` its title is a button that folds the content away, like a folder in a
 * file tree: the chevron points toward the reading start when folded and down when open.
 */
export function Block({ title, actions, children, collapsible = false, defaultOpen = true }: {
  title: string; actions?: ReactNode; children: ReactNode; collapsible?: boolean; defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const shown = !collapsible || open
  return (
    <section className="ad-block" aria-label={title}>
      <div className="ad-head">
        {collapsible ? (
          <h3 className="ad-h3">
            <button type="button" className="ad-fold" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
              <svg className="ad-fold__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              {title}
            </button>
          </h3>
        ) : <h3 className="ad-h3">{title}</h3>}
        {shown && actions}
      </div>
      {collapsible ? <div id={id} className="ad-block__body" hidden={!shown}>{children}</div> : children}
    </section>
  )
}

export function Status({ loading, error, empty }: { loading?: boolean; error?: string; empty?: string | false | null }) {
  if (error) return <p className="ad-error" role="alert">{error}</p>
  if (loading) return <p className="ad-state" role="status">جارٍ التحميل…</p>
  if (empty) return <p className="ad-state">{empty}</p>
  return null
}

export function Result({ error, done }: { error: string; done?: string }) {
  if (error) return <p className="ad-error" role="alert">{error}</p>
  if (done) return <p className="ad-done" role="status">{done}</p>
  return null
}

type CellProps = { children?: ReactNode; 'data-sort'?: string | number }

/** The plain text of a rendered cell, for sorting. */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node.props as CellProps).children)
  return ''
}

/** A cell's sort key: its `data-sort` if given (dates, amounts), else its text; numbers compare as numbers. */
function keyOf(row: ReactNode, col: number): string | number {
  if (!isValidElement(row)) return ''
  const cell = Children.toArray((row.props as CellProps).children)[col]
  if (!isValidElement(cell)) return ''
  const props = cell.props as CellProps
  const raw = props['data-sort'] ?? textOf(props.children)
  if (typeof raw === 'number') return raw
  const latin = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/[٬,]/g, '').trim()
  return /^[-+]?\$?\s*\d+(\.\d+)?\s*%?$/.test(latin) ? Number(latin.replace(/[^\d.+-]/g, '')) : raw.trim()
}

const collator = new Intl.Collator('ar', { numeric: true, sensitivity: 'base' })

/**
 * A data table. Unless `sortable` is false, each titled column header is a button: ascending, then descending, then back to
 * the order the rows came in. Give a cell `data-sort` when its text does not sort well (a formatted date).
 */
export function Table({ head, children, sortable = true }: { head: string[]; children: ReactNode; sortable?: boolean }) {
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null)
  let rows = Children.toArray(children)
  if (sort) {
    rows = rows
      .map((row, i) => ({ row, i, key: keyOf(row, sort.col) }))
      .sort((a, b) => {
        const by = typeof a.key === 'number' && typeof b.key === 'number' ? a.key - b.key : collator.compare(String(a.key), String(b.key))
        return by * sort.dir || a.i - b.i
      })
      .map((x) => x.row)
  }
  function cycle(col: number) {
    setSort((s) => (s?.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null))
  }
  return (
    <div className="ad-scroll">
      <table className="ad-table">
        <thead><tr>{head.map((h, i) => {
          if (!h) return <th scope="col" key={i}><span className="visually-hidden">إجراء</span></th>
          if (!sortable) return <th scope="col" key={i}>{h}</th>
          const dir = sort?.col === i ? sort.dir : 0
          return (
            <th scope="col" key={i} aria-sort={dir === 1 ? 'ascending' : dir === -1 ? 'descending' : 'none'}>
              <button type="button" className="ad-sort" data-dir={dir} onClick={() => cycle(i)}>
                {h}
                <svg className="ad-sort__icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path className="ad-sort__down" d="M9 5v13M5.5 14.5 9 18l3.5-3.5" />
                  <path className="ad-sort__up" d="M15 19V6M11.5 9.5 15 6l3.5 3.5" />
                </svg>
              </button>
            </th>
          )
        })}</tr></thead>
        <tbody>{rows as ReactElement[]}</tbody>
      </table>
    </div>
  )
}

export function Badge({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={`ad-badge${tone ? ` ad-badge--${tone}` : ''}`}>{children}</span>
}

interface ConfirmProps {
  open: boolean; title: string; confirm: string; busy: boolean; error: string; danger?: boolean
  onConfirm: () => void; onClose: () => void; children: ReactNode
}

export function Confirm({ open, title, confirm, busy, error, danger, onConfirm, onClose, children }: ConfirmProps) {
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <div className="ad-note">{children}</div>
      <Result error={error} />
      <div className="ad-actions">
        <button type="button" className="ad-btn ad-btn--ghost" onClick={onClose}>إلغاء</button>
        <button type="button" className={`ad-btn ${danger ? 'ad-btn--danger' : 'ad-btn--primary'}`} disabled={busy} onClick={onConfirm}>
          {busy ? 'جارٍ التنفيذ…' : confirm}
        </button>
      </div>
    </Modal>
  )
}

/**
 * A file field in Arabic: the browser's own picker writes its labels in the browser's language, so the real input is
 * hidden and a button and the chosen name stand in for it. Place it inside the field's <label>, which opens the picker.
 */
export function FilePicker({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  return (
    <span className="file">
      <input className="file__input visually-hidden" type="file" onChange={(e) => onChange(e.target.files?.[0] ?? null)} />
      <span className="file__btn" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>
        اختر ملفًا
      </span>
      <span className={`file__name${file ? '' : ' file__name--empty'}`}>{file ? file.name : 'لم يُختر ملف'}</span>
    </span>
  )
}
