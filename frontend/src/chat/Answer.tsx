import { useState } from 'react'
import type { Answer as AnswerData } from '../api/chat'
import { handoffErrorMessage, sourceLabel } from './format'

const NOTES: Partial<Record<AnswerData['status'], string>> = {
  partial: 'إجابة جزئية: لم تتوفر معلومات من بعض الأقسام.',
  conflict: 'تعارض بين مصدرين. راجعهما قبل الاعتماد على الإجابة.',
}

interface Props {
  data: AnswerData
  question: string
  departmentName: string
  onHandoff: (data: AnswerData, summary: string) => Promise<void>
}

function HandoffBox({ data, question, departmentName, onHandoff }: Props) {
  const [open, setOpen] = useState(false)
  const [summary, setSummary] = useState(question)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    if (!summary.trim() || busy) return
    setBusy(true); setError('')
    try {
      await onHandoff(data, summary.trim())
    } catch (e) {
      setError(handoffErrorMessage(e))
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <div className="handoff">
        <p className="handoff__text">لم نجد إجابة في المستندات. يمكنك إرسال سؤالك إلى موظف في {departmentName}.</p>
        <button type="button" className="handoff__btn" onClick={() => setOpen(true)}>تحويل إلى موظف</button>
      </div>
    )
  }
  return (
    <div className="handoff">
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
function Sources({ data }: { data: AnswerData }) {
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
              {i === 0 ? 'المصدر: ' : ''}<bdi>{sourceLabel(s.name, s.location)}</bdi>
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

export default function Answer({ data, question, departmentName, onHandoff }: Props) {
  const notice = data.status === 'no_answer'
  return (
    <div className="reply">
      <article className={`answer${notice ? ' answer--notice' : ''}`}>
        {NOTES[data.status] && <p className="answer__flag">{NOTES[data.status]}</p>}
        <p className="answer__text">{data.answer}</p>
        {data.answer_kind === 'verbatim_excerpt' && (
          <p className="answer__meta">اقتباس مباشر من المستند، دون توليد.</p>
        )}
        {data.sources.length > 0 && <Sources data={data} />}
        {!notice && <div className="answer__foot"><CopyAnswer text={data.answer} /></div>}
        {notice && data.handoff_available && (
          <HandoffBox data={data} question={question} departmentName={departmentName} onHandoff={onHandoff} />
        )}
      </article>
    </div>
  )
}
