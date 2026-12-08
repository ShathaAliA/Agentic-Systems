import { useEffect, useRef, type ReactNode } from 'react'
import type { Answer as AnswerData } from '../api/chat'
import Answer from './Answer'

export interface Turn {
  key: string
  question: string
  state: 'pending' | 'done' | 'error' | 'unavailable'
  response?: AnswerData
  error?: string
  note?: string
}

interface Props {
  turns: Turn[]
  loading: boolean
  departmentName: string
  /** True while the conversation asks several departments at once. */
  combined: boolean
  nameOf: (departmentId: string) => string
  onRetry: (key: string) => void
  onHandoff: (data: AnswerData, summary: string, departmentId?: string) => Promise<void>
  /** The question box, shown between the title and the note while the conversation is empty. */
  composer: ReactNode
}

export default function Thread({ turns, loading, departmentName, combined, nameOf, onRetry, onHandoff, composer }: Props) {
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [turns])

  if (loading) return <div className="thread thread--empty" role="status">جارٍ تحميل المحادثة…</div>

  if (turns.length === 0) {
    return (
      <div className="thread thread--empty">
        <h2 className="empty__title">اكتب سؤالك، ويجيك رد فوري!</h2>
        {composer}
        <p className="empty__text">إجابة سريعة بمصدرها</p>
      </div>
    )
  }

  return (
    <div className="thread" aria-live="polite">
      {turns.map((t) => (
        <section key={t.key} className="turn">
          <p className="bubble">{t.question}</p>
          {t.state === 'pending' && <p className="pending" role="status">{combined ? 'جارٍ البحث في مستندات الأقسام…' : 'جارٍ البحث في مستندات القسم…'}</p>}
          {t.state === 'done' && t.response && <Answer data={t.response} question={t.question} departmentName={departmentName} combined={combined} nameOf={nameOf} onHandoff={onHandoff} />}
          {t.state === 'unavailable' && <p className="turn__note">{t.note}</p>}
          {t.state === 'error' && (
            <div className="turn__error" role="alert">
              <span>{t.error}</span>
              <button type="button" className="link-btn" onClick={() => onRetry(t.key)}>إعادة المحاولة</button>
            </div>
          )}
        </section>
      ))}
      <div ref={end} />
    </div>
  )
}
