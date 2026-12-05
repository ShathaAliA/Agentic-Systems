import { useState, type ReactNode } from 'react'
import { fmtNumber } from '../chat/format'
import { AreaChart, BarList, Delta, Gauge, Segments } from '../ui/charts'
import { useLoad } from '../ui/hooks'
import { Block, Panel, Status, Table } from '../ui/kit'
import { money } from '../ui/labels'
import { loadAnalytics, type Analytics } from './analysis'
import './Analytics.css'

const RANGES = [7, 14, 30]
const dayShort = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' })
const dayLong = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })

const questions = (n: number) => (n === 0 ? 'لا أسئلة' : n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : n <= 10 ? `${fmtNumber(n)} أسئلة` : `${fmtNumber(n)} سؤالًا`)

const people = (n: number) => (n === 1 ? 'موظف واحد' : n === 2 ? 'موظفين اثنين' : n <= 10 ? `${fmtNumber(n)} موظفين` : `${fmtNumber(n)} موظفًا`)

/** The one thing worth reading first, built from the numbers on the page. */
function finding(a: Analytics, days: number): string {
  if (a.total === 0) return `لا توجد أسئلة في آخر ${fmtNumber(days)} يومًا.`
  const lead = a.byDepartment[0]
  const budget = a.company.budget_micro_usd ?? 0
  const share = budget > 0 ? Math.round(((a.company.spent_micro_usd ?? 0) / budget) * 100) : null
  return [
    `${questions(a.total)} من ${people(a.activeUsers)} في آخر ${fmtNumber(days)} يومًا`,
    lead ? `، وأكثرها في قسم ${lead.name} (${fmtNumber(lead.value)})` : '',
    share !== null ? `. صُرف ${share === 0 && (a.company.spent_micro_usd ?? 0) > 0 ? 'أقل من ١' : fmtNumber(share)}٪ من ميزانية الشهر.` : '.',
  ].join('')
}

function Stat({ label, value, delta, note }: { label: string; value: string; delta?: ReactNode; note: string }) {
  return (
    <div className="an-stat ad-card">
      <span className="an-stat__label">{label}</span>
      <strong className="an-stat__value">{value}</strong>
      <span className="an-stat__foot">{delta}<span className="an-stat__note">{note}</span></span>
    </div>
  )
}

function Budget({ a }: { a: Analytics }) {
  const c = a.company
  if (!c.configured) return <p className="chart__empty">لم تُضبط ميزانية الأسئلة بعد.</p>
  const budget = c.budget_micro_usd ?? 0
  const spent = c.spent_micro_usd ?? 0
  const held = c.held_micro_usd ?? 0
  const left = Math.max(c.remaining_micro_usd ?? 0, 0)
  const over = c.over_budget_micro_usd ?? 0
  const share = budget > 0 ? (spent + held) / budget : 0
  const pct = Math.round(share * 1000) / 10
  return (
    <div className="an-budget">
      <Gauge share={share} value={`${fmtNumber(pct)}٪`} label="من ميزانية الشهر" />
      <dl className="an-kv">
        <div><dt>المصروف</dt><dd>{money(spent)}</dd></div>
        <div><dt>محجوز لأسئلة جارية</dt><dd>{money(held)}</dd></div>
        <div><dt>المتبقي</dt><dd>{money(left)}</dd></div>
        <div><dt>الميزانية</dt><dd>{money(budget)}</dd></div>
      </dl>
      {over > 0 && <p className="an-budget__over">تجاوز الميزانية بـ {money(over)}</p>}
    </div>
  )
}

/** What the platform is doing: how much it is asked, by whom and where, what it costs, and what falls to people. */
export default function AnalyticsPage() {
  const [days, setDays] = useState(14)
  const page = useLoad(() => loadAnalytics(days), String(days))
  const a = page.data

  const range = (
    <div className="an-range" role="group" aria-label="الفترة">
      {RANGES.map((n) => (
        <button key={n} type="button" className="an-range__btn" aria-pressed={n === days} onClick={() => setDays(n)}>{fmtNumber(n)} يومًا</button>
      ))}
    </div>
  )

  return (
    <Panel title="التحليلات" actions={range}>
      {a && <p className="ad-lead an-finding">{finding(a, days)}</p>}
      <Status loading={page.loading && !a} error={page.error} />
      {a && (
        <div className="an">
          <div className="an-stats">
            <Stat label="الأسئلة" value={fmtNumber(a.total)} delta={<Delta now={a.total} before={a.previous} better="up" />} note={`عن الـ${fmtNumber(days)} يومًا السابقة`} />
            <Stat label="موظفون سألوا" value={fmtNumber(a.activeUsers)} note={`من ${people(a.totalUsers)} فعّالين`} />
            <Stat label="التكلفة" value={money(a.cost)} delta={<Delta now={a.cost} before={a.previousCost} better="down" />} note={`عن الـ${fmtNumber(days)} يومًا السابقة`} />
            <Stat label="طلبات التحويل" value={fmtNumber(a.handoffsInPeriod)} delta={<Delta now={a.handoffsInPeriod} before={a.handoffsPrevious} better="down" />} note={`مفتوح الآن: ${fmtNumber(a.handoffStatus.new + a.handoffStatus.claimed)}`} />
          </div>

          <div className="an-row an-row--wide">
            <Block collapsible title="الأسئلة يوميًا">
              <AreaChart
                label="عدد الأسئلة في كل يوم"
                points={a.days.map((key, i) => {
                  const d = new Date(`${key}T00:00:00`)
                  return { key, label: dayShort.format(d), value: a.asked[i], tip: `${dayLong.format(d)}: ${questions(a.asked[i])}` }
                })}
              />
            </Block>
            <Block collapsible title="ميزانية الشهر"><Budget a={a} /></Block>
          </div>

          <div className="an-row">
            <Block collapsible title="الأقسام الأكثر أسئلة">
              <BarList rows={a.byDepartment.slice(0, 6).map((r) => ({ id: r.id, label: r.name, value: r.value }))} empty="لا أسئلة في هذه الفترة." />
            </Block>
            <Block collapsible title="طلبات التحويل">
              <Segments
                empty="لا طلبات تحويل."
                parts={[
                  { key: 'new', label: 'جديد', value: a.handoffStatus.new, tone: 'strong' },
                  { key: 'claimed', label: 'مستلَم', value: a.handoffStatus.claimed, tone: 'mid' },
                  { key: 'closed', label: 'مغلق', value: a.handoffStatus.closed, tone: 'soft' },
                ]}
              />
            </Block>
          </div>

          <Block collapsible title="أكثر الموظفين أسئلة">
            <Status empty={a.topUsers.length === 0 && 'لا أسئلة في هذه الفترة.'} />
            {a.topUsers.length > 0 && (
              <Table head={['الموظف', 'القسم', 'الأسئلة', 'التكلفة']}>
                {a.topUsers.map((u) => (
                  <tr key={u.id}><td>{u.name}</td><td>{u.department}</td><td data-sort={u.value}>{fmtNumber(u.value)}</td><td data-sort={u.cost ?? 0}>{money(u.cost)}</td></tr>
                ))}
              </Table>
            )}
          </Block>
          {a.truncated && <p className="ad-note">عُرضت أحدث السجلات فقط؛ قد تكون الفترات الأقدم ناقصة.</p>}
        </div>
      )}
    </Panel>
  )
}
