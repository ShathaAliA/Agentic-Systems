import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  allDepartments, assignRole, getUser, listAssignments, listMemberships, listRoles, revokeRole, setMembership,
  userEvents, userUsage, type Assignment,
} from '../api/manage'
import { fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import Meter from '../ui/Meter'
import { Badge, Block, Confirm, Panel, Result, Status, Table } from '../ui/kit'
import { EVENT_NAME, ROLE_NAME, money } from '../ui/labels'
import { USER_STATUS } from './messages'
import Modal from './Modal'
import IssuedPassword from '../ui/IssuedPassword'
import { issuePassword, type IssuedAccount } from '../api/admin'
import Select from '../ui/Select'

export default function UserDetail() {
  const { userId = '' } = useParams()
  const page = useLoad(async () => {
    const [user, memberships, assignments, roles, departments, events, usage] = await Promise.all([
      getUser(userId), listMemberships(userId), listAssignments(userId), listRoles(), allDepartments(),
      userEvents(userId), userUsage(userId).catch(() => null),
    ])
    return { user, memberships, assignments, roles, departments, events, usage }
  }, userId)

  const action = useAction()
  const [memberDept, setMemberDept] = useState('')
  const [roleId, setRoleId] = useState('')
  const [roleDept, setRoleDept] = useState('')
  const [revoking, setRevoking] = useState<Assignment | null>(null)
  const [issued, setIssued] = useState<IssuedAccount | null>(null)

  const data = page.data
  if (!data) return <Panel title="المستخدم"><Status loading={page.loading} error={page.error} /></Panel>

  const deptName = (id: string | null) => {
    const d = data.departments.find((x) => x.id === id)
    return d ? (d.status === 'archived' ? `${d.name} (محذوف)` : d.name) : '—'
  }
  const roleName = (id: string) => {
    const name = data.roles.find((r) => r.id === id)?.name ?? id
    return ROLE_NAME[name] ?? name
  }
  const active = data.departments.filter((d) => d.status === 'active')
  const joined = data.memberships.filter((m) => m.status === 'active').map((m) => m.department_id)
  const role = data.roles.find((r) => r.id === roleId)

  async function change(operation: () => Promise<unknown>, success: string) {
    if (await action.run(operation, success)) await page.reload()
  }

  function addMembership(e: FormEvent) {
    e.preventDefault()
    if (memberDept) void change(() => setMembership(userId, memberDept, 'active'), 'فُعّلت العضوية.')
  }

  function addRole(e: FormEvent) {
    e.preventDefault()
    if (!role || (role.scope === 'department' && !roleDept)) return
    void change(() => assignRole(userId, role.id, role.scope === 'global' ? null : roleDept), 'مُنح الدور.')
  }

  return (
    <Panel title={data.user.name} actions={<>
      <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
        onClick={() => void action.run(async () => setIssued(await issuePassword(userId)))}>كلمة مرور مؤقتة</button>
      <Link className="ad-btn ad-btn--ghost" to="/admin/users">كل الموظفين</Link>
    </>}>
      <Modal open={issued !== null} title="كلمة مرور مؤقتة" onClose={() => setIssued(null)}>
        {issued && <IssuedPassword email={issued.email} password={issued.temporary_password} onDone={() => setIssued(null)} />}
      </Modal>
      <p className="ad-lead">
        <span dir="ltr">{data.user.email}</span> · <Badge tone={data.user.status}>{USER_STATUS[data.user.status] ?? data.user.status}</Badge>
      </p>
      <Result error={action.error} done={action.done} />
      <p className="ad-note">أي تغيير في العضوية أو الأدوار ينهي جلسات هذا المستخدم، فيدخل من جديد.</p>

      {data.usage?.configured && (
        <div className="ad-grid">
          <div className="ad-card"><Meter label="أسئلة اليوم" used={data.usage.daily_used_or_held} left={data.usage.daily_remaining} /></div>
          <div className="ad-card"><Meter label="أسئلة هذا الشهر" used={data.usage.monthly_used_or_held} left={data.usage.monthly_remaining} /></div>
          <div className="ad-card"><span>المصروف</span><span className="ad-stat">{money(data.usage.spent_micro_usd)}</span></div>
        </div>
      )}

      <Block collapsible title="العضوية في الأقسام">
        <Status empty={data.memberships.length === 0 && 'ليست له عضوية في أي قسم.'} />
        {data.memberships.length > 0 && (
          <Table head={['القسم', 'الحالة', '']}>
            {data.memberships.map((m) => (
              <tr key={m.id}>
                <td>{deptName(m.department_id)}</td>
                <td><Badge tone={m.status}>{USER_STATUS[m.status] ?? m.status}</Badge></td>
                <td>
                  <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
                    onClick={() => void change(() => setMembership(userId, m.department_id, m.status === 'active' ? 'inactive' : 'active'), 'حُدّثت العضوية.')}>
                    {m.status === 'active' ? 'تعطيل' : 'تفعيل'}
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <form className="ad-row" onSubmit={addMembership}>
          <label className="ad-field">قسم
            <Select value={memberDept} onChange={setMemberDept}>
              <option value="">اختر قسمًا</option>
              {active.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </label>
          <button type="submit" className="ad-btn ad-btn--primary" disabled={action.busy || !memberDept}>إضافة عضوية</button>
        </form>
      </Block>

      <Block collapsible title="الأدوار">
        <Status empty={data.assignments.length === 0 && 'لا يحمل أي دور.'} />
        {data.assignments.length > 0 && (
          <Table head={['الدور', 'القسم', '']}>
            {data.assignments.map((a) => (
              <tr key={a.id}>
                <td>{roleName(a.role_id)}</td>
                <td>{a.department_id ? deptName(a.department_id) : 'كل المنصة'}</td>
                <td><button type="button" className="ad-btn ad-btn--ghost" onClick={() => { action.clear(); setRevoking(a) }}>سحب</button></td>
              </tr>
            ))}
          </Table>
        )}
        <form className="ad-row" onSubmit={addRole}>
          <label className="ad-field">الدور
            <Select value={roleId} onChange={setRoleId}>
              <option value="">اختر دورًا</option>
              {data.roles.map((r) => <option key={r.id} value={r.id}>{ROLE_NAME[r.name] ?? r.name}</option>)}
            </Select>
          </label>
          {role?.scope === 'department' && (
            <label className="ad-field">في قسم
              <Select value={roleDept} onChange={setRoleDept}>
                <option value="">اختر من أقسام عضويته</option>
                {active.filter((d) => joined.includes(d.id)).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </label>
          )}
          <button type="submit" className="ad-btn ad-btn--primary" disabled={action.busy || !role || (role.scope === 'department' && !roleDept)}>منح الدور</button>
        </form>
      </Block>

      <Block collapsible title="سجل التغييرات">
        <Status empty={data.events.length === 0 && 'لا توجد تغييرات مسجّلة.'} />
        {data.events.length > 0 && (
          <Table head={['التغيير', 'الوقت']}>
            {data.events.map((e) => <tr key={e.id}><td>{EVENT_NAME[e.action] ?? e.action}</td><td data-sort={e.created_at}>{fmtWhen(e.created_at)}</td></tr>)}
          </Table>
        )}
      </Block>

      <Confirm open={Boolean(revoking)} title="سحب الدور" confirm="سحب" danger busy={action.busy} error={action.error}
        onClose={() => setRevoking(null)}
        onConfirm={async () => {
          if (revoking && await action.run(() => revokeRole(userId, revoking.id), 'سُحب الدور.')) {
            setRevoking(null)
            await page.reload()
          }
        }}>
        سيُسحب دور «{revoking ? roleName(revoking.role_id) : ''}» من {data.user.name}.
      </Confirm>
    </Panel>
  )
}
