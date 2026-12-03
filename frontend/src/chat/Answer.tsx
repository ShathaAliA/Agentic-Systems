import { useState } from 'react'
import type { Answer as AnswerData } from '../api/chat'
import { handoffErrorMessage, locationLabel } from './format'
import { useVote, type Vote } from './local'

const NOTES: Partial<Record<AnswerData['status'], string>> = {
  partial: 'إجابة جزئية: لم تتوفر معلومات من بعض الأقسام.',
  conflict: 'تعارض بين مصدرين. راجعهما قبل الاعتماد على الإجابة.',
}

interface Props {
  data: AnswerData
  question: string
  departmentName: string
  onHandoff: (data: AnswerData, summary: string) => Promise<void>
  onLike?: (conversationId: string) => void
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

const UP = 'M7 11v9H4v-9h3zM7 11l4-7a2 2 0 0 1 3 1.7V10h5a2 2 0 0 1 2 2.3l-1.2 6A2 2 0 0 1 17.8 20H7'
const DOWN = 'M7 13V4H4v9h3zM7 13l4 7a2 2 0 0 0 3-1.7V14h5a2 2 0 0 0 2-2.3l-1.2-6A2 2 0 0 0 17.8 4H7'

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

/** Beside each answer: the assistant's mark and a small floating bar with the rating, kept on this device. */
function Actions({ data, onLike }: { data: AnswerData; onLike?: (conversationId: string) => void }) {
  const { vote, choose } = useVote(data.question_request_id)
  function rate(v: Vote) {
    // a helpful answer also stars its conversation, so it is easy to find again under Favourites
    if (choose(v) === 'up') onLike?.(data.conversation_id)
  }
  return (
    <div className="reply__aside">
      <span className="reply__mark" aria-hidden="true">
        <svg viewBox="0 0 20 20"><circle cx="10" cy="3" r="2" /><circle cx="10" cy="17" r="2" /><circle cx="3" cy="10" r="2" /><circle cx="17" cy="10" r="2" /><circle className="reply__core" cx="10" cy="10" r="2.4" /></svg>
      </span>
      <div className="reply__tools" role="toolbar" aria-label="إجراءات الإجابة">
        <button type="button" className="reply__tool reply__tool--up" aria-pressed={vote === 'up'} onClick={() => rate('up')} aria-label="إجابة مفيدة" title="مفيدة">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={UP} /></svg>
        </button>
        <button type="button" className="reply__tool reply__tool--down" aria-pressed={vote === 'down'} onClick={() => rate('down')} aria-label="إجابة غير مفيدة" title="غير مفيدة">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={DOWN} /></svg>
        </button>
      </div>
    </div>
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
              {i === 0 ? 'المصدر: ' : ''}{s.name} · {locationLabel(s.location)}
            </button>
          </li>
        ))}
      </ul>
      {shown && (
        <blockquote id={`quote-${data.question_request_id}`} className="cites__quote">
          <span className="cites__from">{shown.name} · {locationLabel(shown.location)}</span>
          {shown.quote}
        </blockquote>
      )}
    </div>
  )
}

export default function Answer({ data, question, departmentName, onHandoff, onLike }: Props) {
  const notice = data.status === 'no_answer'
  return (
    <div className="reply">
      {!notice && <Actions data={data} onLike={onLike} />}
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
