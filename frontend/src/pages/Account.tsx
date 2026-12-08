import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { getUsage, type Me } from '../api/chat'
import { createFromGrant, myGrant, myHandoffs, myLedger, myRequests } from '../api/department'
import { ApiError } from '../api/client'
import type { LedgerEntry, UsageRequestRow } from '../api/manage'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import Meter from '../ui/Meter'
import { Badge, Block, Panel, Result, Status, Table } from '../ui/kit'
import { GRANT_STATE, HANDOFF_STATUS, ROLE_NAME, money, usageName } from '../ui/labels'
import Shell from '../ui/Shell'

const NAV = [
  { to: '/account', label: 'رصيدي', icon: 'wallet' as const, end: true },
  { to: '/account/requests', label: 'رد القسم', icon: 'requests' as const },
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

/** One log: every balance movement beside the question it belongs to, then any question with no movement yet. */
function AuditLog({ requests, ledger }: { requests: UsageRequestRow[]; ledger: LedgerEntry[] }) {
  const byId = new Map(requests.map((r) => [r.id, r]))
  const moved = new Set(ledger.map((e) => e.request_id))
  const rows = [
    ...ledger.map((e) => ({ key: e.id, at: e.created_at, entry: e, request: byId.get(e.request_id) })),
    ...requests.filter((r) => !moved.has(r.id)).map((r) => ({ key: r.id, at: r.created_at, entry: undefined, request: r })),
  ].sort((a, b) => b.at.localeCompare(a.at))
  if (rows.length === 0) return <Status empty="لا توجد حركات." />
  return (
    <Table head={['الوقت', 'الحدث', 'حالة السؤال', 'النتيجة', 'الأسئلة', 'التكلفة']}>
      {rows.map(({ key, at, entry, request }) => (
        <tr key={key}>
          <td data-sort={at}>{fmtWhen(at)}</td>
          <td>{usageName(entry?.event ?? null)}</td>
          <td>{usageName(request?.state ?? null)}</td>
          <td>{usageName(request?.outcome ?? null)}</td>
          <td data-sort={entry?.question_delta ?? 0}>{entry ? fmtNumber(entry.question_delta) : '—'}</td>
          <td data-sort={entry?.cost_micro_usd ?? 0}>{entry ? money(entry.cost_micro_usd) : '—'}</td>
        </tr>
      ))}
    </Table>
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
      <div className="ad-card">
        <p>الدردشة العامة: سؤال واحد يُطرح على كل الأقسام المتاحة لك.</p>
        <div className="ad-actions">
          <Link className="ad-btn ad-btn--primary" to="/app" state={{ general: true }}>فتح الدردشة العامة</Link>
        </div>
      </div>
      <Status loading={page.loading} error={page.error} />
      {data && (
        <>
          {data.usage.configured ? (
            <div className="ad-grid">
              <div className="ad-card"><Meter label="أسئلة اليوم" used={data.usage.daily_used_or_held} left={data.usage.daily_remaining} /></div>
              <div className="ad-card"><Meter label="أسئلة هذا الشهر" used={data.usage.monthly_used_or_held} left={data.usage.monthly_remaining} /></div>
            </div>
          ) : <p className="ad-note">لم تُضبط سياسة الاستخدام بعد.</p>}
          <Block title="سجل تدقيق الرصيد والأسئلة" collapsible defaultOpen={false}>
            <AuditLog requests={data.requests} ledger={data.ledger} />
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
    <Panel title="رد القسم">
      <Status loading={page.loading} error={page.error} empty={page.data && items.length === 0 && 'لم تحوّل أي سؤال إلى موظف.'} />
      {items.length > 0 && (
        <Table head={['الطلب', 'الحالة', 'غير مقروء', 'أُرسل في', '']}>
          {items.map((h) => (
            <tr key={h.handoff_id}>
              <td className="ad-ellipsis">{h.summary}</td>
              <td><Badge>{HANDOFF_STATUS[h.status] ?? h.status}</Badge></td>
              <td>{h.unread > 0 ? fmtNumber(h.unread) : '—'}</td>
              <td data-sort={h.created_at}>{fmtWhen(h.created_at)}</td>
              <td><Link className="ad-btn ad-btn--ghost" to="/app" state={{ handoffId: h.handoff_id }}>فتح</Link></td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}

export default function Account() {
  return (
    <Shell tone="app--soft" title="حسابي" nav={NAV} employeesOnly noList>
      {(me) => (
        <Routes>
          <Route index element={<Balance me={me} />} />
          <Route path="requests" element={<Requests />} />
          <Route path="*" element={<Navigate to="/account" replace />} />
        </Routes>
      )}
    </Shell>
  )
}
