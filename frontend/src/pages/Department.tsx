import { Navigate, Route, Routes } from 'react-router-dom'
import { getMyDepartmentName, type Me } from '../api/chat'
import DocumentDetail from '../department/DocumentDetail'
import Documents from '../department/Documents'
import Insights from '../department/Insights'
import { RequestDetail, RequestList } from '../department/Requests'
import { useLoad } from '../ui/hooks'
import Shell from '../ui/Shell'
import { staffDepartment } from '../ui/labels'

const NAV = [
  { to: '/department', label: 'المستندات', icon: 'file' as const, end: true },
  { to: '/department/requests', label: 'طلبات الموظفين', icon: 'requests' as const },
  { to: '/department/insights', label: 'التحليلات', icon: 'chart' as const },
]

function Workspace({ me }: { me: Me }) {
  const departmentId = staffDepartment(me)!
  const named = useLoad(getMyDepartmentName)
  const name = named.data?.id === departmentId ? named.data.name : 'القسم'

  return (
    <Routes>
      <Route index element={<Documents departmentId={departmentId} />} />
      <Route path="documents/:documentId" element={<DocumentDetail departmentId={departmentId} departmentName={name}
        isHead={me.roles.some((r) => r.name === 'Department Manager' && r.department_id === departmentId)} />} />
      <Route path="requests" element={<RequestList />} />
      <Route path="insights" element={<Insights departmentId={departmentId} />} />
      <Route path="requests/:handoffId" element={<RequestDetail myId={me.id} />} />
      <Route path="*" element={<Navigate to="/department" replace />} />
    </Routes>
  )
}

export default function Department() {
  return (
    <Shell tone="app--soft" title="قسمي" nav={NAV} employeesOnly allow={(me) => Boolean(staffDepartment(me))} denied="هذه المساحة لرئيس القسم ونائبه">
      {(me) => <Workspace me={me} />}
    </Shell>
  )
}
