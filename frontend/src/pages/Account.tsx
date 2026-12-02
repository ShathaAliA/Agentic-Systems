import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { getUsage, type Me } from '../api/chat'
import { createFromGrant, listDocuments, myGrant, myHandoffs, myLedger, myRequests } from '../api/department'
import { ApiError } from '../api/client'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Panel, Result, Status, Table } from '../ui/kit'
import { DOC_STATUS, GRANT_STATE, HANDOFF_STATUS, ROLE_NAME, memberDepartment, money, usageName } from '../ui/labels'
import Shell from '../ui/Shell'

const NAV = [
  { to: '/account', label: 'رصيدي', icon: 'wallet' as const, end: true },
  { to: '/account/requests', label: 'طلباتي', icon: 'inbox' as const },
  { to: '/account/documents', label: 'مستندات قسمي', icon: 'file' as const },
]

/** Someone authorised to open a new department finds the button here. */
function Grant() {
  const grant = useLoad(() => myGrant().catch((e) => {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }))
  const create = useAction()
  if (!grant.data) return null
  return (
    <Block title="تفويض إنشاء قسم">
      <div className="ad-card">
        <p>قسم «{grant.data.name}» · <Badge>{GRANT_STATE[grant.data.state] ?? grant.data.state}</Badge></p>
        {grant.data.state === 'pending' && (
          <div className="ad-actions">
            <button type="button" className="ad-btn ad-btn--primary" disabled={create.busy}
              onClick={async () => { if (await create.run(createFromGrant, 'أُنشئ القسم وهو قيد التجهيز.')) await grant.reload() }}>
              إنشاء القسم
            </button>
          </div>
        )}
        <Result error={create.error} done={create.done} />
      </div>
    </Block>
  )
}

function Balance({ me }: { me: Me }) {
  const page = useLoad(async () => {
    const [usage, requests, ledger] = await Promise.all([getUsage(), myRequests(), myLedger()])
    return { usage, requests, ledger }
  })
  const data = page.data
  return (
    <Panel title="رصيدي">
      <p className="ad-lead">{me.email} · {me.roles.map((r) => ROLE_NAME[r.name] ?? r.name).join('، ') || 'بلا دور'}</p>
      <Status loading={page.loading} error={page.error} />
      {data && (
        <>
          {data.usage.configured ? (
            <div className="ad-grid">
              <div className="ad-card"><span>المتبقي اليوم</span><span className="ad-stat">{fmtNumber(data.usage.daily_remaining ?? 0)}</span></div>
              <div className="ad-card"><span>المتبقي هذا الشهر</span><span className="ad-stat">{fmtNumber(data.usage.monthly_remaining ?? 0)}</span></div>
            </div>
          ) : <p className="ad-note">لم تُضبط سياسة الاستخدام بعد.</p>}
          <Block title="أسئلتي المحسوبة">
            <Status empty={data.requests.length === 0 && 'لم تُرسل أسئلة بعد.'} />
            {data.requests.length > 0 && (
              <Table head={['الوقت', 'الحالة', 'النتيجة']}>
                {data.requests.map((r) => <tr key={r.id}><td>{fmtWhen(r.created_at)}</td><td>{usageName(r.state)}</td><td>{usageName(r.outcome)}</td></tr>)}
              </Table>
            )}
          </Block>
          <Block title="حركات الرصيد">
            <Status empty={data.ledger.length === 0 && 'لا توجد حركات.'} />
            {data.ledger.length > 0 && (
              <Table head={['الوقت', 'الحدث', 'الأسئلة', 'التكلفة']}>
                {data.ledger.map((e) => <tr key={e.id}><td>{fmtWhen(e.created_at)}</td><td>{usageName(e.event)}</td><td>{fmtNumber(e.question_delta)}</td><td>{money(e.cost_micro_usd)}</td></tr>)}
              </Table>
            )}
          </Block>
        </>
      )}
      <Grant />
    </Panel>
  )
}

function Requests() {
  const page = useLoad(myHandoffs)
  const items = page.data?.items ?? []
  return (
    <Panel title="طلباتي">
      <Status loading={page.loading} error={page.error} empty={page.data && items.length === 0 && 'لم تحوّل أي سؤال إلى موظف.'} />
      {items.length > 0 && (
        <Table head={['الطلب', 'الحالة', 'غير مقروء', 'أُرسل في', '']}>
          {items.map((h) => (
            <tr key={h.handoff_id}>
              <td className="ad-ellipsis">{h.summary}</td>
              <td><Badge>{HANDOFF_STATUS[h.status] ?? h.status}</Badge></td>
              <td>{h.unread > 0 ? fmtNumber(h.unread) : '—'}</td>
              <td>{fmtWhen(h.created_at)}</td>
              <td><Link className="ad-btn ad-btn--ghost" to="/app" state={{ handoffId: h.handoff_id }}>فتح</Link></td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}

function MyDocuments({ departmentId }: { departmentId: string | null }) {
  const page = useLoad(() => (departmentId ? listDocuments(departmentId) : Promise.resolve({ documents: [] })), departmentId ?? '')
  const docs = (page.data?.documents ?? []).filter((d) => d.status === 'approved')
  return (
    <Panel title="مستندات قسمي">
      <p className="ad-note">هذه المستندات المعتمدة التي تُجاب أسئلتك منها.</p>
      <Status loading={page.loading} error={page.error} empty={page.data && docs.length === 0 && (departmentId ? 'لا توجد مستندات متاحة لك.' : 'لا يوجد قسم مرتبط بحسابك.')} />
      {docs.length > 0 && (
        <Table head={['المستند', 'الحالة', 'الإصدار']}>
          {docs.map((d) => <tr key={d.id}><td className="ad-ellipsis">{d.filename}</td><td><Badge>{DOC_STATUS[d.status]}</Badge></td><td>{fmtNumber(d.version)}</td></tr>)}
        </Table>
      )}
    </Panel>
  )
}

export default function Account() {
  return (
    <Shell title="حسابي" nav={NAV} employeesOnly>
      {(me) => (
        <Routes>
          <Route index element={<Balance me={me} />} />
          <Route path="requests" element={<Requests />} />
          <Route path="documents" element={<MyDocuments departmentId={memberDepartment(me)} />} />
          <Route path="*" element={<Navigate to="/account" replace />} />
        </Routes>
      )}
    </Shell>
  )
}
