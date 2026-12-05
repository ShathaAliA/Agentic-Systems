import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import {
  addAudience, approveDocument, archiveDocument, audienceOptions, downloadDocument, getDocument, listAudiences,
  removeAudience, renameDocument, replaceDocument, reviewDocument, reviseDocument, type AudienceKey, type AudienceOption,
} from '../api/department'
import { fmtNumber } from '../chat/format'
import { useAction, useLoad } from '../ui/hooks'
import { Badge, Block, Confirm, Panel, Result, Status, Table, FilePicker } from '../ui/kit'
import { DOC_STATUS, shortId } from '../ui/labels'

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
    const [doc, review, audiences, choices] = await Promise.all([
      getDocument(departmentId, id).catch(() => null),
      reviewDocument(departmentId, id),
      listAudiences(departmentId, id).catch(() => ({ audiences: [] })),
      audienceOptions(departmentId).catch(() => ({ options: [] as AudienceOption[] })),
    ])
    return { doc, review, audiences: audiences.audiences, choices: choices.options }
  }, String(id))

  const action = useAction()
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [chosen, setChosen] = useState<Set<AudienceKey>>(() => new Set(DEFAULT_AUDIENCE))
  const [file, setFile] = useState<File | null>(null)
  const [archiving, setArchiving] = useState(false)

  const data = page.data
  useEffect(() => {
    if (!data) return
    setText(data.review.extracted_text)
    setName(data.doc?.filename ?? passed?.filename ?? '')
  }, [data, passed])

  if (!data) return <Panel title="المستند"><Status loading={page.loading} error={page.error} /></Panel>
  const { review, doc, audiences, choices } = data
  const picked = choices.filter((c) => chosen.has(c.key))
  const toggle = (key: AudienceKey) => setChosen((current) => {
    const next = new Set(current)
    if (next.has(key)) next.delete(key); else next.add(key)
    return next
  })
  const audienceName = (a: { department_id: string | null; role_id: string | null }) => {
    const known = choices.find((c) => c.department_id === a.department_id && c.role_id === a.role_id)
    if (known) return AUDIENCE_LABEL[known.key](departmentName)
    if (a.department_id === null && a.role_id === null) return 'الجميع'
    const where = a.department_id === null ? 'كل الأقسام' : a.department_id === departmentId ? departmentName : `قسم ${shortId(a.department_id)}`
    return a.role_id ? `${where} · دور ${shortId(a.role_id)}` : where
  }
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
        {isHead && (
          <button type="button" className="ad-btn ad-btn--ghost" disabled={action.busy}
            onClick={() => void action.run(() => downloadDocument(departmentId, id, doc?.filename ?? passed?.filename ?? `document-${id}`))}>تنزيل الملف</button>
        )}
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
                onClick={() => void change(() => approveDocument(departmentId, id, version, picked), 'اعتُمد المستند ونُشر.')}>
                اعتماد ونشر
              </button>
            </div>
            {text !== review.extracted_text && <p className="ad-note">احفظ التصحيح أولًا ثم اعتمد.</p>}
            {text === review.extracted_text && picked.length === 0 && choices.length > 0 && <p className="ad-note">اختر فئة واحدة على الأقل.</p>}
          </fieldset>
        </Block>
      )}

      <Block title="من يرى المستند">
        <Status empty={audiences.length === 0 && 'لم يُحدَّد بعد.'} />
        {audiences.length > 0 && (
          <Table head={['الفئة', '']}>
            {audiences.map((a) => (
              <tr key={a.id}>
                <td>{audienceName(a)}</td>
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

      <Confirm open={archiving} title="أرشفة المستند" confirm="أرشفة" danger busy={action.busy} error={action.error}
        onClose={() => setArchiving(false)}
        onConfirm={async () => { if (await change(() => archiveDocument(departmentId, id, version), 'أُرشف المستند.')) setArchiving(false) }}>
        لن يُستخدم المستند في الإجابة بعد أرشفته.
      </Confirm>
    </Panel>
  )
}
