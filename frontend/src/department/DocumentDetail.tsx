import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  addAudience, approveDocument, archiveDocument, downloadDocument, getDocument, listAudiences, removeAudience,
  renameDocument, replaceDocument, reviewDocument, reviseDocument,
} from '../api/department'
import { fmtNumber } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Confirm, Panel, Result, Status, Table } from '../ui/kit'
import { DOC_STATUS, shortId } from '../ui/labels'

export default function DocumentDetail({ departmentId, departmentName }: { departmentId: string; departmentName: string }) {
  const id = Number(useParams().documentId)
  // known only right after an upload, while the server does not yet let anyone read the document's details
  const passed = useLocation().state as { filename?: string; uploaded?: boolean } | null
  const page = useLoad(async () => {
    const [doc, review, audiences] = await Promise.all([
      getDocument(departmentId, id).catch(() => null),
      reviewDocument(departmentId, id),
      listAudiences(departmentId, id).catch(() => ({ audiences: [] })),
    ])
    return { doc, review, audiences: audiences.audiences }
  }, String(id))

  const action = useAction()
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [ownOnly, setOwnOnly] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [archiving, setArchiving] = useState(false)

  const data = page.data
  useEffect(() => {
    if (!data) return
    setText(data.review.extracted_text)
    setName(data.doc?.filename ?? passed?.filename ?? '')
  }, [data, passed])

  if (!data) return <Panel title="المستند"><Status loading={page.loading} error={page.error} /></Panel>
  const { review, doc, audiences } = data
  const title = doc?.filename ?? passed?.filename ?? 'المستند'
  const version = review.version
  const archived = review.status === 'archived'
  const warnings = Array.isArray(review.content_warnings)
    ? review.content_warnings.length
    : review.content_warnings && typeof review.content_warnings === 'object' ? Object.keys(review.content_warnings).length : 0

  async function change(operation: () => Promise<unknown>, success: string) {
    if (await action.run(operation, success)) { await page.reload(); return true }
    return false
  }
  const submit = (operation: () => Promise<unknown>, success: string) => (e: FormEvent) => { e.preventDefault(); void change(operation, success) }

  return (
    <Panel title={title} actions={<Link className="ad-btn ad-btn--ghost" to="/department">كل المستندات</Link>}>
      <p className="ad-lead">
        <Badge tone={review.status}>{DOC_STATUS[review.status] ?? review.status}</Badge> · الإصدار {fmtNumber(version)}
      </p>
      <div className="ad-row">
        <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
          onClick={() => void action.run(() => downloadDocument(departmentId, id, doc?.filename ?? passed?.filename ?? `document-${id}`))}>تنزيل الملف</button>
        {!archived && <button type="button" className="ad-btn ad-btn--ghost" onClick={() => { action.clear(); setArchiving(true) }}>أرشفة</button>}
      </div>
      <Result error={action.error} done={action.done || (passed?.uploaded && review.status === 'pending_review' ? 'رُفع المستند. راجع النص ثم اعتمده.' : '')} />

      {warnings > 0 && (
        <p className="ad-error" role="alert">تنبيه: في النص محارف مخفية أو عبارات تشبه التعليمات. راجعه بعناية قبل الاعتماد.</p>
      )}

      <Block title="النص المستخرج">
        <form className="ad-form" onSubmit={submit(() => reviseDocument(departmentId, id, version, text), 'حُفظ إصدار جديد بانتظار المراجعة.')}>
          <textarea className="ad-text" aria-label="النص المستخرج" value={text} disabled={archived} onChange={(e) => setText(e.target.value)} />
          <div className="ad-actions">
            <button type="submit" className="ad-btn ad-btn--ghost" disabled={action.busy || archived || !text.trim() || text === review.extracted_text}>حفظ التصحيح</button>
          </div>
        </form>
      </Block>

      {review.status === 'pending_review' && (
        <Block title="الاعتماد والنشر">
          <div className="ad-card">
            <label className="ad-check"><input type="radio" name="audience" checked={ownOnly} onChange={() => setOwnOnly(true)} />لموظفي {departmentName} فقط</label>
            <label className="ad-check"><input type="radio" name="audience" checked={!ownOnly} onChange={() => setOwnOnly(false)} />للجميع دون تقييد</label>
            <div className="ad-actions">
              <button type="button" className="ad-btn ad-btn--primary" disabled={action.busy || text !== review.extracted_text}
                onClick={() => void change(() => approveDocument(departmentId, id, version, ownOnly), 'اعتُمد المستند ونُشر.')}>
                اعتماد ونشر
              </button>
            </div>
            {text !== review.extracted_text && <p className="ad-note">احفظ التصحيح أولًا ثم اعتمد.</p>}
          </div>
        </Block>
      )}

      <Block title="من يرى المستند">
        <Status empty={audiences.length === 0 && 'لم يُحدَّد بعد.'} />
        {audiences.length > 0 && (
          <Table head={['الفئة', '']}>
            {audiences.map((a) => (
              <tr key={a.id}>
                <td>
                  {a.department_id === null ? 'الجميع' : a.department_id === departmentId ? departmentName : `قسم ${shortId(a.department_id)}`}
                  {a.role_id ? ` · دور ${shortId(a.role_id)}` : ''}
                </td>
                <td>
                  <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy || archived}
                    onClick={() => void change(() => removeAudience(departmentId, id, version, a.id), 'أُزيلت الفئة.')}>إزالة</button>
                </td>
              </tr>
            ))}
          </Table>
        )}
        {!archived && (
          <div className="ad-row">
            <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
              onClick={() => void change(() => addAudience(departmentId, id, version, departmentId), 'أُضيف القسم.')}>إضافة قسمي</button>
            <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
              onClick={() => void change(() => addAudience(departmentId, id, version, null), 'أُتيح للجميع.')}>إتاحة للجميع</button>
          </div>
        )}
      </Block>

      {!archived && (
        <Block title="الاسم والملف">
          <form className="ad-row" onSubmit={submit(() => renameDocument(departmentId, id, version, name.trim()), 'غُيّر الاسم.')}>
            <label className="ad-field">اسم المستند
              <input className="ad-input" value={name} maxLength={250} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="submit" className="ad-btn ad-btn--ghost" disabled={action.busy || !name.trim() || name === title}>تغيير الاسم</button>
          </form>
          <form className="ad-row" onSubmit={submit(() => replaceDocument(departmentId, id, version, file!), 'استُبدل الملف، والإصدار الجديد بانتظار المراجعة.')}>
            <label className="ad-field">استبدال الملف
              <input className="ad-input" type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <button type="submit" className="ad-btn ad-btn--ghost" disabled={action.busy || !file}>استبدال</button>
          </form>
        </Block>
      )}

      <Confirm open={archiving} title="أرشفة المستند" confirm="أرشفة" danger busy={action.busy} error={action.error}
        onClose={() => setArchiving(false)}
        onConfirm={async () => { if (await change(() => archiveDocument(departmentId, id, version), 'أُرشف المستند.')) setArchiving(false) }}>
        لن يُستخدم المستند في الإجابة بعد أرشفته.
      </Confirm>
    </Panel>
  )
}
