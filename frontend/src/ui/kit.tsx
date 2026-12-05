import type { ReactNode } from 'react'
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

export function Block({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="ad-block" aria-label={title}>
      <div className="ad-head">
        <h3 className="ad-h3">{title}</h3>
        {actions}
      </div>
      {children}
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

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="ad-scroll">
      <table className="ad-table">
        <thead><tr>{head.map((h, i) => <th scope="col" key={i}>{h || <span className="visually-hidden">إجراء</span>}</th>)}</tr></thead>
        <tbody>{children}</tbody>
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
