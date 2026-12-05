import { fmtNumber } from '../chat/format'
import './charts.css'

/** Four equal whole-number steps, as small as will hold the largest value. */
function axis(max: number): { top: number; ticks: number[] } {
  const wanted = Math.max(max, 1) / 4
  const steps = [1, 10, 100, 1000, 10000].flatMap((p) => [1, 2, 3, 4, 5, 6, 8].map((m) => m * p))
  const step = steps.find((s) => s >= wanted) ?? Math.ceil(wanted)
  return { top: step * 4, ticks: [0, 1, 2, 3, 4].map((i) => i * step) }
}

export interface Bar { key: string; label: string; value: number; tip: string }

/** Columns over time. Time runs left to right whatever the page direction; the tip names the day and its count. */
export function BarChart({ bars, label }: { bars: Bar[]; label: string }) {
  const { top, ticks } = axis(Math.max(0, ...bars.map((b) => b.value)))
  const every = Math.max(1, Math.ceil(bars.length / 7))
  return (
    <div className="chart" role="group" aria-label={label}>
      <div className="chart__y" aria-hidden="true">
        {[...ticks].reverse().map((t) => <span key={t}>{fmtNumber(t)}</span>)}
      </div>
      <div className="chart__plot">
        <div className="chart__grid" aria-hidden="true">{ticks.map((t) => <i key={t} />)}</div>
        <div className="chart__bars">
          {bars.map((b) => (
            <div key={b.key} className="chart__col" tabIndex={0} data-tip={b.tip} aria-label={b.tip}>
              {b.value > 0 && <div className="chart__bar" style={{ height: `${(b.value / top) * 100}%` }} />}
            </div>
          ))}
        </div>
      </div>
      <div className="chart__x" aria-hidden="true">
        {bars.map((b, i) => <span key={b.key}>{(bars.length - 1 - i) % every === 0 ? b.label : ''}</span>)}
      </div>
    </div>
  )
}

export interface Row { id: string; label: string; value: number; note?: string }

/** A ranked list whose thin bar is the row's share of the largest. */
export function BarList({ rows, empty }: { rows: Row[]; empty: string }) {
  if (rows.length === 0) return <p className="chart__empty">{empty}</p>
  const max = Math.max(...rows.map((r) => r.value))
  return (
    <ul className="barlist">
      {rows.map((r, i) => (
        <li key={r.id}>
          <div className="barlist__top">
            <span className="barlist__label">{r.label}</span>
            <span className="barlist__value">{fmtNumber(r.value)}{r.note && <small>{r.note}</small>}</span>
          </div>
          <div className="barlist__track"><div className={`barlist__fill${i === 0 ? ' barlist__fill--lead' : ''}`} style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}

export interface Part { key: string; label: string; value: number; tone: 'strong' | 'mid' | 'soft' }

/** One bar split into parts, two pixels apart, with its legend above. */
export function Segments({ parts, empty, format = fmtNumber }: { parts: Part[]; empty: string; format?: (n: number) => string }) {
  const total = parts.reduce((a, p) => a + p.value, 0)
  if (total === 0) return <p className="chart__empty">{empty}</p>
  return (
    <div className="segments">
      <ul className="segments__legend">
        {parts.map((p) => (
          <li key={p.key}><i className={`segments__dot segments__dot--${p.tone}`} />{p.label} <strong>{format(p.value)}</strong></li>
        ))}
      </ul>
      <div className="segments__bar" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join('، ')}>
        {parts.filter((p) => p.value > 0).map((p) => <div key={p.key} className={`segments__part segments__part--${p.tone}`} style={{ flexGrow: p.value }} />)}
      </div>
    </div>
  )
}

/**
 * One series over time: a 2px line in straight segments over a fill that fades to nothing, four even
 * gridlines, a y scale that starts at zero. Hovering or focusing a day shows a crosshair, a dot and the
 * day's tip. Time runs left to right whatever the page direction.
 */
export function AreaChart({ points, label }: { points: Bar[]; label: string }) {
  const { top, ticks } = axis(Math.max(0, ...points.map((p) => p.value)))
  const n = points.length
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100)
  const y = (v: number) => 100 - (v / top) * 100
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(3)},${y(p.value).toFixed(3)}`).join(' ')
  const area = `${line} L100,100 L0,100 Z`
  const every = Math.max(1, Math.ceil(n / 7))
  const id = `area-${label.length}-${n}`
  return (
    <div className="chart chart--area" role="group" aria-label={label}>
      <div className="chart__y" aria-hidden="true">
        {[...ticks].reverse().map((t) => <span key={t}>{fmtNumber(t)}</span>)}
      </div>
      <div className="chart__plot">
        <div className="chart__grid" aria-hidden="true">{ticks.map((t) => <i key={t} />)}</div>
        <svg className="area__svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-ink)" stopOpacity="0.16" />
              <stop offset="100%" stopColor="var(--chart-ink)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${id})`} />
          <path d={line} className="area__line" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="area__hits">
          {points.map((p, i) => (
            <div key={p.key} className="area__hit" tabIndex={0} aria-label={p.tip} data-tip={p.tip}
              style={{ ['--x' as string]: `${x(i)}%`, ['--y' as string]: `${y(p.value)}%` }}>
              <i className="area__cross" /><i className="area__dot" />
            </div>
          ))}
        </div>
      </div>
      <div className="chart__x" aria-hidden="true">
        {points.map((p, i) => <span key={p.key}>{(n - 1 - i) % every === 0 ? p.label : ''}</span>)}
      </div>
    </div>
  )
}

/** How much of a whole is used, as a thin half ring; anything past the whole runs on in the warning colour. */
export function Gauge({ share, value, label }: { share: number; value: string; label: string }) {
  const used = Math.min(Math.max(share, 0), 1) * 100
  const over = share > 1
  return (
    <div className="gauge" role="img" aria-label={`${label}: ${value}`}>
      <svg viewBox="0 0 200 112" aria-hidden="true">
        <path className="gauge__track" d="M14,100 A86,86 0 0 1 186,100" pathLength={100} />
        <path className={`gauge__fill${over ? ' gauge__fill--over' : ''}`} d="M14,100 A86,86 0 0 1 186,100" pathLength={100}
          style={{ strokeDasharray: `${used} 101`, opacity: used >= 0.5 ? 1 : 0 }} />
      </svg>
      <div className="gauge__text">
        <strong className="gauge__value">{value}</strong>
        <span className="gauge__label">{label}</span>
      </div>
    </div>
  )
}

/** A change against the equal stretch before it. Colour says good or bad, not up or down. */
export function Delta({ now, before, better }: { now: number; before: number; better: 'up' | 'down' }) {
  if (now === 0 && before === 0) return <span className="delta delta--flat">—</span>
  if (before === 0) return <span className="delta delta--flat">جديد</span>
  const change = Math.round(((now - before) / before) * 1000) / 10
  if (change === 0) return <span className="delta delta--flat">0٪</span>
  const good = (change > 0) === (better === 'up')
  return (
    <span className={`delta ${good ? 'delta--good' : 'delta--bad'}`}>
      <span aria-hidden="true">{change > 0 ? '↑' : '↓'}</span> {fmtNumber(Math.abs(change))}٪
    </span>
  )
}
