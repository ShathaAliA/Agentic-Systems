import { useState } from 'react'
import type { Answer as AnswerData } from '../api/chat'
import { handoffErrorMessage, sourceLabel } from './format'

const NOTES: Partial<Record<AnswerData['status'], string>> = {
  conflict: 'تعارض بين مصدرين. راجعهما قبل الاعتماد على الإجابة.',
}

interface Props {
  data: AnswerData
  question: string
  departmentName: string
  combined: boolean
  nameOf: (departmentId: string) => string
  onHandoff: (data: AnswerData, summary: string, departmentId?: string) => Promise<void>
}

function HandoffBox({ data, question, departmentName, nameOf, onHandoff }: Props) {
  // a combined answer names the departments with nothing to offer; the person picks which one gets the question
  const targets = data.unanswered_departments
  const [target, setTarget] = useState(targets[0])
  const to = target ? nameOf(target) : departmentName
  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState(question)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!summary.trim() || busy) return
    setBusy(true); setError('')
    try {
      await onHandoff(data, summary.trim(), target)
    } catch (e) {
      setError(handoffErrorMessage(e))
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <div className="handoff">
        <p className="handoff__text">
          {data.status === 'partial'
            ? 'يمكنك إرسال سؤالك إلى موظف في قسم لم يُجب.'
            : `لم نجد إجابة في المستندات. يمكنك إرسال سؤالك إلى موظف في ${targets.length > 1 ? 'أحد الأقسام' : to}.`}
        </p>
        <button type="button" className="handoff__btn" onClick={() => setOpen(true)}>تحويل إلى موظف</button>
      </div>
    )
  }
  return (
    <div className="handoff">
      {targets.length > 1 && (
        <label className="handoff__label">
          القسم
          <select className="composer__input handoff__select" value={target} disabled={busy} onChange={(e) => setTarget(e.target.value)}>
            {targets.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}
          </select>
        </label>
      )}
      <label className="handoff__label" htmlFor={`handoff-${data.question_request_id}`}>ما الذي تريد أن يعرفه الموظف؟</label>
      <textarea
        id={`handoff-${data.question_request_id}`}
        className="composer__input"
        rows={3}
        maxLength={4000}
        value={summary}
        disabled={busy}
        onChange={(e) => setSummary(e.target.value)}
      />
      {error && <p className="handoff__error" role="alert">{error}</p>}
      <div className="handoff__row">
        <button type="button" className="handoff__btn" disabled={busy || !summary.trim()} onClick={() => void submit()}>
          {busy ? 'جارٍ الإرسال…' : 'إرسال إلى القسم'}
        </button>
        <button type="button" className="link-btn" disabled={busy} onClick={() => setOpen(false)}>إلغاء</button>
      </div>
    </div>
  )
}


/** Copies text; where the clipboard API is refused (some embedded browsers), falls back to a hidden selection. */
async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const done = document.execCommand('copy')
    area.remove()
    return done
  }
}

/** Under each answer: copies its text, and says so for a moment. */
function CopyAnswer({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    if (await writeClipboard(text)) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    }
  }
  return (
    <button type="button" className="answer__copy" data-done={copied} onClick={() => void copy()}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{copied ? <path d="M5 12l5 5 9-10" /> : <path d="M9 9h10v10H9zM5 15V5h10" />}</svg>
      <span aria-live="polite">{copied ? 'نُسخ الرد' : 'نسخ الرد'}</span>
    </button>
  )
}

/** The documents an answer came from, as chips under it; choosing one shows the passage quoted from it. */
function Sources({ data, combined, nameOf }: { data: AnswerData; combined: boolean; nameOf: (id: string) => string }) {
  const [open, setOpen] = useState<number | null>(null)
  const shown = open === null ? null : data.sources[open]
  return (
    <div className="cites">
      <h3 className="visually-hidden">المصادر</h3>
      <ul className="cites__list">
        {data.sources.map((s, i) => (
          <li key={`${s.document_id}-${s.version_number}-${i}`}>
            <button
              type="button"
              className={`cite${i === 0 ? ' cite--main' : ''}`}
              aria-expanded={open === i}
              aria-controls={`quote-${data.question_request_id}`}
              onClick={() => setOpen(open === i ? null : i)}
            >
              <span>{i === 0 ? 'المصدر: ' : ''}{combined && <><bdi>{nameOf(s.department_id)}</bdi> · </>}<bdi>{sourceLabel(s.name, s.location)}</bdi></span>
            </button>
          </li>
        ))}
      </ul>
      {shown && (
        <blockquote id={`quote-${data.question_request_id}`} className="cites__quote">
          <span className="cites__from"><bdi>{sourceLabel(shown.name, shown.location)}</bdi></span>
          {shown.quote}
        </blockquote>
      )}
    </div>
  )
}

/** A combined answer is written department by department; each part opens with a line naming its department. */
function Text({ data, nameOf }: { data: AnswerData; nameOf: (id: string) => string }) {
  const endings = [...new Set(data.sources.map((s) => `قسم ${nameOf(s.department_id)}`))]
  return (
    <p className="answer__text">
      {data.answer.split('\n').map((line, i) => {
        const clean = line.replace(/[*#]/g, '').trim()
        return endings.some((e) => clean.endsWith(e))
          ? <strong key={i} className="answer__dept">{clean}</strong>
          : <span key={i}>{line}{'\n'}</span>
      })}
    </p>
  )
}

export default function Answer(props: Props) {
  const { data, combined, nameOf } = props
  const notice = data.status === 'no_answer'
  return (
    <div className="reply">
      <article className={`answer${notice ? ' answer--notice' : ''}`}>
        {data.status === 'partial' && (
          <p className="answer__flag">إجابة جزئية: لا توجد معلومات متاحة لك في {data.unanswered_departments.map(nameOf).join('، ') || 'بعض الأقسام'}.</p>
        )}
        {NOTES[data.status] && <p className="answer__flag">{NOTES[data.status]}</p>}
        {combined ? <Text data={data} nameOf={nameOf} /> : <p className="answer__text">{data.answer}</p>}
        {data.answer_kind === 'verbatim_excerpt' && (
          <p className="answer__meta">اقتباس مباشر من المستند، دون توليد.</p>
        )}
        {data.sources.length > 0 && <Sources data={data} combined={combined} nameOf={nameOf} />}
        {!notice && <div className="answer__foot"><CopyAnswer text={data.answer} /></div>}
        {data.handoff_available && (notice || data.status === 'partial') && <HandoffBox {...props} />}
      </article>
    </div>
  )
}
