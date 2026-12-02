import { useLayoutEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Chat from './pages/Chat'
import Department from './pages/Department'
import Landing from './pages/Landing'
import Login from './pages/Login'
import { LANDING_FREE, savedTheme, showTheme } from './theme'

/** Every page but the landing page is light; the landing page returns to the visitor's own choice. */
function RouteTheme() {
  const { pathname } = useLocation()
  useLayoutEffect(() => { showTheme(LANDING_FREE.test(pathname) ? 'light' : savedTheme()) }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteTheme />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/app" element={<Chat />} />
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/department/*" element={<Department />} />
        <Route path="/account/*" element={<Account />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  )
}
