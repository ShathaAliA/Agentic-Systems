import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Account from './pages/Account'
import Admin from './pages/Admin'
import Chat from './pages/Chat'
import Department from './pages/Department'
import Landing from './pages/Landing'
import Login from './pages/Login'

export default function App() {
  return (
    <BrowserRouter>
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
