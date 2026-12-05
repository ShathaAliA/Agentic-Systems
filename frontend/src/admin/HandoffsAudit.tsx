import { useEffect, useState, type FormEvent } from 'react'
import {
  accessLog, allDepartments, allUsers, auditHandoff, auditHandoffs, auditMessages, handoffPolicy, saveHandoffPolicy,
} from '../api/manage'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Panel, Result, Status, Table } from '../ui/kit'
import { EVENT_NAME, HANDOFF_STATUS, shortId } from '../ui/labels'
import Tabs from '../ui/Tabs'
import Select from '../ui/Select'

function Cap() {
  const policy = useLoad(handoffPolicy)
  const save = useAction()
  const [cap, setCap] = useState('')
  useEffect(() => { if (policy.data) setCap(String(policy.data.open_cap)) }, [policy.data])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (policy.data && await save.run(() => saveHandoffPolicy(Number(cap), policy.data!.version), 'حُفظ الحدّ.')) await policy.reload()
  }

  return (
    <Block collapsible title="حدّ الطلبات المفتوحة لكل موظف">
      <Status loading={policy.loading && !policy.data} error={policy.error} />
      {policy.data && (
        <form className="ad-row" onSubmit={submit}>
          <label className="ad-field">العدد (من ١ إلى ٥٠)
            <input className="ad-input" type="number" min={1} max={50} required value={cap} onChange={(e) => setCap(e.target.value)} />
          </label>
          <button type="submit" className="ad-btn ad-btn--primary" disabled={save.busy}>حفظ</button>
        </form>
      )}
      <Result error={save.error} done={save.done} />
    </Block>
  )
}

function Detail({ id, name, onClose }: { id: string; name: (id: string | null) => string; onClose: () => void }) {
  const page = useLoad(async () => {
    const [handoff, messages] = await Promise.all([auditHandoff(id), auditMessages(id)])
    return { handoff, messages: messages.items }
  }, id)
  return (
    <Block title="تفاصيل الطلب" actions={<button type="button" className="ad-btn ad-btn--ghost" onClick={onClose}>إغلاق</button>}>
      <Status loading={page.loading} error={page.error} />
      {page.data && (
        <>
          <p className="ad-lead">{page.data.handoff.summary}</p>
          <Table head={['الحدث', 'بواسطة', 'المستلم', 'الوقت']}>
            {page.data.handoff.events?.map((e) => (
              <tr key={e.seq}><td>{EVENT_NAME[e.kind] ?? e.kind}</td><td>{name(e.actor_id)}</td><td>{name(e.assignee_id)}</td><td data-sort={e.created_at}>{fmtWhen(e.created_at)}</td></tr>
            ))}
          </Table>
          <ul className="ad-msgs">
            {page.data.messages.map((m) => (
              <li key={m.sequence} className={m.author_role === 'requester' ? 'mine' : ''}><small>{name(m.author_id)}</small>{m.body}</li>
            ))}
          </ul>
          <Status empty={page.data.messages.length === 0 && 'لا توجد رسائل.'} />
        </>
      )}
    </Block>
  )
}

export default function HandoffsAudit() {
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState('')
  const [showLog, setShowLog] = useState(0)
  const people = useLoad(async () => {
    const [users, departments] = await Promise.all([allUsers(), allDepartments()])
    return { users, departments }
  })
  const list = useLoad(() => auditHandoffs(status), status)
  const log = useLoad(() => (showLog ? accessLog() : Promise.resolve({ items: [] })), String(showLog))
  const name = (id: string | null) => (id ? people.data?.users.find((u) => u.id === id)?.name ?? shortId(id) : '—')
  const dept = (id: string | null) => (id ? people.data?.departments.find((d) => d.id === id)?.name ?? shortId(id) : '—')

  return (
    <Panel title="طلبات التحويل">
      <Tabs label="طلبات التحويل" tabs={[
        {
          name: 'الطلبات',
          content: () => (
            <>
              <div className="ad-filters">
                <Select aria-label="تصفية بالحالة" value={status} onChange={setStatus}>
                  <option value="">كل الحالات</option>
                  {Object.entries(HANDOFF_STATUS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                </Select>
              </div>
            <p className="ad-note">هذه الشاشة للتدقيق فقط، وكل عرض أو قراءة يُسجَّل باسمك.</p>
            <Status loading={list.loading} error={list.error} empty={list.data?.items.length === 0 && 'لا توجد طلبات.'} />
            {list.data && list.data.items.length > 0 && (
              <Table head={['الطلب', 'القسم', 'الموظف', 'المستلم', 'الحالة', 'الرسائل', '']}>
                {list.data.items.map((h) => (
                  <tr key={h.handoff_id}>
                    <td className="ad-ellipsis">{h.summary}</td>
                    <td>{dept(h.department_id)}</td>
                    <td>{name(h.requester_id)}</td>
                    <td>{name(h.assignee_id)}</td>
                    <td><Badge>{HANDOFF_STATUS[h.status] ?? h.status}</Badge></td>
                    <td data-sort={h.message_count}>{fmtNumber(h.message_count)}</td>
                    <td><button type="button" className="ad-btn ad-btn--ghost" onClick={() => setOpen(h.handoff_id)}>عرض</button></td>
                  </tr>
                ))}
              </Table>
            )}
            {open && <Detail id={open} name={name} onClose={() => setOpen('')} />}
            </>
          ),
        },
        { name: 'الإعدادات', content: () => <Cap /> },
        {
          name: 'سجل الاطلاع',
          content: () => (
      <Block collapsible title="سجل الاطلاع" actions={<button type="button" className="ad-btn ad-btn--ghost" onClick={() => setShowLog((n) => n + 1)}>{showLog ? 'تحديث' : 'عرض السجل'}</button>}>
        {showLog > 0 && (
          <>
            <Status loading={log.loading} error={log.error} empty={log.data?.items.length === 0 && 'السجل فارغ.'} />
            {log.data && log.data.items.length > 0 && (
              <Table head={['من', 'الإجراء', 'القسم', 'الوقت']}>
                {log.data.items.map((e, i) => (
                  <tr key={i}><td>{name(e.actor_id)}</td><td>{EVENT_NAME[e.action] ?? e.action}</td><td>{dept(e.department_id)}</td><td data-sort={e.created_at}>{fmtWhen(e.created_at)}</td></tr>
                ))}
              </Table>
            )}
          </>
        )}
      </Block>
          ),
        },
      ]} />
    </Panel>
  )
}
