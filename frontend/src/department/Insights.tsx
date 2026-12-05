import { useState } from 'react'
import { departmentInsights, type Insights as Data } from '../api/department'
import { fmtNumber, fmtWhen, sourceName } from '../chat/format'
import { useLoad } from '../ui/hooks'
import { Block, Panel, Status } from '../ui/kit'

const PERIODS = [
  { days: 7, label: '٧ أيام' },
  { days: 30, label: '٣٠ يومًا' },
  { days: 90, label: '٩٠ يومًا' },
]

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
const dayLabel = new Intl.DateTimeFormat('ar-SA-u-nu-arab-ca-gregory', { day: 'numeric', month: 'short' })

/** Every day of the period, oldest first, with zero where nobody asked. */
function fillDays(data: Data) {
  const counts = new Map(data.daily.map((d) => [d.day, d.count]))
  const days: { day: string; count: number }[] = []
  const today = new Date()
  for (let i = data.days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i))
    const key = d.toISOString().slice(0, 10)
    days.push({ day: key, count: counts.get(key) ?? 0 })
  }
  return days
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="in-tile">
      <span className="in-tile__label">{label}</span>
      <span className="in-tile__value">{value}</span>
      {note && <span className="in-tile__note">{note}</span>}
    </div>
  )
}

function Trend({ data }: { data: Data }) {
  const days = fillDays(data)
  const max = Math.max(1, ...days.map((d) => d.count))
  return (
    <figure className="in-trend" aria-label="عدد الأسئلة في كل يوم">
      <div className="in-trend__bars">
        {days.map((d) => (
          <span key={d.day} className="in-trend__bar" title={`${dayLabel.format(new Date(d.day))}: ${fmtNumber(d.count)} سؤال`}>
            <span style={{ height: `${d.count ? Math.max(6, (d.count / max) * 100) : 0}%` }} />
          </span>
        ))}
      </div>
      <figcaption className="in-trend__axis">
        <span>{dayLabel.format(new Date(days[0].day))}</span>
        <span>اليوم</span>
      </figcaption>
    </figure>
  )
}

export default function Insights({ departmentId }: { departmentId: string }) {
  const [days, setDays] = useState(30)
  const page = useLoad(() => departmentInsights(departmentId, days), `${departmentId}:${days}`)
  const data = page.data

  const period = (
    <div className="in-period" role="group" aria-label="المدة">
      {PERIODS.map((p) => (
        <button key={p.days} type="button" className="in-period__btn" aria-pressed={days === p.days} onClick={() => setDays(p.days)}>
          {p.label}
        </button>
      ))}
    </div>
  )

  return (
    <Panel title="تحليلات القسم" actions={period}>
      <p className="ad-note">أرقام مجمّعة للقسم كله، ولا تظهر أسماء من سألوا.</p>
      <Status loading={page.loading && !data} error={page.error} />
      {data && (
        <>
          <div className="in-tiles">
            <Tile label="الأسئلة" value={fmtNumber(data.questions)} note={`آخر ${PERIODS.find((p) => p.days === data.days)?.label ?? `${fmtNumber(data.days)} يوم`}`} />
            <Tile label="وجدت جوابًا" value={`${fmtNumber(pct(data.answered, data.questions))}٪`}
              note={`${fmtNumber(data.answered)} من ${fmtNumber(data.questions)}`} />
            <Tile label="نسبة الاستخدام" value={`${fmtNumber(pct(data.askers, data.members))}٪`}
              note={`${fmtNumber(data.askers)} من ${fmtNumber(data.members)} موظف استخدموا المنصة`} />
          </div>

          <Block title="الأسئلة يومًا بيوم">
            {data.questions === 0 ? <p className="ad-state">لا أسئلة في هذه المدة.</p> : <Trend data={data} />}
          </Block>

          <Block title="أسئلة لم تجد جوابًا">
            <p className="ad-note">تدلّك على ما ينقص مستندات القسم. أحدث ٢٠ سؤالًا.</p>
            {data.recent_unanswered.length === 0 ? <p className="ad-state">كل الأسئلة وجدت جوابًا في هذه المدة.</p> : (
              <ul className="in-list">
                {data.recent_unanswered.map((q, i) => (
                  <li key={i} className="in-list__row">
                    <span className="in-list__text">{q.question}</span>
                    <span className="in-list__meta">{fmtWhen(q.asked_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Block>

          <Block title="أكثر المستندات استخدامًا في الإجابات">
            {data.top_documents.length === 0 ? <p className="ad-state">لم يُستشهد بأي مستند في هذه المدة.</p> : (
              <ul className="in-list">
                {data.top_documents.map((d) => (
                  <li key={d.document_id} className="in-list__row in-list__row--bar">
                    <span className="in-list__text">{sourceName(d.name)}</span>
                    <span className="in-list__meta">{fmtNumber(d.uses)} إجابة</span>
                    <span className="in-list__bar" aria-hidden="true">
                      <span style={{ width: `${(d.uses / data.top_documents[0].uses) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </>
      )}
    </Panel>
  )
}
