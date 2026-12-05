import { useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'

const MAX = 4000

interface Props {
  disabled: boolean
  blockedReason?: string
  onSend: (question: string) => void
  /** A line under the field: what is left today, and where answers come from. */
  note?: ReactNode
  /** Text to start with, e.g. a landing-page question the person chose not to send where the assistant suggested. */
  initialText?: string
}

export default function Composer({ disabled, blockedReason, onSend, note, initialText = '' }: Props) {
  const [text, setText] = useState(initialText)
  const field = useRef<HTMLTextAreaElement>(null)
  const blocked = disabled || Boolean(blockedReason)

  function submit(e?: FormEvent) {
    e?.preventDefault()
    const question = text.trim()
    if (!question || blocked) return
    onSend(question)
    setText('')
    if (field.current) field.current.style.height = ''
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  function grow(el: HTMLTextAreaElement) {
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }

  return (
    <form className="composer" onSubmit={submit}>
      {blockedReason && <p className="composer__blocked" role="status">{blockedReason}</p>}
      <div className="composer__row">
        <label className="visually-hidden" htmlFor="question">سؤالك</label>
        <textarea
          id="question"
          ref={field}
          className="composer__input"
          rows={1}
          maxLength={MAX}
          placeholder="اكتب سؤالك…"
          value={text}
          disabled={Boolean(blockedReason)}
          onChange={(e) => {
            setText(e.target.value)
            grow(e.target)
          }}
          onKeyDown={onKeyDown}
        />
        <button className="composer__send" type="submit" disabled={blocked || !text.trim()} aria-label="إرسال">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
        </button>
      </div>
      {note && <p className="composer__hint">{note}</p>}
    </form>
  )
}
