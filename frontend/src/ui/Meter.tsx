import { fmtNumber } from '../chat/format'
import './Meter.css'

/**
 * How much of an allowance is used, as a line that fills as questions are spent. The total is what is used
 * plus what is left, since the server reports those two.
 */
export default function Meter({ label, used, left, compact = false }: {
  label: string
  used: number | null | undefined
  left: number | null | undefined
  compact?: boolean
}) {
  if (used == null || left == null) return null
  const total = used + left
  if (total <= 0) return null
  const share = Math.min(1, used / total)
  const percent = Math.round(share * 100)
  const tone = left === 0 ? 'empty' : share >= 0.8 ? 'low' : 'ok'
  return (
    <div className={`meter meter--${tone}${compact ? ' meter--compact' : ''}`}>
      <div className="meter__top">
        <span className="meter__label">{label}</span>
        <span className="meter__count">{fmtNumber(used)} <span aria-hidden="true">/</span> {fmtNumber(total)}</span>
      </div>
      <div
        className="meter__track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={used}
        aria-valuetext={`${fmtNumber(used)} من ${fmtNumber(total)}`}
      >
        <div className="meter__fill" style={{ width: `${percent}%` }} />
      </div>
      {!compact && <span className="meter__note">{fmtNumber(percent)}٪ مستخدم · المتبقي {fmtNumber(left)}</span>}
    </div>
  )
}
