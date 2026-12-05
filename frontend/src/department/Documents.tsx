import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { listDocuments, uploadDocument } from '../api/department'
import { fmtNumber, fmtWhen } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Panel, Result, Status, Table, FilePicker } from '../ui/kit'
import { DOC_STATUS } from '../ui/labels'

export default function Documents({ departmentId }: { departmentId: string }) {
  const page = useLoad(() => listDocuments(departmentId), departmentId)
  const upload = useAction()
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
  const docs = page.data?.documents ?? []
  const tooBig = Boolean(file && file.size > 20 * 1024 * 1024)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file || tooBig) return
    let created = 0
    if (await upload.run(async () => { created = (await uploadDocument(departmentId, file)).document_id })) {
      navigate(`/department/documents/${created}`, { state: { filename: file.name, uploaded: true } })
    }
  }

  return (
    <Panel title="مستندات القسم">
      <form className="ad-card" onSubmit={submit}>
        <label className="ad-field">ملف جديد (حتى ٢٠ ميجابايت)
          <FilePicker file={file} onChange={setFile} />
        </label>
        <Result error={tooBig ? 'حجم الملف يتجاوز ٢٠ ميجابايت.' : upload.error} />
        <div className="ad-actions">
          <button type="submit" className="ad-btn ad-btn--primary" disabled={!file || tooBig || upload.busy}>{upload.busy ? 'جارٍ الرفع…' : 'رفع'}</button>
        </div>
      </form>
      <p className="ad-note">يفتح المستند بعد رفعه لمراجعته واعتماده. لا يعرض الخادم المستند في القائمة قبل أول اعتماد.</p>
      <Status loading={page.loading && !page.data} error={page.error} empty={page.data && docs.length === 0 && 'لا توجد مستندات بعد.'} />
      {docs.length > 0 && (
        <Table head={['المستند', 'الحالة', 'الإصدار', 'رُفع في', '']}>
          {docs.map((d) => (
            <tr key={d.id}>
              <td className="ad-ellipsis">{d.filename}</td>
              <td><Badge tone={d.status}>{DOC_STATUS[d.status] ?? d.status}</Badge></td>
              <td data-sort={d.version}>{fmtNumber(d.version)}</td>
              <td data-sort={d.upload_date}>{fmtWhen(d.upload_date)}</td>
              <td><Link className="ad-btn ad-btn--ghost" to={`/department/documents/${d.id}`}>فتح</Link></td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  )
}
