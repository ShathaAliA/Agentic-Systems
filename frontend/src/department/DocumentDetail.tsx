import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Modal from '../admin/Modal'
import {
  approveDocument, archiveDocument, audienceOptions, getDocument, rejectDocument, renameDocument, replaceDocument, reviewDocument, reviseDocument, type AudienceKey, type AudienceOption,
} from '../api/department'
import { fmtNumber } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Confirm, Panel, Result, Status, FilePicker } from '../ui/kit'
import { DOC_STATUS } from '../ui/labels'
import DeleteDocument from './DeleteDocument'

/** The publication choices, in the order they are offered; labels name the people, not the rule behind them. */
const AUDIENCE_LABEL: Record<AudienceKey, (department: string) => string> = {
  company_admin: () => 'مدير الشركة',
  department_head: (d) => `رئيس ${d}`,
  department_employees: (d) => `موظفو ${d}`,
  all_department_heads: () => 'رؤساء جميع الأقسام',
  everyone: () => 'الجميع',
}
// Asking still reaches one department's documents only, so these take effect for people outside it later.
const LATER = new Set<AudienceKey>(['all_department_heads'])
const DEFAULT_AUDIENCE: AudienceKey[] = ['department_head', 'department_employees']

export default function DocumentDetail({ departmentId, departmentName, isHead }: {
  departmentId: string; departmentName: string
  /** Only the department head sees and replaces the stored file itself. */
  isHead: boolean
}) {
  const id = Number(useParams().documentId)
  // known only right after an upload, while the server does not yet let anyone read the document's details
  const passed = useLocation().state as { filename?: string; uploaded?: boolean } | null
  const page = useLoad(async () => {
    const [doc, review, choices] = await Promise.all([
      getDocument(departmentId, id).catch(() => null),
      reviewDocument(departmentId, id),
      audienceOptions(departmentId).catch(() => ({ options: [] as AudienceOption[] })),
    ])
    return { doc, review, choices: choices.options }
  }, String(id))

  const action = useAction()
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState<Set<AudienceKey>>(() => new Set(DEFAULT_AUDIENCE))
  const [file, setFile] = useState<File | null>(null)
  const [archiving, setArchiving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  // after "approve and publish": a check mark, then back to the documents list
  const [published, setPublished] = useState(false)
  const navigate = useNavigate()
  useEffect(() => {
    if (!published) return
    const timer = window.setTimeout(() => navigate('/department'), 2200)
    return () => window.clearTimeout(timer)
  }, [published, navigate])

  const data = page.data
  useEffect(() => {
    if (!data) return
    setText(data.review.extracted_text)
    setName(data.doc?.filename ?? passed?.filename ?? '')
  }, [data, passed])

  if (!data) return <Panel title="المستند"><Status loading={page.loading} error={page.error} /></Panel>
  const { review, doc, choices } = data
  const picked = choices.filter((c) => chosen.has(c.key))
  const toggle = (key: AudienceKey) => setChosen((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key); else next.add(key)
    return next
  })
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
    <Panel title={title} actions={
      <div className="ad-cell-actions">
        {doc && !archived && (
          <button type="button" className="ad-btn ad-btn--ghost ad-btn--delete" disabled={action.busy} onClick={() => setDeleting(true)}>حذف</button>
        )}
        <Link className="ad-btn ad-btn--ghost" to="/department">العودة</Link>
      </div>
    }>
      <p className="ad-lead">
        <Badge tone={review.status}>{DOC_STATUS[review.status] ?? review.status}</Badge> · الإصدار {fmtNumber(version)}
      </p>
      <Result error={action.error} done={action.done || (passed?.uploaded && review.status === 'pending_review' ? 'رُفع المستند. راجع النص ثم اعتمده.' : '')} />

      <Modal open={published} title="تمت العملية" onClose={() => navigate('/department')}>
        <div className="ad-success" role="status">
          <svg className="ad-success__check" viewBox="0 0 52 52" aria-hidden="true">
            <circle cx="26" cy="26" r="24" />
            <path d="M15 27l7 7 15-16" />
          </svg>
          <p>اعتُمد المستند ونُشر. نرجعك الآن إلى شاشة المستندات…</p>
          <button type="button" className="ad-btn ad-btn--primary" onClick={() => navigate('/department')}>العودة إلى المستندات</button>
        </div>
      </Modal>

      {review.status === 'rejected' && (
        <p className="ad-error">رُفض هذا الإصدار{review.rejection_reason ? `: ${review.rejection_reason}` : '.'} يعود للمراجعة إذا صُحّح نصه أو استُبدل ملفه.</p>
      )}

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
          <fieldset className="ad-card ad-audience">
            <legend className="ad-audience__title">السماح بوصول معلومات الملف إلى</legend>
            {choices.length === 0 && <p className="ad-note">تعذّر تحميل الخيارات. حدّث الصفحة.</p>}
            {choices.map((c) => (
              <label key={c.key} className="ad-check">
                <input type="checkbox" checked={chosen.has(c.key)} onChange={() => toggle(c.key)} />
                <span>
                  {AUDIENCE_LABEL[c.key](departmentName)}
                  {LATER.has(c.key) && <small className="ad-note"> يسري على الأقسام الأخرى بعد إتاحة السؤال لعدة أقسام.</small>}
                </span>
              </label>
            ))}
            <div className="ad-actions">
              <button type="button" className="ad-btn ad-btn--primary" disabled={action.busy || text !== review.extracted_text || picked.length === 0}
                onClick={() => void change(() => approveDocument(departmentId, id, version, picked), 'اعتُمد المستند ونُشر.').then((ok) => { if (ok) setPublished(true) })}>
                اعتماد ونشر
              </button>
              <button type="button" className="ad-btn ad-btn--ghost ad-btn--delete" disabled={action.busy} onClick={() => { action.clear(); setRejecting(true) }}>
                رفض
              </button>
              {!doc && (
                <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy} onClick={() => { action.clear(); setArchiving(true) }}>
                  إلغاء الرفع
                </button>
              )}
            </div>
            {text !== review.extracted_text && <p className="ad-note">احفظ التصحيح أولًا ثم اعتمد.</p>}
            {text === review.extracted_text && picked.length === 0 && choices.length > 0 && <p className="ad-note">اختر فئة واحدة على الأقل.</p>}
          </fieldset>
        </Block>
      )}

      {!archived && (
        <Block title="اسم الملف">
          <form className="ad-row" onSubmit={submit(() => renameDocument(departmentId, id, version, name.trim()), 'غُيّر الاسم.')}>
            <label className="ad-field">الاسم الذي سيظهر
              <input className="ad-input" value={name} maxLength={250} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="submit" className="ad-btn ad-btn--ghost" disabled={action.busy || !name.trim() || name === title}>تغيير الاسم</button>
          </form>
          {isHead && (
            <form className="ad-row" onSubmit={submit(() => replaceDocument(departmentId, id, version, file!), 'استُبدل الملف، والإصدار الجديد بانتظار المراجعة.')}>
              <label className="ad-field">استبدال الملف
                <FilePicker file={file} onChange={setFile} />
              </label>
              <button type="submit" className="ad-btn ad-btn--ghost" disabled={action.busy || !file}>استبدال</button>
            </form>
          )}
        </Block>
      )}

      {doc && deleting && (
        <DeleteDocument open departmentId={departmentId} id={id} version={doc.version} filename={title}
          onClose={() => setDeleting(false)} onDeleted={() => navigate('/department')} />
      )}

      <Confirm open={rejecting} title="رفض المستند" confirm="رفض" danger busy={action.busy} error={action.error}
        onClose={() => setRejecting(false)}
        onConfirm={async () => {
          if (!reason.trim()) return
          if (await action.run(() => rejectDocument(departmentId, id, version, reason.trim()))) navigate('/department')
        }}>
        <label className="ad-field">سبب الرفض (يراه من رفع المستند)
          <textarea className="ad-input" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
      </Confirm>

      <Confirm open={archiving} title="إلغاء الرفع" confirm="إلغاء الرفع" danger busy={action.busy} error={action.error}
        onClose={() => setArchiving(false)}
        onConfirm={async () => {
          if (await action.run(() => archiveDocument(departmentId, id, version))) navigate('/department')
        }}>
        لن يُنشر المستند ولن يُستخدم في الإجابة.
      </Confirm>
    </Panel>
  )
}
