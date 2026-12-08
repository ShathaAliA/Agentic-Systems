import { useState } from 'react'
import { Link } from 'react-router-dom'
import { listDocuments, pendingDocuments, rejectedDocuments } from '../api/department'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useLoad } from '../ui/hooks'
import { Badge, Panel, Status, Table } from '../ui/kit'
import { DOC_STATUS } from '../ui/labels'
import DeleteDocument from './DeleteDocument'
import type { Doc } from '../api/department'

export default function Documents({ departmentId, canReview }: { departmentId: string; canReview: boolean }) {
  const page = useLoad(async () => {
    const [listed, pending, rejected] = await Promise.all([
      listDocuments(departmentId),
      canReview ? pendingDocuments(departmentId) : Promise.resolve({ documents: [] as Doc[] }),
      rejectedDocuments(departmentId).catch(() => ({ documents: [] as Doc[] })),
    ])
    const first = [...pending.documents, ...rejected.documents]
    const seen = new Set(first.map((d) => d.id))
    return { documents: [...first, ...listed.documents.filter((d) => !seen.has(d.id))] }
  }, departmentId)
  const [deleting, setDeleting] = useState<Doc | null>(null)
  // a deleted document is archived on the server; it no longer belongs in the list
  const docs = (page.data?.documents ?? []).filter((d) => d.status !== 'archived')

  return (
    <Panel title="مستندات القسم">
      <Status loading={page.loading && !page.data} error={page.error} empty={page.data && docs.length === 0 && 'لا توجد مستندات بعد.'} />
      {docs.length > 0 && (
        <Table head={['المستند', 'الحالة', 'الإصدار', 'رُفع في', '']}>
          {docs.map((d) => (
            <tr key={d.id}>
              <td className="ad-ellipsis">
                {d.filename}
                {d.status === 'rejected' && d.rejection_reason && <small className="ad-note ad-reason">سبب الرفض: {d.rejection_reason}</small>}
              </td>
              <td><Badge tone={d.status}>{DOC_STATUS[d.status] ?? d.status}</Badge></td>
              <td data-sort={d.version}>{fmtNumber(d.version)}</td>
              <td data-sort={d.upload_date}>{fmtWhen(d.upload_date)}</td>
              <td>
                {canReview && <div className="ad-cell-actions">
                  <Link className="ad-btn ad-btn--ghost" to={`/department/documents/${d.id}`}>فتح</Link>
                  <button type="button" className="ad-btn ad-btn--ghost ad-btn--delete" onClick={() => setDeleting(d)}>حذف</button>
                </div>}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {deleting && (
        <DeleteDocument open departmentId={departmentId} id={deleting.id} version={deleting.version} filename={deleting.filename}
          onClose={() => setDeleting(null)}
          onDeleted={() => { setDeleting(null); void page.reload() }} />
      )}
    </Panel>
  )
}
