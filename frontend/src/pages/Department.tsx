import { Navigate, Route, Routes } from 'react-router-dom'
import { getMyDepartmentName, type Me } from '../api/chat'
import DocumentDetail from '../department/DocumentDetail'
import Documents from '../department/Documents'
import Insights from '../department/Insights'
import Members from '../department/Members'
import Upload from '../department/Upload'
import { RequestDetail, RequestList } from '../department/Requests'
import { useLoad } from '../ui/hooks'
import Shell from '../ui/Shell'
import { isHeadOf, reviewsDocuments, staffDepartment } from '../ui/labels'

const NAV = [
  { to: '/department', label: 'المستندات', icon: 'file' as const, end: true },
  { to: '/department/upload', label: 'رفع مستند', icon: 'upload' as const },
  { to: '/department/requests', label: 'طلبات الموظفين', icon: 'requests' as const },
  { to: '/department/insights', label: 'التحليلات', icon: 'chart' as const },
]

const MEMBERS = { to: '/department/members', label: 'الأعضاء', icon: 'users' as const }

function Workspace({ me }: { me: Me }) {
  const departmentId = staffDepartment(me)!
  const named = useLoad(getMyDepartmentName)
  const name = named.data?.id === departmentId ? named.data.name : 'القسم'
  const isHead = isHeadOf(me, departmentId)
  const canReview = reviewsDocuments(me, departmentId)

  return (
    <Routes>
      <Route index element={<Documents departmentId={departmentId} canReview={canReview} />} />
      <Route path="upload" element={<Upload departmentId={departmentId} canReview={canReview} />} />
      {isHead && <Route path="members" element={<Members departmentId={departmentId} />} />}
      {canReview && <Route path="documents/:documentId" element={<DocumentDetail departmentId={departmentId} departmentName={name}
        isHead={isHead} />} />}
      <Route path="requests" element={<RequestList />} />
      <Route path="insights" element={<Insights departmentId={departmentId} />} />
      <Route path="requests/:handoffId" element={<RequestDetail myId={me.id} />} />
      <Route path="*" element={<Navigate to="/department" replace />} />
    </Routes>
  )
}

export default function Department() {
  return (
    <Shell tone="app--soft" title="قسمي" nav={(me) => (isHeadOf(me, staffDepartment(me) ?? '') ? [...NAV, MEMBERS] : NAV)} employeesOnly allow={(me) => Boolean(staffDepartment(me))} denied="هذه المساحة لرئيس القسم ونائبه ومن يفوّضه">
      {(me) => <Workspace me={me} />}
    </Shell>
  )
}
