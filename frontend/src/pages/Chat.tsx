import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  ask, createConversation, findTurnSequence, labelConversation, firstQuestion, getMe, getMyDepartments, getUsage, listConversations, listTurns,
  type Answer, type Conversation, type Me, type Usage,
} from '../api/chat'
import { createHandoff } from '../api/handoffs'
import { current } from '../auth/session'
import { isAdmin } from '../ui/labels'
import Rail from '../ui/Rail'

// the same moving silk as the sign-in page, behind the chat window
const GradientBackground = lazy(() => import('../components/GradientBackground'))
import Composer from '../chat/Composer'
import { askErrorMessage, fmtNumber } from '../chat/format'
import { useFavourites } from '../chat/local'
import HandoffThread from '../chat/HandoffThread'
import Inbox from '../chat/Inbox'
import Sidebar from '../chat/Sidebar'
import Thread, { type Turn } from '../chat/Thread'
import './Chat.css'

const uid = () => crypto.randomUUID()

export default function Chat() {
  const navigate = useNavigate()
  const signedIn = Boolean(current())

  const [me, setMe] = useState<Me | null>(null)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [deptNames, setDeptNames] = useState<Record<string, string>>({})
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [turns, setTurns] = useState<Turn[]>([])
  const [loadingThread, setLoadingThread] = useState(false)
  const [bootError, setBootError] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  // on a wide screen the list of conversations can be folded away, as in a focused reading view
  const [panelOpen, setPanelOpen] = useState(true)
  const location = useLocation()
  const [handoffId, setHandoffId] = useState<string | null>((location.state as { handoffId?: string } | null)?.handoffId ?? null)
  const [inboxTick, setInboxTick] = useState(0)
  const conversationFor = useRef(new Map<string, string>()) // turn key -> conversation id
  // each conversation is named by its first question; read once per conversation, a few at a time
  const [titles, setTitles] = useState<Record<string, string | null>>({})
  const asked = useRef(new Set<string>())
  const favourites = useFavourites(me?.id ?? null)

  // The first department the person holds a role in. Names are only exposed to managers, so others see a generic label.
  // Every department the person holds a role in may be asked; the first is chosen until they pick another.
  // Named by the server; a department it cannot name gets a generic label.
  const [chosenDept, setChosenDept] = useState<string | null>(null)
  const departments = useMemo(() => {
    const ids = [...new Set(me?.roles.filter((r) => r.scope === 'department' && r.department_id).map((r) => r.department_id as string) ?? [])]
    return ids.map((id, i) => ({ id, name: deptNames[id] ?? (ids.length > 1 ? `قسمك ${i + 1}` : 'قسمك') }))
  }, [me, deptNames])
  const departmentId = departments.some((d) => d.id === chosenDept) ? chosenDept : departments[0]?.id ?? null
  const departmentName = departments.find((d) => d.id === departmentId)?.name ?? 'قسمك'

  const refreshUsage = useCallback(() => getUsage().then(setUsage).catch(() => undefined), [])

  useEffect(() => {
    if (!signedIn) return
    let alive = true
    Promise.all([getMe(), getUsage().catch(() => null), listConversations(), getMyDepartments()])
      .then(([profile, u, list, dept]) => {
        if (!alive) return
        setMe(profile)
        setUsage(u)
        setConversations(list.items)
        setDeptNames(Object.fromEntries(dept.map((d) => [d.id, d.name])))
      })
      .catch(() => alive && setBootError(true))
    return () => { alive = false }
  }, [signedIn])

  useEffect(() => {
    const todo = conversations.map((c) => c.conversation_id).filter((id) => !asked.current.has(id))
    if (todo.length === 0) return
    todo.forEach((id) => asked.current.add(id))
    let alive = true
    void (async () => {
      for (let i = 0; i < todo.length; i += 6) {
        const batch = todo.slice(i, i + 6)
        const found = await Promise.all(batch.map((id) => firstQuestion(id).catch(() => null)))
        if (!alive) return
        setTitles((t) => {
          const next = { ...t }
          // a title set by a question just sent wins over a read that started before it
          batch.forEach((id, k) => { if (!next[id]) next[id] = found[k] })
          return next
        })
      }
    })()
    return () => { alive = false }
  }, [conversations])

  if (!signedIn) return <Navigate to="/login" replace />

  async function openConversation(id: string) {
    setMenuOpen(false)
    setHandoffId(null)
    setActiveId(id)
    // an old conversation belongs to its department: the picker follows it
    const dept = conversations.find((c) => c.conversation_id === id)?.department_ids[0]
    if (dept) setChosenDept(dept)
    setTurns([])
    setLoadingThread(true)
    try {
      const { items } = await listTurns(id)
      setTurns(
        items.map<Turn>((t) =>
          t.content_status === 'available' && t.response
            ? { key: t.turn_id, question: t.question ?? '', state: 'done', response: t.response }
            : {
                key: t.turn_id,
                question: t.question ?? 'رسالة',
                state: 'unavailable',
                note: t.content_status === 'access_revoked'
                  ? 'لم تعد تملك صلاحية عرض هذه الرسالة.'
                  : 'تعذّر التحقق من هذه الرسالة الآن.',
              },
        ),
      )
    } catch {
      setTurns([])
    } finally {
      setLoadingThread(false)
    }
  }

  async function renameConversation(id: string, title: string) {
    const updated = await labelConversation(id, { title: title.trim() || null })
    setConversations((list) => list.map((c) => (c.conversation_id === id ? { ...c, title: updated.title } : c)))
  }

  async function hideConversation(id: string) {
    await labelConversation(id, { hidden: true })
    setConversations((list) => list.filter((c) => c.conversation_id !== id))
    if (favourites.ids.includes(id)) favourites.toggle(id)
    if (id === activeId) newConversation()
  }

  function newConversation() {
    setHandoffId(null)
    setActiveId(null)
    setTurns([])
    setMenuOpen(false)
  }

  function chooseDepartment(id: string) {
    if (id === departmentId) return
    setChosenDept(id)
    newConversation() // a conversation stays with one department
  }

  async function run(turnKey: string, question: string, knownConversation: string | null) {
    if (!departmentId) return
    try {
      let conversationId = knownConversation
      if (!conversationId) {
        const created = await createConversation(departmentId, uid())
        conversationId = created.conversation_id
        conversationFor.current.set(turnKey, conversationId)
        setActiveId(conversationId)
        const id = conversationId
        setTitles((t) => ({ ...t, [id]: question }))
        setConversations((c) => (c.some((x) => x.conversation_id === created.conversation_id) ? c : [...c, created]))
      }
      const response = await ask({ question, departmentId, conversationId, requestKey: turnKey })
      setTurns((t) => t.map((x) => (x.key === turnKey ? { ...x, state: 'done', response, error: undefined } : x)))
      refreshUsage()
    } catch (error) {
      setTurns((t) => t.map((x) => (x.key === turnKey ? { ...x, state: 'error', error: askErrorMessage(error) } : x)))
    }
  }

  function send(question: string) {
    const key = uid() // doubles as the idempotency key, so a retry never charges twice
    setTurns((t) => [...t, { key, question, state: 'pending' }])
    void run(key, question, activeId)
  }

  function retry(key: string) {
    const turn = turns.find((t) => t.key === key)
    if (!turn) return
    setTurns((t) => t.map((x) => (x.key === key ? { ...x, state: 'pending', error: undefined } : x)))
    void run(key, turn.question, conversationFor.current.get(key) ?? activeId)
  }

  async function handOff(answer: Answer, summary: string) {
    if (!departmentId) throw new Error('no department')
    // The stored sequence of this turn is only known to the server, so read it back from the conversation.
    const sequence = await findTurnSequence(answer.conversation_id, answer.question_request_id)
    // Never guess another turn: handing over the wrong question is worse than reporting a failure.
    if (sequence === null) throw new Error('turn not found')
    const created = await createHandoff({
      requestKey: `handoff-${answer.question_request_id}`,
      conversationId: answer.conversation_id,
      turnSequence: sequence,
      departmentId,
      summary,
    })
    setInboxTick((n) => n + 1)
    setHandoffId(created.handoff_id)
  }

  const pending = turns.some((t) => t.state === 'pending')
  const daily = usage?.configured ? usage.daily_remaining : null
  const monthly = usage?.configured ? usage.monthly_remaining : null
  const blockedReason = !departmentId && me
    ? 'لا يوجد قسم مرتبط بحسابك. تواصل مع مسؤول النظام.'
    : daily === 0
      ? 'انتهى رصيد أسئلتك لهذا اليوم.'
      : monthly === 0
        ? 'انتهى رصيد أسئلتك لهذا الشهر.'
        : usage?.company_budget_blocked
          ? 'بلغت الشركة حدّ ميزانية الأسئلة لهذا الشهر.'
          : undefined

  if (bootError) {
    return (
      <main className="boot">
        <p role="alert">تعذّر تحميل بياناتك. تحقق من الاتصال ثم أعد تحميل الصفحة.</p>
        <button type="button" className="link-btn" onClick={() => window.location.reload()}>إعادة التحميل</button>
      </main>
    )
  }

  if (me && isAdmin(me)) return <Navigate to="/admin" replace />
  if (!me) return <main className="boot"><p role="status">جارٍ التحميل…</p></main>

  const dailyLeft = usage?.configured ? usage.daily_remaining : null
  const dailyAll = dailyLeft !== null && dailyLeft !== undefined && usage?.daily_used_or_held !== null && usage?.daily_used_or_held !== undefined
    ? dailyLeft + usage.daily_used_or_held
    : null
  const composerNote = (
    <>
      {dailyLeft !== null && dailyLeft !== undefined && dailyAll !== null && (
        <>الرصيد <strong>{fmtNumber(dailyLeft)}</strong> من {fmtNumber(dailyAll)} سؤالًا اليوم · </>
      )}
      الإجابات من مستندات قسمك المعتمدة فقط
    </>
  )

  return (
    <div className="app app--world app--world-dark world-bg">
      <Suspense fallback={null}><GradientBackground tone="dark" /></Suspense>
      <div className={`app__window app__window--chat${panelOpen ? '' : ' app__window--nopanel'}`}>
      <Rail me={me} onNew={newConversation} />
      {menuOpen && <button type="button" className="scrim" aria-label="إغلاق القائمة" onClick={() => setMenuOpen(false)} />}

      <div className="chat__main app__panel">
        <header className="bar">
          <div className="bar__start">
          <button type="button" className="bar__menu" onClick={() => setMenuOpen(true)} aria-label="فتح قائمة المحادثات">☰</button>
          <Inbox
            refreshKey={inboxTick}
            departmentName={(id) => departments.find((d) => d.id === id)?.name ?? 'القسم'}
            onOpen={(id, role) => {
              setMenuOpen(false)
              if (role === 'staff') navigate(`/department/requests/${id}`)
              else setHandoffId(id)
            }}
          />
          </div>
          <p className="bar__brand">
            <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="3" r="2" /><circle cx="10" cy="17" r="2" /><circle cx="3" cy="10" r="2" /><circle cx="17" cy="10" r="2" /><circle className="bar__core" cx="10" cy="10" r="2.4" /></svg>
            منصة المعرفة
          </p>
          <div className="bar__end">
          <button
            type="button"
            className="bar__panel"
            aria-label={panelOpen ? 'إخفاء قائمة المحادثات' : 'إظهار قائمة المحادثات'}
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={panelOpen ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} /></svg>
          </button>
          </div>
        </header>

        {handoffId ? (
          <HandoffThread
            handoffId={handoffId}
            departmentName={departmentName}
            onRead={() => setInboxTick((n) => n + 1)}
            onBack={() => setHandoffId(null)}
          />
        ) : (
          <>
            <Thread turns={turns} loading={loadingThread} departmentName={departmentName} onRetry={retry} onHandoff={handOff} onLike={favourites.add} />
            <Composer disabled={pending || !me || !departmentId} blockedReason={blockedReason} onSend={send} note={composerNote} />
          </>
        )}
      </div>
      <Sidebar
        conversations={conversations}
        titles={titles}
        favourites={favourites.ids}
        departments={departments}
        departmentId={departmentId}
        onDepartment={chooseDepartment}
        onToggleFavourite={favourites.toggle}
        onRename={renameConversation}
        onHide={hideConversation}
        activeId={activeId}
        open={menuOpen}
        usage={usage}
        onSelect={openConversation}
        onClose={() => setMenuOpen(false)}
      />
      </div>
    </div>
  )
}
