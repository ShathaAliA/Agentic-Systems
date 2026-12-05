import { getCompanyUsage, type CompanyUsage } from '../api/admin'
import { auditHandoffs, ledgerPage, usagePolicy, type AuditedHandoff, type LedgerEntry, type UsagePolicy } from '../api/manage'
import { loadDirectory } from './directory'

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** The `count` days ending on `end`, oldest first, as YYYY-MM-DD. */
export function lastDays(count: number, end = new Date()): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(end)
    d.setDate(d.getDate() - (count - 1 - i))
    return dayKey(d)
  })
}

const LEDGER_PAGE = 100
const LEDGER_CAP = 1000

/** The server pages the ledger; read it up to a cap, and say when the cap cut it short. */
async function readLedger(): Promise<{ entries: LedgerEntry[]; truncated: boolean }> {
  const entries: LedgerEntry[] = []
  for (let offset = 0; ; offset += LEDGER_PAGE) {
    const page = await ledgerPage(offset)
    entries.push(...page)
    if (page.length < LEDGER_PAGE) return { entries, truncated: false }
    if (entries.length >= LEDGER_CAP) return { entries, truncated: true }
  }
}

export interface Ranked { id: string; name: string; value: number }
export interface Analytics {
  days: string[]
  asked: number[]
  total: number
  previous: number
  cost: number
  previousCost: number
  activeUsers: number
  totalUsers: number
  byDepartment: Ranked[]
  topUsers: (Ranked & { department: string; cost: number })[]
  handoffsInPeriod: number
  handoffsPrevious: number
  handoffStatus: { new: number; claimed: number; closed: number }
  handoffByDepartment: Ranked[]
  company: CompanyUsage
  policy: UsagePolicy | null
  truncated: boolean
}

/** Everything the analysis page shows, computed from what the admin API already exposes. */
export async function loadAnalytics(period: number): Promise<Analytics> {
  const [company, policy, ledger, handoffs, directory] = await Promise.all([
    getCompanyUsage(),
    usagePolicy().catch(() => null),
    readLedger(),
    auditHandoffs('').then((r) => r.items).catch(() => [] as AuditedHandoff[]),
    loadDirectory(),
  ])
  const days = lastDays(period)
  const before = new Date(`${days[0]}T00:00:00`)
  before.setDate(before.getDate() - 1)
  const previousDays = lastDays(period, before)
  const inPeriod = new Set(days)
  const inPrevious = new Set(previousDays)

  const departmentOf = new Map<string, string>()
  const userName = new Map<string, string>()
  for (const p of directory.people) {
    userName.set(p.user.id, p.user.name)
    const first = p.memberships[0]
    if (first) departmentOf.set(p.user.id, first.department_id)
  }
  const departmentName = (id: string | undefined) => directory.departments.find((d) => d.id === id)?.name ?? 'بلا قسم'

  const perDay = new Map<string, number>(days.map((d) => [d, 0]))
  const perUser = new Map<string, { value: number; cost: number }>()
  const perDepartment = new Map<string, number>()
  let previous = 0
  let cost = 0
  let previousCost = 0
  for (const e of ledger.entries) {
    // the ledger records credit spent as a negative change (a reserved question is -1, a refund +1)
    const used = -e.question_delta
    if (inPrevious.has(e.question_day)) { previous += used; previousCost += e.cost_micro_usd }
    if (!inPeriod.has(e.question_day)) continue
    perDay.set(e.question_day, (perDay.get(e.question_day) ?? 0) + used)
    cost += e.cost_micro_usd
    const u = perUser.get(e.user_id) ?? { value: 0, cost: 0 }
    u.value += used
    u.cost += e.cost_micro_usd
    perUser.set(e.user_id, u)
    const dept = departmentOf.get(e.user_id) ?? ''
    perDepartment.set(dept, (perDepartment.get(dept) ?? 0) + used)
  }
  const asked = days.map((d) => Math.max(perDay.get(d) ?? 0, 0))
  const ranked = (m: Map<string, number>): Ranked[] =>
    [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ id, name: departmentName(id), value }))

  const users = [...perUser.entries()].filter(([, v]) => v.value > 0).sort((a, b) => b[1].value - a[1].value)
  const handoffDay = (h: AuditedHandoff) => dayKey(new Date(h.created_at))
  const byHandoffDept = new Map<string, number>()
  const status = { new: 0, claimed: 0, closed: 0 }
  for (const h of handoffs) {
    if (h.status in status) status[h.status as keyof typeof status] += 1
    byHandoffDept.set(h.department_id, (byHandoffDept.get(h.department_id) ?? 0) + 1)
  }
  return {
    days,
    asked,
    total: asked.reduce((a, b) => a + b, 0),
    previous: Math.max(previous, 0),
    cost,
    previousCost,
    activeUsers: users.length,
    totalUsers: directory.people.filter((p) => p.user.status === 'active').length,
    byDepartment: ranked(perDepartment),
    topUsers: users.slice(0, 6).map(([id, v]) => ({
      id, name: userName.get(id) ?? '—', department: departmentName(departmentOf.get(id)), value: v.value, cost: v.cost,
    })),
    handoffsInPeriod: handoffs.filter((h) => inPeriod.has(handoffDay(h))).length,
    handoffsPrevious: handoffs.filter((h) => inPrevious.has(handoffDay(h))).length,
    handoffStatus: status,
    handoffByDepartment: ranked(byHandoffDept),
    company,
    policy,
    truncated: ledger.truncated,
  }
}
