import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import type { Me } from '../api/chat'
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

/** The icon rail: the areas this person may open, then their account. On the chat it starts with a new conversation. */
export default function Rail({ me, onNew }: { me: Me | null; onNew?: () => void }) {
  // The administrator manages the platform and does not use it: no chat, questions or personal pages.
  const admin = Boolean(me && isAdmin(me))
  const areas: { to: string; label: string; icon: IconName }[] = admin
    ? [{ to: '/admin', label: 'لوحة الأدمن', icon: 'admin' }]
    : [
        { to: '/app', label: 'المحادثة', icon: 'chat' },
        ...(me && staffDepartment(me) ? [{ to: '/department', label: 'قسمي', icon: 'department' as const }] : []),
        { to: '/account', label: 'حسابي', icon: 'account' },
      ]
  return (
    <div className="rail">
      {onNew ? (
        <button type="button" className="rail__new" aria-label="محادثة جديدة" title="محادثة جديدة" onClick={onNew}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      ) : (
        <Link className="rail__logo" to="/" aria-label="الصفحة الرئيسية"><Mark /></Link>
      )}
      <nav className="rail__nav" aria-label="أقسام المنصة">
        {/* the administrator manages the platform from its boards only: no home shortcut */}
        {!admin && <Link className="rail__item" to="/" aria-label="الصفحة الرئيسية" title="الصفحة الرئيسية"><Icon name="home" /></Link>}
        {areas.map((a) => (
          <NavLink key={a.to} to={a.to} className="rail__item" aria-label={a.label} title={a.label}>
            <Icon name={a.icon} />
          </NavLink>
        ))}
      </nav>
      <div className="rail__end">
        <AccountMenu me={me} admin={admin} />
      </div>
    </div>
  )
}
