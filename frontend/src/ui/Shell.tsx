import { Fragment, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Navigate } from 'react-router-dom'
import { getMe, type Me } from '../api/chat'
import { current } from '../auth/session'
import '../pages/Admin.css'
import { Icon, type IconName } from './icons'
import { isAdmin } from './labels'
import Rail from './Rail'

// the sign-in page's moving silk, behind every signed-in screen
const GradientBackground = lazy(() => import('../components/GradientBackground'))

interface NavItem { to: string; label: string; icon: IconName; end?: boolean; group?: string }

interface Props {
  title: string
  /** Consecutive items sharing a `group` are listed under that heading. */
  nav: NavItem[] | ((me: Me) => NavItem[])
  /** Who may see this area; the server enforces the same rule on every call. */
  allow?: (me: Me) => boolean
  denied?: string
  /** Employee areas: the administrator is taken to the admin boards instead. */
  employeesOnly?: boolean
  children: (me: Me) => ReactNode
  /** An extra class on the frame, for an area with its own ground (the admin's). */
  tone?: string
  /** No section list: the area's pages are already icons on the rail. */
  noList?: boolean
}

/** The frame shared by the signed-in management screens: icon rail, section list, content panel. */
export default function Shell({ title, nav, allow, denied, employeesOnly, children, tone, noList }: Props) {
  const signedIn = Boolean(current())
  const [me, setMe] = useState<Me | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!signedIn) return
    getMe().then(setMe).catch(() => setFailed(true))
  }, [signedIn])

  if (!signedIn) return <Navigate to="/login" replace />
  if (failed) return <main className="ad-boot"><p role="alert">تعذّر تحميل بياناتك. أعد تحميل الصفحة.</p></main>
  if (!me) return <main className="ad-boot"><p role="status">جارٍ التحميل…</p></main>
  if (employeesOnly && isAdmin(me)) return <Navigate to="/admin" replace />
  if (allow && !allow(me)) {
    return (
      <main className="ad-boot">
        <h1 className="ad-h2">{denied}</h1>
        <Link className="ad-btn ad-btn--ghost" to="/app">العودة إلى المحادثة</Link>
      </main>
    )
  }

  const items = typeof nav === 'function' ? nav(me) : nav

  return (
    <div className={`app app--world app--world-dark world-bg${tone ? ` ${tone}` : ''}`}>
      <Suspense fallback={null}><GradientBackground tone="dark" /></Suspense>
      <div className={`app__window${noList ? ' app__window--nolist' : ''}`}>
        <Rail me={me} />
        {!noList && <aside className="subnav">
          <p className="subnav__title">{title}</p>
          <nav className="subnav__list" aria-label={`أقسام ${title}`}>
            {items.map((n, i) => (
              <Fragment key={n.to}>
                {n.group && n.group !== items[i - 1]?.group && <p className="subnav__group">{n.group}</p>}
                <NavLink to={n.to} end={n.end} className="subnav__item">
                  <Icon name={n.icon} size={20} />
                  {n.label}
                </NavLink>
              </Fragment>
            ))}
          </nav>
          <p className="subnav__user">{me.name}</p>
        </aside>}
        <main className="app__panel">
          <div className="ad-main">{children(me)}</div>
        </main>
      </div>
    </div>
  )
}
