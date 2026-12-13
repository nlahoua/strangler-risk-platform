import { KeyboardEvent, useMemo } from 'react'
import { textWidth, useWidth } from '../charts'
import { NAVY, onFill } from '../theme'

/**
 * Shared radar for the technology radar and the regulatory radar: four quadrants (top right, bottom right, bottom
 * left, top left), four rings from the inside out, one numbered dot per entry.
 *
 * - Deterministic layout (no random numbers): spread evenly over the angle per quadrant × ring; if space is short, in
 *   several rows with a minimum radial distance - dots (including their progress arc) never touch.
 * - Optional progress arc (progress 0..1) around the dot, e.g. implementation level L01.
 * - Keyboard: every dot is a button (Tab; Enter/Space selects; visible focus ring); hover and focus report
 *   the entry via onHover so that the detail panel follows along.
 */

export interface RadarItem {
  nr: number
  quadrant: string
  ring: string
  /** Fill color of the dot (its meaning is always also given as text in the legend and the detail panel) */
  color: string
  /** Tooltip (SVG title) */
  title: string
  /** Descriptive label for screen readers */
  ariaLabel: string
  /** Progress 0..1 as an arc around the dot (only with showProgress) */
  progress?: number | null
}
export interface RadarQuadrant { id: string; label: string; short?: string; color?: string }
export interface RadarRing { id: string; label: string }

/** Start angle per quadrant in screen coordinates (y pointing down): top right, bottom right, bottom left, top left. */
const QSTART = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]
const RING_FILL = ['#dde4ee', '#e7ecf3', '#eff2f7', '#f6f8fa']
const HOLE = 0.12

/** Distributes n dots over rows of limited capacity (outer rows preferred). */
export function distribute(n: number, caps: number[]): number[] {
  const total = caps.reduce((a, c) => a + c, 0)
  if (total <= n) return caps.map((c, i) => (i === caps.length - 1 ? c + n - total : c))
  const counts = caps.map((c) => Math.floor((n * c) / total))
  let rest = n - counts.reduce((a, c) => a + c, 0)
  const order = caps.map((_, i) => i).sort((a, b) => caps[b] - counts[b] - (caps[a] - counts[a]) || b - a)
  for (const i of order) {
    if (!rest) break
    if (counts[i] < caps[i]) { counts[i] += 1; rest -= 1 }
  }
  return counts
}

/**
 * Position of all dots. outer = outer radius of a dot including its arc; ringR = outer radius per ring as a share of R.
 * Spacing: along the arc ≥ 2·outer + 4, between rows ≥ 2·outer + 3, to ring borders outer + 3, to the axes
 * outer + 10 (that is where the ring labels sit).
 */
export function layout(items: RadarItem[], quadrants: RadarQuadrant[], rings: RadarRing[], R: number, outer: number,
  ringR: number[]): Map<number, { x: number; y: number }> {
  const pos = new Map<number, { x: number; y: number }>()
  const gap = 2 * outer + 4
  const rowGap = 2 * outer + 3
  const padRing = outer + 3
  const padAxis = outer + 10
  const bounds = (r: number) => {
    const ap = Math.asin(Math.min(0.95, padAxis / r))
    return [ap, Math.PI / 2 - ap]
  }
  const cap = (r: number, g = gap) => {
    const [a0, a1] = bounds(r)
    return Math.max(1, Math.floor(Math.max(0, a1 - a0) * r / g))
  }
  quadrants.forEach((q, qi) => {
    rings.forEach((ring, ri) => {
      const cell = items.filter((b) => b.quadrant === q.id && b.ring === ring.id).sort((a, b) => a.nr - b.nr)
      if (!cell.length) return
      const rIn = ri === 0 ? R * HOLE : R * ringR[ri - 1]
      const rOut = R * ringR[ri]
      const lo = rIn + padRing
      const hi = rOut - padRing
      const kMax = hi > lo ? Math.floor((hi - lo) / rowGap) + 1 : 1
      const rows = (k: number) => (k === 1 ? [hi > lo ? (lo + hi) / 2 : (rIn + rOut) / 2] : Array.from({ length: k }, (_, i) => lo + (i * (hi - lo)) / (k - 1)))
      let radii = rows(1)
      let caps = radii.map((r) => cap(r))
      for (let k = 2; k <= kMax && caps.reduce((a, c) => a + c, 0) < cell.length; k++) {
        radii = rows(k)
        caps = radii.map((r) => cap(r))
      }
      // Emergency: reduce the arc spacing to the minimum instead of stacking dots on top of each other
      if (caps.reduce((a, c) => a + c, 0) < cell.length) caps = radii.map((r) => cap(r, 2 * outer + 1))
      const counts = distribute(cell.length, caps)
      let idx = 0
      radii.forEach((r, k) => {
        const n = counts[k]
        const [b0, b1] = bounds(r)
        const a0 = QSTART[qi] + b0
        const a1 = QSTART[qi] + Math.max(b0, b1)
        for (let j = 0; j < n; j++) {
          const a = a0 + ((j + 0.5) / n) * (a1 - a0)
          pos.set(cell[idx].nr, { x: r * Math.cos(a), y: r * Math.sin(a) })
          idx += 1
        }
      })
    })
  })
  return pos
}

export default function RadarPlot({ items, quadrants, rings, ringRadii = [0.42, 0.64, 0.83, 1], active, isVisible, onHover, onSelect, ariaLabel, showProgress = false }: {
  items: RadarItem[]
  /** exactly four, in the order top right, bottom right, bottom left, top left */
  quadrants: RadarQuadrant[]
  /** exactly four, from the inside out */
  rings: RadarRing[]
  ringRadii?: number[]
  active: number | null
  isVisible: (nr: number) => boolean
  onHover: (nr: number | null) => void
  onSelect: (nr: number) => void
  ariaLabel: string
  showProgress?: boolean
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const size = Math.max(0, w)
  const M = 24
  const R = size / 2 - M
  const br = Math.max(8, Math.min(11.5, size / 56))
  const arcR = br + 3.4
  const outer = showProgress ? arcR + 1.6 : br
  const pos = useMemo(() => (R > 0 ? layout(items, quadrants, rings, R, outer, ringRadii) : new Map()),
    [items, quadrants, rings, R, outer, ringRadii])
  const c = size / 2
  const C = 2 * Math.PI * arcR
  // Quadrant labels: full name if both labels of a row fit side by side, otherwise the short form
  const label = (q: RadarQuadrant, other: RadarQuadrant) => {
    const full = textWidth(q.label, 12.5, true) + textWidth(other.label, 12.5, true) + (q.color ? 34 : 16) <= size
    return full ? q.label : q.short ?? q.label
  }
  const keys = (nr: number) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(nr) }
  }

  return (
    <div className="s-radar" ref={ref} style={{ aspectRatio: '1 / 1' }}>
      {size > 0 && (
        <svg width={size} height={size} role="group" aria-label={ariaLabel} onPointerLeave={() => onHover(null)}>
          <g transform={`translate(${c},${c})`}>
            {[...rings].reverse().map((ring) => {
              const i = rings.indexOf(ring)
              return <circle key={ring.id} r={R * ringRadii[i]} fill={RING_FILL[i]} stroke="#fff" strokeWidth={2} aria-hidden="true" />
            })}
            <line x1={-R} x2={R} y1={0} y2={0} stroke="#fff" strokeWidth={3} aria-hidden="true" />
            <line x1={0} x2={0} y1={-R} y2={R} stroke="#fff" strokeWidth={3} aria-hidden="true" />
            {rings.map((ring, i) => {
              const rIn = i === 0 ? 0 : R * ringRadii[i - 1]
              const mid = (rIn + R * ringRadii[i]) / 2
              const side = i % 2 === 0 ? 1 : -1
              const tw = textWidth(ring.label, 11, true) + 10
              return (
                <g key={ring.id} transform={`translate(${side * mid},0)`} aria-hidden="true">
                  <rect x={-tw / 2} y={-8} width={tw} height={16} rx={3} fill="#fff" />
                  <text y={4} textAnchor="middle" className="s-ring-label" style={{ textTransform: 'none', letterSpacing: '.02em' }}>{ring.label}</text>
                </g>
              )
            })}
            {items.map((b) => {
              const p = pos.get(b.nr)
              if (!p) return null
              const on = isVisible(b.nr)
              const hi = b.nr === active
              const prog = Math.max(0, Math.min(1, b.progress ?? 0))
              return (
                <g key={b.nr} className="s-blip" transform={`translate(${p.x},${p.y})`} opacity={on ? 1 : 0.16}
                  tabIndex={on ? 0 : -1} role="button" aria-label={b.ariaLabel} aria-pressed={hi}
                  onPointerEnter={() => onHover(b.nr)} onFocus={() => onHover(b.nr)} onBlur={() => onHover(null)}
                  onClick={() => onSelect(b.nr)} onKeyDown={keys(b.nr)}>
                  <title>{b.title}</title>
                  {/* Focus and selection rings stay within the minimum spacing (outer + 3 ≤ half the spacing + the neighbor's margin) */}
                  <circle className="s-blip-focus" r={outer + 2} fill="none" stroke={NAVY} strokeWidth={2} strokeDasharray="3 2" />
                  {hi && <circle r={outer + 2} fill="none" stroke={NAVY} strokeWidth={2} />}
                  {showProgress && (
                    <>
                      <circle r={arcR} fill="#fff" stroke="#c3ccd8" strokeWidth={2.6} />
                      {prog > 0 && (
                        <circle r={arcR} fill="none" stroke={NAVY} strokeWidth={2.6} strokeLinecap={prog < 1 ? 'butt' : undefined}
                          strokeDasharray={`${prog * C} ${C}`} transform="rotate(-90)" />
                      )}
                    </>
                  )}
                  <circle r={br} fill={b.color} stroke="#fff" strokeWidth={showProgress ? 1 : 2} />
                  <text y={br * 0.38} textAnchor="middle" fontSize={br * 0.98} fontWeight={700} fill={onFill(b.color)}>{b.nr}</text>
                </g>
              )
            })}
          </g>
          {quadrants.map((q, qi) => {
            const right = qi === 0 || qi === 1
            const top = qi === 0 || qi === 3
            const partner = quadrants[right ? (top ? 3 : 2) : (top ? 0 : 1)]
            const text = label(q, partner)
            const tw = textWidth(text, 12.5, true)
            const x = right ? size - 2 : 2
            const y = top ? 13 : size - 5
            return (
              <g key={q.id} aria-hidden="true">
                {q.color && <circle cx={right ? x - tw - 9 : x + 5} cy={y - 4} r={5} fill={q.color} />}
                <text x={right ? x : x + (q.color ? 14 : 0)} y={y} textAnchor={right ? 'end' : 'start'} className="s-quad-label">
                  <title>{q.label}</title>{text}
                </text>
              </g>
            )
          })}
        </svg>
      )}
    </div>
  )
}
