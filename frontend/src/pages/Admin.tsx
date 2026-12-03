import { Navigate, Route, Routes } from 'react-router-dom'
import Analytics from '../admin/Analytics'
import Departments from '../admin/Departments'
import HandoffsAudit from '../admin/HandoffsAudit'
import Heads from '../admin/Heads'
import Roles from '../admin/Roles'
import Usage from '../admin/Usage'
import UserDetail from '../admin/UserDetail'
import Users from '../admin/Users'
import { Panel } from '../ui/kit'
import Shell from '../ui/Shell'
import Tabs from '../ui/Tabs'
import { isAdmin } from '../ui/labels'

const NAV = [
  { group: 'الهيكل', to: '/admin/departments', label: 'الأقسام', icon: 'building' as const },
  { group: 'الهيكل', to: '/admin/users', label: 'موظفو الأقسام', icon: 'users' as const },
  { group: 'الهيكل', to: '/admin/roles', label: 'الأدوار والصلاحيات', icon: 'key' as const },
  { group: 'المتابعة', to: '/admin/analytics', label: 'التحليلات', icon: 'gauge' as const },
  { group: 'المتابعة', to: '/admin/usage', label: 'الاستخدام', icon: 'chart' as const },
  { group: 'المتابعة', to: '/admin/handoffs', label: 'طلبات التحويل', icon: 'swap' as const },
]

function DepartmentsPage() {
  return (
    <Panel title="الأقسام">
    <Tabs label="الأقسام" tabs={[
      { name: 'الأقسام', content: () => <Departments /> },
      { name: 'رؤساء الأقسام', content: () => <Heads view="bind" /> },
      { name: 'تفويضات الإنشاء', content: () => <Heads view="grants" /> },
    ]} />
    </Panel>
  )
}

export default function Admin() {
  return (
    <Shell tone="app--admin app--soft" title="لوحة الأدمن" nav={NAV} allow={isAdmin} denied="لا تملك صلاحية الوصول إلى لوحة الأدمن">
      {() => (
        <Routes>
          <Route index element={<Navigate to="/admin/departments" replace />} />
          <Route path="users" element={<Users />} />
          <Route path="users/:userId" element={<UserDetail />} />
          <Route path="departments" element={<DepartmentsPage />} />
          <Route path="roles" element={<Roles />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="usage" element={<Usage />} />
          <Route path="handoffs" element={<HandoffsAudit />} />
          <Route path="*" element={<Navigate to="/admin/departments" replace />} />
        </Routes>
      )}
    </Shell>
  )
}
