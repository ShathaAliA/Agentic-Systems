import { useState, type FormEvent } from 'react'
import { allDepartments, allUsers, bindHead, issueGrant, listGrants, revokeGrant } from '../api/manage'
import { fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Result, Status, Table } from '../ui/kit'
import { GRANT_STATE, shortId } from '../ui/labels'
import Select from '../ui/Select'

/** Who heads a department: bind a head to an existing one, or authorise someone to create theirs. */
export default function Heads({ view }: { view: 'bind' | 'grants' }) {
  const page = useLoad(async () => {
    const [grants, users, departments] = await Promise.all([listGrants(), allUsers(), allDepartments()])
    const deleted = new Set(departments.filter((d) => d.status === 'archived').map((d) => d.id))
    return { grants: grants.filter((g) => !g.department_id || !deleted.has(g.department_id)), users: users.filter((u) => u.status === 'active'), departments }
  })
  const bind = useAction()
  const grant = useAction()
  const [dept, setDept] = useState('')
  const [head, setHead] = useState('')
  const [grantee, setGrantee] = useState('')
  const [name, setName] = useState('')

  const data = page.data
  if (!data) return <Block title="رؤساء الأقسام"><Status loading={page.loading} error={page.error} /></Block>
  const userName = (id: string | null) => data.users.find((u) => u.id === id)?.name ?? (id ? shortId(id) : '—')
  const options = data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)

  async function submitBind(e: FormEvent) {
    e.preventDefault()
    if (await bind.run(() => bindHead(dept, head), 'عُيّن رئيس القسم.')) await page.reload()
  }
  async function submitGrant(e: FormEvent) {
    e.preventDefault()
    if (await grant.run(() => issueGrant(grantee, name.trim()), 'أُصدر التفويض.')) { setName(''); await page.reload() }
  }

  if (view === 'bind') {
    return (
      <Block collapsible title="تعيين رئيس لقسم أو تغييره">
        <p className="ad-note">عند التغيير يبقى الرئيس السابق موظفًا في القسم.</p>
        <form className="ad-row" onSubmit={submitBind}>
          <label className="ad-field">القسم
            <Select value={dept} onChange={setDept}>
              <option value="">اختر قسمًا</option>
              {data.departments.filter((d) => d.status !== 'archived').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </label>
          <label className="ad-field">الرئيس
            <Select value={head} onChange={setHead}>
              <option value="">اختر مستخدمًا</option>{options}
            </Select>
          </label>
          <button type="submit" className="ad-btn ad-btn--primary" disabled={bind.busy || !dept || !head}>تعيين</button>
        </form>
        <Result error={bind.error} done={bind.done} />
      </Block>
    )
  }

  return (
      <Block collapsible title="تفويضات إنشاء الأقسام">
        <p className="ad-note">يتيح التفويض لشخص واحد إنشاء قسم بالاسم المحدد ويصبح رئيسه.</p>
        <form className="ad-row" onSubmit={submitGrant}>
          <label className="ad-field">اسم القسم
            <input className="ad-input" value={name} maxLength={150} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="ad-field">المفوَّض
            <Select value={grantee} onChange={setGrantee}>
              <option value="">اختر مستخدمًا</option>{options}
            </Select>
          </label>
          <button type="submit" className="ad-btn ad-btn--primary" disabled={grant.busy || !grantee || !name.trim()}>إصدار تفويض</button>
        </form>
        <Result error={grant.error} done={grant.done} />
        <Status empty={data.grants.length === 0 && 'لا توجد تفويضات.'} />
        {data.grants.length > 0 && (
          <Table head={['القسم', 'المفوَّض', 'الحالة', 'صدر في', '']}>
            {data.grants.map((g) => (
              <tr key={g.id}>
                <td>{g.name}</td>
                <td>{userName(g.head_user_id)}</td>
                <td><Badge>{GRANT_STATE[g.state] ?? g.state}</Badge></td>
                <td data-sort={g.created_at}>{fmtWhen(g.created_at)}</td>
                <td>
                  {g.state === 'pending' && (
                    <button type="button" className="ad-btn ad-btn--ghost" disabled={grant.busy}
                      onClick={async () => { if (await grant.run(() => revokeGrant(g.id), 'أُلغي التفويض.')) await page.reload() }}>
                      إلغاء
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Block>
  )
}
