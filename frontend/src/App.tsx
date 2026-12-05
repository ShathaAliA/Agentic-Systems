import { useLayoutEffect } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Chat from './pages/Chat'
import Department from './pages/Department'
import Landing from './pages/Landing'
import Login from './pages/Login'
import { LANDING_FREE, showTheme } from './theme'
import Tips from './ui/Tips'

/** Every page but the landing page is light; the landing page is dark, with a light band in its middle. */
function RouteTheme() {
  const { pathname } = useLocation()
  useLayoutEffect(() => { showTheme(LANDING_FREE.test(pathname) ? 'light' : 'dark') }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <RouteTheme />
      <Tips />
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
