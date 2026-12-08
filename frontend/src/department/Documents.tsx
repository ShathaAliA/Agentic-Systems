import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listDocuments, pendingDocuments, rejectedDocuments, uploadDocument } from '../api/department'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Panel, Result, Status, Table, FilePicker } from '../ui/kit'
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
  const [sent, setSent] = useState('')
  const upload = useAction()
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
  const [deleting, setDeleting] = useState<Doc | null>(null)
  // a deleted document is archived on the server; it no longer belongs in the list
  const docs = (page.data?.documents ?? []).filter((d) => d.status !== 'archived')
  const tooBig = Boolean(file && file.size > 20 * 1024 * 1024)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file || tooBig) return
    let created = 0
    setSent('')
    if (await upload.run(async () => { created = (await uploadDocument(departmentId, file)).document_id })) {
      if (canReview) navigate(`/department/documents/${created}`, { state: { filename: file.name, uploaded: true } })
      else { setSent(`رُفع «${file.name}»، وينتظر اعتماد رئيس القسم.`); setFile(null) }
    }
  }

  return (
    <Panel title="مستندات القسم">
      <form className="ad-card" onSubmit={submit}>
        <label className="ad-field">ملف جديد (حتى ٢٠ ميجابايت)
          <FilePicker file={file} onChange={setFile} />
        </label>
        <Result error={tooBig ? 'حجم الملف يتجاوز ٢٠ ميجابايت.' : upload.error} done={sent} />
        <div className="ad-actions">
          <button type="submit" className="ad-btn ad-btn--primary" disabled={!file || tooBig || upload.busy}>{upload.busy ? 'جارٍ الرفع…' : 'رفع'}</button>
        </div>
      </form>
      <p className="ad-note">{canReview
        ? 'يفتح المستند بعد رفعه لمراجعته واعتماده. ما ينتظر الاعتماد يظهر أول القائمة.'
        : 'ترفع المستند ويعتمده رئيس القسم. يظهر في القائمة بعد اعتماده ونشره لك، وإن رُفض ظهر لك مع السبب.'}</p>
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
