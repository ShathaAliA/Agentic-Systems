import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import type { Me } from '../api/chat'
import { logout } from '../auth/session'
import { DEPARTMENTS } from '../landing/departments'
import { Icon, Mark, type IconName } from './icons'
import { isAdmin, staffDepartment } from './labels'

/** The company's departments, opened from the rail; closes on an outside click or Escape. */
function DepartmentsMenu() {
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
  return (
    <div className="rail__menu" ref={root}>
      <button type="button" className={`rail__item${open ? ' active' : ''}`} aria-label="الأقسام" title="الأقسام" aria-expanded={open} aria-controls="rail-departments" onClick={() => setOpen((v) => !v)}>
        <Icon name="building" />
      </button>
      {open && (
        <div id="rail-departments" className="rail__pop" role="region" aria-label="أقسام الشركة">
          <h2 className="rail__pop-title">أقسام الشركة</h2>
          <ul className="rail__pop-list">
            {DEPARTMENTS.map((d) => <li key={d.id}>{d.name}</li>)}
          </ul>
        </div>
      )}
    </div>
  )
}

/** The black icon rail: the areas this person may open, then theme and sign-out. */
export default function Rail({ me }: { me: Me | null }) {
  const navigate = useNavigate()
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
      <Link className="rail__logo" to="/" aria-label="الصفحة الرئيسية"><Mark /></Link>
      <nav className="rail__nav" aria-label="أقسام المنصة">
        {/* the administrator manages the platform from its boards only: no home or departments shortcuts */}
        {!admin && (
          <>
            <Link className="rail__item" to="/" aria-label="الصفحة الرئيسية" title="الصفحة الرئيسية"><Icon name="home" /></Link>
            <DepartmentsMenu />
          </>
        )}
        {areas.map((a) => (
          <NavLink key={a.to} to={a.to} className="rail__item" aria-label={a.label} title={a.label}>
            <Icon name={a.icon} />
          </NavLink>
        ))}
      </nav>
      <div className="rail__end">
        <button
          type="button"
          className="rail__item"
          aria-label="خروج"
          title="خروج"
          onClick={async () => {
            await logout()
            navigate('/login', { replace: true })
          }}
        >
          <Icon name="logout" />
        </button>
      </div>
    </div>
  )
}
