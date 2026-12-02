import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { archiveDepartment, createDepartment, type AdminDepartment } from '../api/admin'
import { fmtNumber } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Confirm, Result, Status } from '../ui/kit'
import { loadDirectory, members } from './directory'
import { DEPT_STATUS } from './messages'
import Modal from './Modal'

/** One card per department: its state, who heads it and how many people it has. */
export default function Departments() {
  const page = useLoad(loadDirectory)
  const action = useAction()
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<AdminDepartment | null>(null)
  const [name, setName] = useState('')

  const data = page.data
  // A deleted department leaves the board; the server keeps its data and records (it only archives).
  const shown = data?.departments.filter((d) => d.status !== 'archived') ?? []
  const headOf = (id: string) =>
    data?.people.find((p) => data.rolesIn(p, id).includes('رئيس قسم'))?.user.name ?? null
  const close = () => { setCreating(false); setDeleting(null); setName(''); action.clear() }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (name.trim() && await action.run(() => createDepartment(name.trim()))) { close(); await page.reload() }
  }

  return (
    <div className="ad-panel">
      <div className="ad-toolbar ad-toolbar--end">
        <button type="button" className="ad-btn ad-btn--primary" onClick={() => { action.clear(); setCreating(true) }}>قسم جديد</button>
      </div>
      <Status loading={page.loading && !data} error={page.error} empty={data && shown.length === 0 && 'لا توجد أقسام.'} />
      <ul className="dept-grid">
        {shown.map((d) => {
          const head = headOf(d.id)
          return (
            <li key={d.id} className="ad-card dept-card">
              <div className="dept-card__top">
                <h3 className="ad-h3">{d.name}</h3>
                <Badge tone={d.status}>{DEPT_STATUS[d.status] ?? d.status}</Badge>
              </div>
              <dl className="dept-card__facts">
                <div><dt>رئيس القسم</dt><dd>{head ?? 'لم يُعيَّن'}</dd></div>
                <div><dt>الموظفون</dt><dd>{data ? fmtNumber(members(data, d.id).length) : '—'}</dd></div>
              </dl>
              <div className="dept-card__actions">
                <Link className="ad-btn ad-btn--ghost" to={`/admin/users?department=${d.id}`}>عرض الموظفين</Link>
                <button type="button" className="ad-btn ad-btn--quiet ad-btn--remove" aria-label={`حذف قسم ${d.name}`}
                  onClick={() => { action.clear(); setDeleting(d) }}>حذف</button>
              </div>
            </li>
          )
        })}
      </ul>

      <Modal open={creating} title="قسم جديد" onClose={close}>
        <form onSubmit={submit} noValidate className="ad-form">
          <p className="ad-note">يبدأ القسم بحالة «قيد التجهيز» إلى أن تكتمل قاعدة بياناته المعزولة.</p>
          <label className="ad-field">اسم القسم
            <input className="ad-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} autoFocus />
          </label>
          <Result error={action.error} />
          <div className="ad-actions">
            <button type="button" className="ad-btn ad-btn--ghost" onClick={close}>إلغاء</button>
            <button type="submit" className="ad-btn ad-btn--primary" disabled={action.busy || !name.trim()}>إنشاء</button>
          </div>
        </form>
      </Modal>

      <Confirm open={Boolean(deleting)} title="حذف القسم" confirm="حذف" danger busy={action.busy} error={action.error} onClose={close}
        onConfirm={async () => { if (deleting && await action.run(() => archiveDepartment(deleting.id))) { close(); await page.reload() } }}>
        <p>سيُحذف قسم «{deleting?.name}» من اللوحة ويتوقف استخدامه: لن يستطيع موظفوه ({fmtNumber(deleting && data ? members(data, deleting.id).length : 0)}) السؤال فيه ولا الوصول إلى مستنداته.</p>
        <p>تبقى بياناته وسجلاته محفوظة في الخادم، ولا يمكن التراجع من اللوحة ولا إنشاء قسم جديد بالاسم نفسه.</p>
      </Confirm>
    </div>
  )
}
