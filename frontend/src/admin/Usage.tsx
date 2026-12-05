import { useEffect, useState, type FormEvent } from 'react'
import { allUsers, ledger, saveUsagePolicy, unresolved, usagePolicy, usagePolicyHistory, type UsagePolicy } from '../api/manage'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Block, Panel, Result, Status, Table } from '../ui/kit'
import { money, shortId, usageName } from '../ui/labels'
import Tabs from '../ui/Tabs'
import Overview from './Overview'
import Select from '../ui/Select'

const NUMBERS = [
  ['monthly_questions', 'أسئلة الموظف شهريًا'],
  ['daily_questions', 'أسئلة الموظف يوميًا'],
  ['rate_count', 'أقصى عدد خلال المدة'],
  ['rate_seconds', 'المدة بالثواني'],
] as const

function PolicyForm({ current, onSaved }: { current: UsagePolicy | null; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState({
    enabled: false, timezone: 'Asia/Riyadh', monthly_questions: '100', daily_questions: '10',
    rate_count: '5', rate_seconds: '60', budget: '50',
  })
  const save = useAction()

  useEffect(() => {
    if (!current) return
    setForm({
      enabled: current.enabled, timezone: current.timezone,
      monthly_questions: String(current.monthly_questions), daily_questions: String(current.daily_questions),
      rate_count: String(current.rate_count), rate_seconds: String(current.rate_seconds),
      budget: String(current.monthly_budget_micro_usd / 1_000_000),
    })
  }, [current])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const ok = await save.run(() => saveUsagePolicy({
      enabled: form.enabled,
      timezone: form.timezone.trim(),
      monthly_questions: Number(form.monthly_questions),
      daily_questions: Number(form.daily_questions),
      rate_count: Number(form.rate_count),
      rate_seconds: Number(form.rate_seconds),
      monthly_budget_micro_usd: Math.round(Number(form.budget) * 1_000_000),
    }, current?.version ?? 0), 'حُفظت السياسة.')
    if (ok) await onSaved()
  }

  return (
    <form className="ad-card" onSubmit={submit}>
      {!current && <p className="ad-error">لم تُضبط سياسة بعد، فالأسئلة متوقفة حتى تحفظ سياسة مفعّلة.</p>}
      <label className="ad-check">
        <input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
        استقبال الأسئلة مفعّل
      </label>
      <div className="ad-grid">
        {NUMBERS.map(([key, text]) => (
          <label key={key} className="ad-field">{text}
            <input className="ad-input" type="number" min={key === 'rate_seconds' ? 1 : 0} max={key === 'rate_seconds' ? 3600 : undefined} required
              value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
          </label>
        ))}
        <label className="ad-field">ميزانية الشركة الشهرية (دولار)
          <input className="ad-input" type="number" min={0} step="0.000001" required value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
        </label>
        <label className="ad-field">المنطقة الزمنية
          <input className="ad-input" dir="ltr" required value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
        </label>
      </div>
      <Result error={save.error} done={save.done} />
      <div className="ad-actions"><button type="submit" className="ad-btn ad-btn--primary" disabled={save.busy}>حفظ السياسة</button></div>
    </form>
  )
}

export default function Usage() {
  const page = useLoad(async () => {
    const [policy, history, open, users] = await Promise.all([usagePolicy(), usagePolicyHistory(), unresolved(), allUsers()])
    return { policy, history, open, users }
  })
  const [userId, setUserId] = useState('')
  const entries = useLoad(() => ledger(userId), userId)
  const data = page.data
  const userName = (id: string) => data?.users.find((u) => u.id === id)?.name ?? shortId(id)

  return (
    <Panel title="الاستخدام">
      <Tabs label="الاستخدام" tabs={[
        { name: 'الميزانية', content: () => <Overview /> },
        {
          name: 'السياسة',
          content: () => data ? <PolicyForm current={data.policy} onSaved={page.reload} /> : <Status loading={page.loading} error={page.error} />,
        },
        {
          name: 'السجل',
          content: () => !data ? <Status loading={page.loading} error={page.error} /> : (
            <>
              <Block collapsible title="طلبات غير محسومة">
                <Status empty={data.open.length === 0 && 'لا توجد طلبات معلّقة.'} />
                {data.open.length > 0 && (
                  <Table head={['المستخدم', 'الحالة', 'المبلغ المحجوز', 'الوقت']}>
                    {data.open.map((r) => (
                      <tr key={r.id}><td>{userName(r.user_id)}</td><td>{usageName(r.state)}</td><td data-sort={r.held_micro_usd ?? 0}>{money(r.held_micro_usd)}</td><td data-sort={r.created_at}>{fmtWhen(r.created_at)}</td></tr>
                    ))}
                  </Table>
                )}
              </Block>
              <Block collapsible title="سجل الاستهلاك" actions={
                <Select aria-label="تصفية بالمستخدم" value={userId} onChange={setUserId}>
                  <option value="">كل المستخدمين</option>
                  {data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </Select>
              }>
                <Status loading={entries.loading} error={entries.error} empty={entries.data?.length === 0 && 'لا توجد حركات.'} />
                {entries.data && entries.data.length > 0 && (
                  <Table head={['المستخدم', 'الحدث', 'الأسئلة', 'التكلفة', 'الوقت']}>
                    {entries.data.map((e) => (
                      <tr key={e.id}><td>{userName(e.user_id)}</td><td>{usageName(e.event)}</td><td data-sort={e.question_delta}>{fmtNumber(e.question_delta)}</td><td data-sort={e.cost_micro_usd ?? 0}>{money(e.cost_micro_usd)}</td><td data-sort={e.created_at}>{fmtWhen(e.created_at)}</td></tr>
                    ))}
                  </Table>
                )}
              </Block>
              <Block collapsible title="تعديلات السياسة">
                <Status empty={data.history.length === 0 && 'لا توجد تعديلات.'} />
                {data.history.length > 0 && (
                  <Table head={['عدّلها', 'الوقت']}>
                    {data.history.map((h) => <tr key={h.id}><td>{userName(h.actor_user_id)}</td><td data-sort={h.created_at}>{fmtWhen(h.created_at)}</td></tr>)}
                  </Table>
                )}
              </Block>
            </>
          ),
        },
      ]} />
    </Panel>
  )
}
