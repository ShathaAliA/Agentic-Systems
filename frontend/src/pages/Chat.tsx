import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  ask, askMany, createConversation, findTurnSequence, labelConversation, firstQuestion, getAskableDepartments, getMe, getMyDepartments, getUsage, listConversations, listTurns, routeQuestion,
  type Answer, type Routed, type Conversation, type Me, type Usage,
} from '../api/chat'
import { createHandoff } from '../api/handoffs'
import { current } from '../auth/session'
import { isAdmin } from '../ui/labels'
import Rail from '../ui/Rail'

// the same moving silk as the sign-in page, behind the chat window
const GradientBackground = lazy(() => import('../components/GradientBackground'))
import Modal from '../admin/Modal'
import { DEPT_KEY, DRAFT_KEY } from '../landing/departments'
import Composer from '../chat/Composer'
import { askErrorMessage } from '../chat/format'
import { useArchived, useFavourites } from '../chat/local'
import HandoffThread from '../chat/HandoffThread'
import Inbox from '../chat/Inbox'
import Sidebar from '../chat/Sidebar'
import Thread, { type Turn } from '../chat/Thread'
import './Chat.css'

const uid = () => crypto.randomUUID()

/** Read a value the landing page left for the chat, once. */
function takeCarried(key: string) {
  try {
    const value = sessionStorage.getItem(key) ?? ''
    sessionStorage.removeItem(key)
    return value.trim()
  } catch { return '' }
}

/** Department names from the public landing page are matched loosely: spacing, tatweel and letter variants. */
const sameName = (name: string) => name.normalize('NFKC').replace(/ـ/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
  .replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim()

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
  const archived = useArchived(me?.id ?? null)

  // The first department the person holds a role in. Names are only exposed to managers, so others see a generic label.
  // Every department the person holds a role in may be asked; the first is chosen until they pick another.
  // Named by the server; a department it cannot name gets a generic label.
  const [chosenDept, setChosenDept] = useState<string | null>(null)
  // Any company department may be asked: one's own first, then the rest. Answers from the rest come only from
  // documents published to an audience that includes this person; with none, the question can go to that
  // department's staff. If the server cannot list them, fall back to one's own departments.
  const [askable, setAskable] = useState<{ id: string; name: string; home: boolean }[]>([])
  const departments = useMemo(() => {
    if (askable.length > 0) return [...askable.filter((d) => d.home), ...askable.filter((d) => !d.home)]
    const ids = [...new Set(me?.roles.filter((r) => r.scope === 'department' && r.department_id).map((r) => r.department_id as string) ?? [])]
    return ids.map((id, i) => ({ id, name: deptNames[id] ?? (ids.length > 1 ? `قسمك ${i + 1}` : 'قسمك'), home: true }))
  }, [me, deptNames, askable])
  // Carried once from the landing page. A department chosen there opens its assistant directly, with any sample
  // question waiting in the field. A question typed there with no department goes to the assistant first, which
  // picks the department; a dialog then offers to go ahead (ask it now) or decline (keep it in the field).
  // Taken only once signed in: before that this page redirects to sign-in, which must not lose them.
  const [landingQuestion] = useState(() => (signedIn ? takeCarried(DRAFT_KEY) : ''))
  const [landingDept] = useState(() => (signedIn ? takeCarried(DEPT_KEY) : ''))
  const [missingDept, setMissingDept] = useState<string | null>(null)
  const [routed, setRouted] = useState<Routed | null>(null)
  const [draft, setDraft] = useState({ text: '', key: 0 }) // remounting the composer puts a question back in it
  const departmentId = departments.some((d) => d.id === chosenDept) ? chosenDept : departments[0]?.id ?? null
  const departmentName = departments.find((d) => d.id === departmentId)?.name ?? 'قسمك'
  const nameOf = (id: string) => departments.find((d) => d.id === id)?.name ?? 'القسم'
  // A question to several departments at once: the person ticks them; null while asking a single one.
  const [combined, setCombined] = useState<string[] | null>(null)
  const [picking, setPicking] = useState<string[] | null>(null) // the ticks while the dialog is open
  const [handoffDept, setHandoffDept] = useState<string | null>(null) // the one just handed to, for its heading

  const refreshUsage = useCallback(() => getUsage().then(setUsage).catch(() => undefined), [])

  useEffect(() => {
    if (!signedIn) return
    let alive = true
    Promise.all([getMe(), getUsage().catch(() => null), listConversations(), getMyDepartments(), getAskableDepartments(),
      landingQuestion && !landingDept ? routeQuestion(landingQuestion) : null])
      .then(([profile, u, list, dept, open, route]) => {
        if (!alive) return
        setMe(profile)
        setUsage(u)
        setConversations(list.items)
        setDeptNames(Object.fromEntries([...open, ...dept].map((d) => [d.id, d.name])))
        setAskable(open)
        if (landingDept) {
          const wanted = sameName(landingDept)
          const found = open.find((d) => sameName(d.name) === wanted)
          if (found) setChosenDept(found.id)
          else setMissingDept(landingDept)
        }
        if (route) setRouted(route)
        else if (landingQuestion) setDraft({ text: landingQuestion, key: 1 }) // no route: ask it as usual
      })
      .catch(() => alive && setBootError(true))
    return () => { alive = false }
  }, [signedIn, landingQuestion, landingDept])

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
    // an old conversation belongs to its departments: the picker follows it
    const opened = conversations.find((c) => c.conversation_id === id)
    const several = opened?.mode === 'orchestrator'
    setCombined(several ? opened.department_ids : null)
    if (opened && !several) setChosenDept(opened.department_ids[0])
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

  function newConversation() {
    setHandoffId(null)
    setActiveId(null)
    setTurns([])
    setMenuOpen(false)
  }

  function chooseDepartment(id: string) {
    if (!combined && id === departmentId) return
    setCombined(null)
    setChosenDept(id)
    newConversation() // a conversation stays with its departments
  }

  /** Opens the dialog with the current choice ticked, or every department (the server takes up to 20). */
  function openPicking() {
    setMenuOpen(false)
    setPicking(combined ?? departments.slice(0, 20).map((d) => d.id))
  }

  function confirmPicking() {
    if (!picking || picking.length < 2) return
    setCombined(picking)
    setPicking(null)
    newConversation()
  }

  async function run(turnKey: string, question: string, knownConversation: string | null, dept = departmentId, several = combined) {
    if (!dept) return
    try {
      let conversationId = knownConversation
      if (!conversationId) {
        const created = await createConversation(several ?? [dept], uid())
        conversationId = created.conversation_id
        conversationFor.current.set(turnKey, conversationId)
        setActiveId(conversationId)
        const id = conversationId
        setTitles((t) => ({ ...t, [id]: question }))
        setConversations((c) => (c.some((x) => x.conversation_id === created.conversation_id) ? c : [...c, created]))
      }
      const response = several
        ? await askMany({ question, conversationId, requestKey: turnKey })
        : await ask({ question, departmentId: dept, conversationId, requestKey: turnKey })
      setTurns((t) => t.map((x) => (x.key === turnKey ? { ...x, state: 'done', response, error: undefined } : x)))
      refreshUsage()
    } catch (error) {
      setTurns((t) => t.map((x) => (x.key === turnKey ? { ...x, state: 'error', error: askErrorMessage(error) } : x)))
    }
  }

  function send(question: string, dept = departmentId, several = combined) {
    const key = uid() // doubles as the idempotency key, so a retry never charges twice
    setTurns((t) => [...t, { key, question, state: 'pending' }])
    void run(key, question, activeId, dept, several)
  }

  /** Go ahead with the assistant's choice: that department, a new conversation, the question sent. */
  function acceptRoute() {
    if (!routed) return
    setRouted(null)
    setChosenDept(routed.department_id)
    setCombined(null)
    send(landingQuestion, routed.department_id, null)
  }

  /** Decline: nothing is sent; the question waits in the field for the person to pick a department. */
  function declineRoute() {
    setRouted(null)
    setDraft((d) => ({ text: landingQuestion, key: d.key + 1 }))
  }

  function retry(key: string) {
    const turn = turns.find((t) => t.key === key)
    if (!turn) return
    setTurns((t) => t.map((x) => (x.key === key ? { ...x, state: 'pending', error: undefined } : x)))
    void run(key, turn.question, conversationFor.current.get(key) ?? activeId)
  }

  async function handOff(answer: Answer, summary: string, target?: string) {
    const to = target ?? departmentId
    if (!to) throw new Error('no department')
    // The stored sequence of this turn is only known to the server, so read it back from the conversation.
    const sequence = await findTurnSequence(answer.conversation_id, answer.question_request_id)
    // Never guess another turn: handing over the wrong question is worse than reporting a failure.
    if (sequence === null) throw new Error('turn not found')
    const created = await createHandoff({
      // one hand-over per department: a combined answer may go to more than one
      requestKey: target ? `h-${answer.question_request_id}-${target}` : `handoff-${answer.question_request_id}`,
      conversationId: answer.conversation_id,
      turnSequence: sequence,
      departmentId: to,
      summary,
    })
    setHandoffDept(to)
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


  const composer = <Composer key={draft.key} initialText={draft.text} disabled={pending || !me || !departmentId}
    blockedReason={blockedReason} onSend={(q) => send(q)} />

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
              else { setHandoffDept(null); setHandoffId(id) }
            }}
          />
          </div>
          <div className="bar__end">
          <button
            type="button"
            className="bar__panel"
            aria-label={panelOpen ? 'إخفاء قائمة المحادثات' : 'إظهار قائمة المحادثات'}
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen((v) => !v)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={`M5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5z M8.5 5v14 ${panelOpen ? 'M15.5 9.5 13 12l2.5 2.5' : 'M13 9.5l2.5 2.5-2.5 2.5'}`} /></svg>
          </button>
          </div>
        </header>

        {handoffId ? (
          <HandoffThread
            handoffId={handoffId}
            departmentName={handoffDept ? nameOf(handoffDept) : departmentName}
            onRead={() => setInboxTick((n) => n + 1)}
            onBack={() => setHandoffId(null)}
          />
        ) : (
          <>
            <Thread turns={turns} loading={loadingThread} departmentName={departmentName} combined={Boolean(combined)}
              nameOf={nameOf} onRetry={retry} onHandoff={handOff}
              composer={composer} />
            {(loadingThread || turns.length > 0) && composer}
          </>
        )}
      </div>
      <Modal open={routed !== null} title="توجيه سؤالك" onClose={declineRoute}>
        {routed && (
          <>
            <p className="route__question">«{landingQuestion}»</p>
            <p className="ad-note">
              {routed.routed_by === 'sources'
                ? <>وجّه المساعد سؤالك إلى قسم <strong>{routed.name}</strong> لأن فيه مستندات قريبة منه.</>
                : <>لم يجد المساعد مستندًا قريبًا من سؤالك، فوجّهه إلى قسمك <strong>{routed.name}</strong>.</>}
            </p>
            <div className="ad-actions">
              <button type="button" className="ad-btn ad-btn--ghost" onClick={declineRoute}>رفض</button>
              <button type="button" className="ad-btn ad-btn--primary" disabled={Boolean(blockedReason)} onClick={acceptRoute}>
                الانتقال إلى الدردشة
              </button>
            </div>
            {blockedReason && <p className="ad-note">{blockedReason}</p>}
          </>
        )}
      </Modal>
      <Modal open={picking !== null} title="اسأل عدة أقسام" onClose={() => setPicking(null)}>
        <p className="ad-note">سؤال واحد وإجابة واحدة من مستندات الأقسام المختارة المتاحة لك، ويُحسب سؤالًا واحدًا.</p>
        <fieldset className="many">
          <legend className="visually-hidden">الأقسام</legend>
          {departments.map((d) => {
            const ticked = picking?.includes(d.id) ?? false
            return (
              <label key={d.id} className="many__row">
                <input type="checkbox" checked={ticked} disabled={!ticked && (picking?.length ?? 0) >= 20}
                  onChange={() => setPicking((p) => p && (ticked ? p.filter((x) => x !== d.id) : [...p, d.id]))} />
                {d.name}
              </label>
            )
          })}
        </fieldset>
        {(picking?.length ?? 0) < 2 && <p className="ad-note" role="status">اختر قسمين على الأقل.</p>}
        <div className="ad-actions">
          <button type="button" className="ad-btn ad-btn--ghost" onClick={() => setPicking(null)}>إلغاء</button>
          <button type="button" className="ad-btn ad-btn--primary" disabled={(picking?.length ?? 0) < 2} onClick={confirmPicking}>اختيار</button>
        </div>
      </Modal>
      <Modal open={missingDept !== null} title="القسم غير متاح" onClose={() => setMissingDept(null)}>
        <p className="ad-note">
          قسم <strong>{missingDept}</strong> غير متاح لك في المنصة حاليًا، ففتحنا لك {departmentName === 'قسمك' ? 'قسمك' : <>قسم <strong>{departmentName}</strong></>}.
          يمكنك اختيار قسم آخر من القائمة.
        </p>
        <div className="ad-actions">
          <button type="button" className="ad-btn ad-btn--primary" onClick={() => setMissingDept(null)}>حسنًا</button>
        </div>
      </Modal>
      <Sidebar
        conversations={conversations}
        titles={titles}
        favourites={favourites.ids}
        archived={archived.ids}
        departments={departments}
        departmentId={departmentId}
        onDepartment={chooseDepartment}
        combined={combined}
        onCombine={openPicking}
        onToggleFavourite={favourites.toggle}
        onToggleArchived={archived.toggle}
        onRename={renameConversation}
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
