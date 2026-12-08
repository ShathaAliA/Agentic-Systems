import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { getAskableDepartments, getMyDepartments, type Me } from '../api/chat'
import type { Notification } from '../api/handoffs'
import Inbox from '../chat/Inbox'
import { logout } from '../auth/session'
import { Icon, Mark, type IconName } from './icons'
import { isAdmin, staffDepartment } from './labels'

/** The person's initial at the foot of the rail; it opens their name, their account and sign-out. */
function AccountMenu({ me, admin }: { me: Me | null; admin: boolean }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  const name = me?.name ?? ''
  return (
    <div className="rail__menu rail__menu--end" ref={root}>
      <button
        type="button"
        className="rail__avatar"
        aria-label={name ? `حسابي: ${name}` : 'حسابي'}
        aria-expanded={open}
        aria-controls="rail-account"
        onClick={() => setOpen((v) => !v)}
      >
        {name.trim().charAt(0) || '؟'}
      </button>
      {open && (
        <div id="rail-account" className="rail__pop rail__pop--up" role="region" aria-label="حسابي">
          <p className="rail__pop-title">{name}</p>
          <ul className="rail__pop-list">
            {!admin && <li><Link className="rail__pop-link" to="/account" onClick={() => setOpen(false)}>حسابي</Link></li>}
            <li>
              <button
                type="button"
                className="rail__pop-link"
                onClick={async () => {
                  await logout()
                  navigate('/login', { replace: true })
                }}
              >
                خروج
              </button>
            </li>
          </ul>
        </div>
      )}
    </div>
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

/** The icon rail: the areas this person may open, their requests and notifications, then their account. On the chat it ends with a new conversation. */
export default function Rail({ me, onNew, inbox }: { me: Me | null; onNew?: () => void; inbox?: InboxHooks }) {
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
      {!onNew && <Link className="rail__logo" to="/" aria-label="الصفحة الرئيسية"><Mark /></Link>}
      <nav className="rail__nav" aria-label="أقسام المنصة">
        {/* the administrator manages the platform from its boards only: no home shortcut */}
        {!admin && <Link className="rail__item" to="/" aria-label="الصفحة الرئيسية" title="الصفحة الرئيسية"><Icon name="home" /></Link>}
        {me && !admin && <RailInbox hooks={inbox} />}
        {areas.map((a) => (
          <NavLink key={a.to} to={a.to} end={a.to === '/account' && onRequests} className="rail__item" aria-label={a.label} title={a.label}>
            <Icon name={a.icon} />
          </NavLink>
        ))}
        {onNew && (
          <button type="button" className="rail__new" aria-label="محادثة جديدة" title="محادثة جديدة" onClick={onNew}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        )}
      </nav>
      <div className="rail__end">
        <AccountMenu me={me} admin={admin} />
      </div>
    </div>
  )
}
