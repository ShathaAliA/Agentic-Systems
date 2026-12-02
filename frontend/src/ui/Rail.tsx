import { Link, NavLink, useNavigate } from 'react-router-dom'
import type { Me } from '../api/chat'
import { logout } from '../auth/session'
import ThemeToggle from '../components/ThemeToggle'
import { Icon, Mark, type IconName } from './icons'
import { isAdmin, staffDepartment } from './labels'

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
        {areas.map((a) => (
          <NavLink key={a.to} to={a.to} className="rail__item" aria-label={a.label} title={a.label}>
            <Icon name={a.icon} />
          </NavLink>
        ))}
      </nav>
      <div className="rail__end">
        <ThemeToggle className="rail__item" />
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
