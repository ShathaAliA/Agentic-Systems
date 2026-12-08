import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { uploadDocument } from '../api/department'
import { useAction } from '../ui/hooks'
import { Panel, Result, FilePicker } from '../ui/kit'

export default function Upload({ departmentId, canReview }: { departmentId: string; canReview: boolean }) {
  const [sent, setSent] = useState('')
  const upload = useAction()
  const navigate = useNavigate()
  const [file, setFile] = useState<File | null>(null)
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
    <Panel title="رفع مستند">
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
        ? 'يفتح المستند بعد رفعه لمراجعته واعتماده. ما ينتظر الاعتماد يظهر أول قائمة المستندات.'
        : 'ترفع المستند ويعتمده رئيس القسم. يظهر في القائمة بعد اعتماده ونشره لك، وإن رُفض ظهر لك مع السبب.'}</p>
    </Panel>
  )
}
