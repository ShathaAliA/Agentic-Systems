import { useState, type FormEvent } from 'react'
import { addMember, listMembers, setDelegation, setMemberStatus, type Member } from '../api/department'
import { fmtNumber } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Confirm, Panel, Result, Status, Table } from '../ui/kit'
import { money, ROLE_NAME } from '../ui/labels'
import Modal from '../admin/Modal'
import IssuedPassword from '../ui/IssuedPassword'

const count = (value: number | null) => (value === null ? '—' : fmtNumber(value))

/** The head's own members: who may add documents and answer, how much they ask, and who is stopped. */
export default function Members({ departmentId }: { departmentId: string }) {
  const page = useLoad(() => listMembers(departmentId), departmentId)
  const action = useAction()
  const [stopping, setStopping] = useState<Member | null>(null)
  const rows = page.data ?? []
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null)
  const close = () => { setAdding(false); setName(''); setEmail(''); setIssued(null); action.clear() }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !email.trim()) return
    await change(async () => {
      const added = await addMember(departmentId, name.trim(), email.trim())
      setIssued({ email: added.member.email, password: added.temporary_password })
    }, '')
  }

  async function change(operation: () => Promise<unknown>, success: string) {
    const ok = await action.run(operation, success)
    if (ok) await page.reload()
    return ok
  }

  return (
    <Panel title="أعضاء القسم" actions={
      <button type="button" className="ad-btn ad-btn--primary" onClick={() => { action.clear(); setAdding(true) }}>عضو جديد</button>
    }>
      <Modal open={adding} title="عضو جديد" onClose={close}>
        {issued ? <IssuedPassword email={issued.email} password={issued.password} onDone={close} /> : (
          <form onSubmit={submit} noValidate className="ad-form">
            <p className="ad-note">يُنشأ حساب جديد بدور موظف في قسمك. من له حساب مسبق يضيفه الأدمن.</p>
            <label className="ad-field">الاسم
              <input className="ad-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} autoFocus />
            </label>
            <label className="ad-field">البريد الإلكتروني
              <input className="ad-input ad-ltr" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} />
            </label>
            <Result error={action.error} />
            <div className="ad-actions">
              <button type="button" className="ad-btn ad-btn--ghost" onClick={close}>إلغاء</button>
              <button type="submit" className="ad-btn ad-btn--primary" disabled={action.busy || !name.trim() || !email.trim()}>إنشاء</button>
            </div>
          </form>
        )}
      </Modal>
      <p className="ad-note">
        المفوَّض يرفع المستندات ويرد على طلبات الموظفين، والاعتماد والنشر يبقيان لك. أرقام الأسئلة والتكلفة تشمل
        كل استخدام العضو في المنصة، ولا تُعرض نصوص أسئلته.
      </p>
      <Result error={stopping || adding ? '' : action.error} done={action.done} />
      <Status loading={page.loading && !page.data} error={page.error} empty={page.data && rows.length === 0 && 'لا يوجد أعضاء.'} />
      {rows.length > 0 && (
        <Table head={['العضو', 'الحالة', 'أسئلة الشهر', 'تكلفة الشهر', '']}>
          {rows.map((m) => (
            <tr key={m.user_id}>
              <td title={m.email}>
                {m.name}
                <br /><small className="ad-note">{m.roles.map((r) => ROLE_NAME[r] ?? r).join('، ') || '—'}</small>
              </td>
              <td>
                <Badge tone={m.membership_status}>
                  {m.account_status !== 'active' ? 'الحساب معطّل' : m.membership_status === 'active' ? 'نشط' : 'العضوية موقوفة'}
                </Badge>
              </td>
              <td data-sort={m.questions_month ?? -1}>
                {count(m.questions_month)}
                <br /><small className="ad-note">اليوم: {count(m.questions_today)}</small>
              </td>
              <td data-sort={m.spent_micro_usd ?? -1}>{money(m.spent_micro_usd)}</td>
              <td>
                <div className="ad-cell-actions">
                  {(m.can_delegate || m.delegated) && (
                    <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
                      onClick={() => void change(() => setDelegation(departmentId, m.user_id, !m.delegated),
                        m.delegated ? `أُلغي تفويض ${m.name}.` : `فُوّض ${m.name}.`)}>
                      {m.delegated ? 'إلغاء التفويض' : 'تفويض'}
                    </button>
                  )}
                  {m.can_stop && (
                    <button type="button" className="ad-btn ad-btn--ghost ad-btn--delete" disabled={action.busy}
                      onClick={() => { action.clear(); setStopping(m) }}>إيقاف</button>
                  )}
                  {m.can_restore && (
                    <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
                      onClick={() => void change(() => setMemberStatus(departmentId, m.user_id, 'active'), `أُعيد ${m.name}.`)}>إعادة</button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Confirm open={Boolean(stopping)} title="إيقاف العضوية" confirm="إيقاف" danger busy={action.busy} error={action.error}
        onClose={() => setStopping(null)}
        onConfirm={async () => {
          const member = stopping!
          if (await change(() => setMemberStatus(departmentId, member.user_id, 'inactive'), `أُوقفت عضوية ${member.name}.`)) setStopping(null)
        }}>
        ستتوقف عضوية {stopping?.name} في القسم ويخرج من جلساته. إن لم تكن له عضوية في قسم آخر يُعطَّل حسابه.
      </Confirm>
    </Panel>
  )
}
