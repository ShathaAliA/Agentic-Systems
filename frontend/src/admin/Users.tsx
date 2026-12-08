import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { createUser, setUserStatus, type AdminUser, type IssuedAccount } from '../api/admin'
import { fmtNumber } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Confirm, Panel, Result, Status, Table } from '../ui/kit'
import { loadDirectory, members, type Person } from './directory'
import { USER_STATUS } from './messages'
import Modal from './Modal'
import Select from '../ui/Select'
import IssuedPassword from '../ui/IssuedPassword'

/** Staff grouped by department, with search and status filters. */
export default function Users() {
  const page = useLoad(loadDirectory)
  const action = useAction()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  // department groups the admin has folded away, by title
  const [folded, setFolded] = useState<Set<string>>(() => new Set())
  const fold = (title: string) => setFolded((current) => {
    const next = new Set(current)
    if (next.has(title)) next.delete(title); else next.add(title)
    return next
  })
  const [creating, setCreating] = useState(false)
  const [toggle, setToggle] = useState<AdminUser | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [joins, setJoins] = useState('')
  const [issued, setIssued] = useState<IssuedAccount | null>(null)

  const data = page.data
  const department = params.get('department') ?? ''
  const close = () => { setCreating(false); setToggle(null); setName(''); setEmail(''); setJoins(''); setIssued(null); action.clear() }

  const wanted = search.trim().toLowerCase()
  const matches = (p: Person) =>
    (!status || p.user.status === status)
    && (!wanted || p.user.name.toLowerCase().includes(wanted) || p.user.email.toLowerCase().includes(wanted))

  const groups: { id: string | null; title: string; people: Person[] }[] = []
  if (data) {
    for (const d of data.departments.filter((x) => x.status !== 'archived' && (!department || x.id === department))) {
      groups.push({ id: d.id, title: d.name, people: members(data, d.id).filter(matches) })
    }
    if (!department) {
      const outside = data.people.filter((p) => p.memberships.length === 0 && matches(p))
      const platform = outside.filter((p) => data.rolesIn(p, null).length > 0)
      const unassigned = outside.filter((p) => data.rolesIn(p, null).length === 0)
      if (unassigned.length) groups.push({ id: null, title: 'بلا قسم', people: unassigned })
      if (platform.length) groups.push({ id: null, title: 'إدارة المنصة', people: platform })
    }
  }
  const visible = groups.filter((g) => g.people.length > 0 || g.id === department)

  async function submitCreate(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !email.trim()) return
    const created = await action.run(async () => setIssued(await createUser(name.trim(), email.trim(), joins || null)))
    if (created) await page.reload()
  }

  const disabling = toggle?.status === 'active'

  return (
    <Panel title="موظفو الأقسام" actions={
      <button type="button" className="ad-btn ad-btn--primary" onClick={() => { action.clear(); setCreating(true) }}>موظف جديد</button>
    }>
      <div className="ad-filters">
        <input className="ad-input" type="search" aria-label="بحث بالاسم أو البريد" placeholder="ابحث بالاسم أو البريد" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="القسم" value={department} onChange={(v) => setParams(v ? { department: v } : {})}>
          <option value="">كل الأقسام</option>
          {data?.departments.filter((d) => d.status !== 'archived').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </Select>
        <Select aria-label="الحالة" value={status} onChange={setStatus}>
          <option value="">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="inactive">معطّل</option>
        </Select>
      </div>

      <Status loading={page.loading && !data} error={page.error} empty={data && visible.length === 0 && 'لا يوجد موظفون بهذه المواصفات.'} />

      {visible.map((g) => (
        <section key={g.id ?? g.title} className="staff-group" aria-label={g.title}>
          <h3 className="staff-group__title">
            <button type="button" className="ad-fold" aria-expanded={!folded.has(g.title)} onClick={() => fold(g.title)}>
              <svg className="ad-fold__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              {g.title}<span className="staff-group__count">{fmtNumber(g.people.length)}</span>
            </button>
          </h3>
          {folded.has(g.title) ? null : g.people.length === 0 ? <p className="ad-state">لا يوجد موظفون.</p> : (
            <Table head={['الموظف', 'الدور', 'الحالة', '']}>
              {g.people.map((person) => (
                <tr key={person.user.id}>
                  <td>
                    <Link className="staff-name" to={`/admin/users/${person.user.id}`}>{person.user.name}</Link>
                    <span className="staff-mail" dir="ltr">{person.user.email}</span>
                  </td>
                  <td>{data?.rolesIn(person, g.id).join('، ') || '—'}</td>
                  <td><Badge tone={person.user.status}>{USER_STATUS[person.user.status] ?? person.user.status}</Badge></td>
                  <td className="staff-action">
                    <button type="button" className="ad-btn ad-btn--quiet" onClick={() => { action.clear(); setToggle(person.user) }}>
                      {person.user.status === 'active' ? 'تعطيل' : 'تفعيل'}
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      ))}

      <Modal open={creating} title="موظف جديد" onClose={close}>
        {issued ? <IssuedPassword email={issued.email} password={issued.temporary_password} onDone={close} /> : <form onSubmit={submitCreate} noValidate className="ad-form">
          <p className="ad-note">يُنشأ الحساب بكلمة مرور مؤقتة تظهر لك مرة واحدة. اختيار القسم يضيفه إليه بدور موظف.</p>
          <label className="ad-field">الاسم
            <input className="ad-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} autoFocus />
          </label>
          <label className="ad-field">البريد الإلكتروني
            <input className="ad-input ad-ltr" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
          </label>
          <label className="ad-field">القسم
            <Select aria-label="قسم الموظف الجديد" value={joins} onChange={setJoins}>
              <option value="">بلا قسم</option>
              {data?.departments.filter((d) => d.status === 'active').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </label>
          <Result error={action.error} />
          <div className="ad-actions">
            <button type="button" className="ad-btn ad-btn--ghost" onClick={close}>إلغاء</button>
            <button type="submit" className="ad-btn ad-btn--primary" disabled={action.busy || !name.trim() || !email.trim()}>إنشاء</button>
          </div>
        </form>}
      </Modal>

      <Confirm open={Boolean(toggle)} title={disabling ? 'تعطيل الموظف' : 'تفعيل الموظف'} confirm={disabling ? 'تعطيل' : 'تفعيل'}
        danger={disabling} busy={action.busy} error={action.error} onClose={close}
        onConfirm={async () => {
          if (toggle && await action.run(() => setUserStatus(toggle.id, disabling ? 'inactive' : 'active'))) { close(); await page.reload() }
        }}>
        {disabling ? `سيُمنع ${toggle?.name} من الدخول إلى المنصة حتى يُعاد تفعيله.` : `سيتمكّن ${toggle?.name} من الدخول إلى المنصة مجددًا.`}
      </Confirm>
    </Panel>
  )
}
