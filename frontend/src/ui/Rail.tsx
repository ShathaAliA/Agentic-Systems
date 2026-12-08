import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { getAskableDepartments, getMyDepartments, type Me } from '../api/chat'
import type { Notification } from '../api/handoffs'
import Inbox from '../chat/Inbox'
import { logout } from '../auth/session'
import { Icon, Mark, type IconName } from './icons'
import { isAdmin, staffDepartment } from './labels'

/** The administrator has no account page, so sign-out stays on the rail for them. */
function SignOut() {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      className="rail__item"
      aria-label="تسجيل الخروج"
      title="تسجيل الخروج"
      onClick={async () => {
        await logout()
        navigate('/login', { replace: true })
      }}
    >
      <Icon name="logout" />
    </button>
  )
}

interface InboxHooks {
  refreshKey: number
  departmentName: (id: string) => string
  onOpen: (handoffId: string, role: Notification['role']) => void
}

/** The bell. The chat passes `hooks` to open a request in place; elsewhere it leads to the page that shows it. */
function RailInbox({ hooks }: { hooks?: InboxHooks }) {
  const navigate = useNavigate()
  const [names, setNames] = useState<Record<string, string>>({})
  const ownNames = !hooks
  useEffect(() => {
    if (!ownNames) return
    Promise.all([getMyDepartments(), getAskableDepartments()])
      .then(([mine, askable]) => setNames(Object.fromEntries([...mine, ...askable].map((d) => [d.id, d.name]))))
  }, [ownNames])
  return (
    <Inbox
      buttonClass="rail__item"
      refreshKey={hooks?.refreshKey ?? 0}
      departmentName={hooks?.departmentName ?? ((id) => names[id] ?? 'القسم')}
      onOpen={hooks?.onOpen ?? ((id, role) => {
        if (role === 'staff') navigate(`/department/requests/${id}`)
        else navigate('/app', { state: { handoffId: id } })
      })}
    />
  )
}

/** The icon rail: the areas this person may open, their requests, notifications and account, centred. `bare` (the chat) leaves out the logo. */
export default function Rail({ me, bare, inbox }: { me: Me | null; bare?: boolean; inbox?: InboxHooks }) {
  // «طلباتي» lives under the account, so on it the account icon is not the current one.
  const onRequests = useLocation().pathname.startsWith('/account/requests')
  // The administrator manages the platform and does not use it: no chat, questions or personal pages.
  const admin = Boolean(me && isAdmin(me))
  const areas: { to: string; label: string; icon: IconName }[] = admin
    ? [{ to: '/admin', label: 'لوحة الأدمن', icon: 'admin' }]
    : [
        { to: '/app', label: 'المحادثة', icon: 'chat' },
        { to: '/account/requests', label: 'طلباتي', icon: 'requests' },
        ...(me && staffDepartment(me) ? [{ to: '/department', label: 'قسمي', icon: 'folder' as const }] : []),
        { to: '/account', label: 'حسابي', icon: 'account' },
      ]
  return (
    <div className="rail">
      {!bare && <Link className="rail__logo" to="/" aria-label="الصفحة الرئيسية"><Mark /></Link>}
      <nav className="rail__nav" aria-label="أقسام المنصة">
        {/* the administrator manages the platform from its boards only: no home shortcut */}
        {!admin && <Link className="rail__item" to="/" aria-label="الصفحة الرئيسية" title="الصفحة الرئيسية"><Icon name="home" /></Link>}
        {me && !admin && <RailInbox hooks={inbox} />}
        {areas.map((a) => (
          <NavLink key={a.to} to={a.to} end={a.to === '/account' && onRequests} className="rail__item" aria-label={a.label} title={a.label}>
            <Icon name={a.icon} />
          </NavLink>
        ))}
      </nav>
      {admin && (
        <div className="rail__end">
          <SignOut />
        </div>
      )}
    </div>
  )
}
