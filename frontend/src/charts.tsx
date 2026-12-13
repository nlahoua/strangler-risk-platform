import {
  CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode, RefObject,
  useLayoutEffect, useRef, useState,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { num, pct } from './format'
import { BLUE_RAMP, ENTITY, HAIR, INK, INK_2, MUTED, NAVY, STATUS, STATUS_TINT, TONE_COLOR, Tone, onFill } from './theme'

/**
 * Chart building blocks, hand-built in React + SVG/HTML (no library). Shared rules:
 * - The title states the finding (ChartCard.title), the subtitle the measure and unit, the source as .hint below.
 * - Every chart has an accessible name (ariaLabel → role="img"), a hover tooltip with the exact value and is
 *   keyboard-operable: Tab focuses the chart, arrow keys move through the values, Esc closes, Enter follows links.
 * - Responsive: the SVG is drawn at the measured container width (ResizeObserver), the font size stays the same.
 * - Data as a table via ChartCard.table (<details> "Daten als Tabelle").
 * - Colors from theme.ts; text always in text colors, never in a series color.
 */

/* =============================================================== Helpers */

/** Measures the width of an element (ResizeObserver). Returns [ref, width in px]; 0 before the first measurement. */
export function useWidth<E extends HTMLElement = HTMLDivElement>(): [RefObject<E>, number] {
  const ref = useRef<E>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    setW(Math.floor(el.getBoundingClientRect().width))
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const cw = Math.floor(entries[0].contentRect.width)
      setW((p) => (p === cw ? p : cw))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

let measureCtx: CanvasRenderingContext2D | null | undefined
/** Text width in px (Arial) - for margins, labels and checking whether a label fits into a bar. */
export function textWidth(s: string, size = 12, bold = false): number {
  if (measureCtx === undefined) {
    try { measureCtx = document.createElement('canvas').getContext('2d') } catch { measureCtx = null }
  }
  if (!measureCtx) return s.length * size * 0.56
  measureCtx.font = `${bold ? 'bold ' : ''}${size}px Arial, "Helvetica Neue", Helvetica, sans-serif`
  return measureCtx.measureText(s).width
}

/** "Nice" step size (1, 2, 2.5, 5 × 10ⁿ) for about count intervals. */
export function niceStep(span: number, count = 5): number {
  const raw = Math.abs(span) / Math.max(1, count) || 1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const f = raw / mag
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag
}

/** Axis ticks with round values that enclose [min, max]: niceTicks(0, 0.46, 5) → [0, 0.1, ..., 0.5]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  let lo = Math.min(min, max), hi = Math.max(min, max)
  if (hi === lo) { hi = lo === 0 ? 1 : lo + Math.abs(lo) * 0.5; lo = Math.min(lo, 0) }
  const step = niceStep(hi - lo, count)
  const start = Math.floor(lo / step + 1e-9) * step
  const end = Math.ceil(hi / step - 1e-9) * step
  const ticks: number[] = []
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toFixed(10)))
  return ticks
}

const BLUE = ENTITY.container
const GRID = HAIR
const AXIS = '#c9c8c1'
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/* =============================================================== Tooltip & keyboard */

/** One row in the tooltip: value (bold) first, then the label; color draws a short key. */
export interface TipRow { label: string; value: string; color?: string; mark?: 'line' | 'rect' | 'dot' | 'tick' }
/** Content of a tooltip. */
export interface TipContent { title?: string; rows: TipRow[]; note?: string }

/**
 * Tooltip, absolutely positioned in the nearest position:relative container: x/y = anchor in px relative to that
 * container; appears above it (below if space is short) and stays horizontally inside the container. Also usable for
 * custom charts (container with className="chart-wrap" or style={{ position: 'relative' }}).
 */
export function Tooltip({ x, y, content }: { x: number; y: number; content: TipContent }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const parent = el.offsetParent as HTMLElement | null
    const pw = parent ? parent.clientWidth : window.innerWidth
    const w = el.offsetWidth, h = el.offsetHeight
    const left = clamp(x - w / 2, -4, Math.max(-4, pw - w + 4))
    let top = y - h - 10
    if (top < -24) top = y + 16
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }))
  }, [x, y, content])
  return (
    <div ref={ref} className="tip" aria-hidden="true"
      style={{ left: pos?.left ?? x, top: pos?.top ?? y, visibility: pos ? 'visible' : 'hidden' }}>
      {content.title && <div className="tip-title">{content.title}</div>}
      {content.rows.map((r, i) => (
        <div className="tip-row" key={i}>
          {r.color ? <i className={`tip-key ${r.mark ?? 'line'}`} style={{ background: r.color }} /> : <i className="tip-key none" />}
          <strong>{r.value}</strong>
          <span>{r.label}</span>
        </div>
      ))}
      {content.note && <div className="tip-note">{content.note}</div>}
    </div>
  )
}

/** Active value of a chart: via pointer or keyboard (arrows, Home/End, Esc, Enter). */
function useActive(count: number, onEnter?: (i: number) => void) {
  const [active, setActive] = useState<number | null>(null)
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (!count) return
    const k = e.key
    if (k === 'ArrowRight' || k === 'ArrowDown') { e.preventDefault(); setActive((a) => (a === null ? 0 : Math.min(count - 1, a + 1))) }
    else if (k === 'ArrowLeft' || k === 'ArrowUp') { e.preventDefault(); setActive((a) => (a === null ? 0 : Math.max(0, a - 1))) }
    else if (k === 'Home') { e.preventDefault(); setActive(0) }
    else if (k === 'End') { e.preventDefault(); setActive(count - 1) }
    else if (k === 'Escape') setActive(null)
    else if (k === 'Enter' && active !== null && onEnter) onEnter(active)
  }
  const focusProps = {
    tabIndex: 0,
    onKeyDown,
    onFocus: () => setActive((a) => a ?? 0),
    onBlur: () => setActive(null),
  }
  return { active, setActive, focusProps }
}

/** Position of an element relative to a container (for tooltip anchors in HTML charts). */
function relRect(el: Element | null | undefined, wrap: Element | null) {
  if (!el || !wrap) return null
  const a = el.getBoundingClientRect(), b = wrap.getBoundingClientRect()
  return { left: a.left - b.left, top: a.top - b.top, width: a.width, height: a.height }
}

/* =============================================================== Frame: ChartCard & Legend */

/** Legend entry. shape: rect (bar/area), line (line), dot/ring (point), tick (marker), dash (threshold). */
export interface LegendItem { label: string; color: string; shape?: 'rect' | 'line' | 'dot' | 'ring' | 'tick' | 'dash' }

/** Legend (color key + text in text color). Charts with ≥ 2 series draw their legend themselves. */
export function Legend({ items }: { items: LegendItem[] }) {
  if (!items.length) return null
  return (
    <ul className="chart-legend">
      {items.map((it) => {
        const shape = it.shape ?? 'rect'
        const style: CSSProperties = shape === 'ring' || shape === 'dash' ? { borderColor: it.color } : { background: it.color }
        return <li key={it.label}><i className={`lk lk-${shape}`} style={style} aria-hidden="true" />{it.label}</li>
      })}
    </ul>
  )
}

/** Data of a chart as a table. Columns after the first one are right-aligned by default. */
export interface TableSpec { head: string[]; rows: (string | number)[][]; align?: ('left' | 'right')[] }

/** Simple data table (used by ChartCard inside <details>). */
export function SpecTable({ table }: { table: TableSpec }) {
  const al = (i: number) => table.align?.[i] ?? (i === 0 ? 'left' : 'right')
  return (
    <div className="scroll-x">
      <table className="data-table">
        <thead><tr>{table.head.map((h, i) => <th key={i} scope="col" className={al(i) === 'right' ? 'num' : undefined}>{h}</th>)}</tr></thead>
        <tbody>
          {table.rows.map((r, ri) => (
            <tr key={ri}>{r.map((c, i) => (i === 0
              ? <th key={i} scope="row">{c}</th>
              : <td key={i} className={al(i) === 'right' ? 'num' : undefined}>{c}</td>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Frame for a chart: the finding as title (h3), subtitle with measure/unit, optional legend, the chart,
 * a source/assumption line and the data as a table (<details>). plain = without the tinted card surface.
 */
export function ChartCard({ title, subtitle, legend, table, source, children, id, plain = false }: {
  title: ReactNode; subtitle?: ReactNode; legend?: LegendItem[]; table?: TableSpec; source?: ReactNode
  children: ReactNode; id?: string; plain?: boolean
}) {
  return (
    <figure className={plain ? 'chart-card plain' : 'chart-card card'} id={id}>
      <figcaption>
        <h3 className="chart-title">{title}</h3>
        {subtitle && <p className="chart-sub">{subtitle}</p>}
      </figcaption>
      {legend && <Legend items={legend} />}
      <div className="chart-body">{children}</div>
      {source && <p className="hint chart-source">{source}</p>}
      {table && (
        <details className="chart-data">
          <summary>Daten als Tabelle</summary>
          <SpecTable table={table} />
        </details>
      )}
    </figure>
  )
}

/* =============================================================== BarList */

/** One bar of the BarList. status colors the bar in the status color and shows the text next to it. */
export interface BarItem {
  label: string
  sub?: string
  value: number
  /** Displayed value (default: format(value)). */
  display?: string
  /** Bar color (default: the list's color). For a status, set status instead. */
  color?: string
  status?: { tone: Tone; label: string }
  /** Marker per row, e.g. limit, target or peer value (named via markerLabel). */
  marker?: number
  markerDisplay?: string
  /** Target on click/Enter (internal route). */
  href?: string
}

/**
 * Horizontal bars with the label on the left and the value on the right, optionally with a marker per row (marker,
 * e.g. limit) and a shared reference line (reference, e.g. SLA 800 ms). Scale from 0; max overrides the maximum.
 */
export function BarList({ items, ariaLabel, format = num, max, color = BLUE, valueLabel, markerLabel, reference, labelWidth }: {
  items: BarItem[]; ariaLabel: string; format?: (v: number) => string; max?: number; color?: string
  /** Name of the value in legend and tooltip, e.g. "Inanspruchnahme". */
  valueLabel?: string
  /** Name of the row marker in legend and tooltip, e.g. "Limit". */
  markerLabel?: string
  reference?: { value: number; label: string }
  /** CSS width of the label column, e.g. "14rem" (default: up to 34%). */
  labelWidth?: string
}) {
  const navigate = useNavigate()
  const wrapRef = useRef<HTMLDivElement>(null)
  const trackRefs = useRef<(HTMLDivElement | null)[]>([])
  const { active, setActive, focusProps } = useActive(items.length, (i) => { const h = items[i]?.href; if (h) navigate(h) })
  const top = max ?? (Math.max(0, ...items.map((it) => Math.max(it.value, it.marker ?? 0)), reference?.value ?? 0) || 1)
  const p = (v: number) => clamp((v / top) * 100, 0, 100)
  const shown = items.map((it) => it.display ?? format(it.value))
  const valueW = Math.ceil(Math.max(32, ...shown.map((s) => textWidth(s, 13.5, true)),
    ...items.map((it) => (it.status ? textWidth(it.status.label, 11.5) : 0)))) + 6
  const legend: LegendItem[] = []
  if (markerLabel && items.some((it) => it.marker !== undefined)) {
    legend.push({ label: valueLabel ?? 'Wert', color, shape: 'rect' })
    legend.push({ label: markerLabel, color: INK, shape: 'tick' })
  }

  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && items[active]) {
    const it = items[active]
    const r = relRect(trackRefs.current[active], wrapRef.current)
    if (r) {
      const rows: TipRow[] = [{ label: valueLabel ?? 'Wert', value: shown[active], color: it.status ? TONE_COLOR[it.status.tone] : it.color ?? color, mark: 'rect' }]
      if (it.marker !== undefined) rows.push({ label: markerLabel ?? 'Marke', value: it.markerDisplay ?? format(it.marker), color: INK, mark: 'tick' })
      if (reference) rows.push({ label: reference.label, value: format(reference.value), color: INK_2, mark: 'tick' })
      if (it.status) rows.push({ label: 'Status', value: it.status.label })
      tip = { x: r.left + (r.width * p(Math.max(it.value, 0))) / 100, y: r.top, content: { title: it.sub ? `${it.label} · ${it.sub}` : it.label, rows } }
    }
  }

  return (
    <div className="chart-wrap" ref={wrapRef}>
      {legend.length > 0 && <Legend items={legend} />}
      <div className="barlist" role="img" aria-label={ariaLabel} {...focusProps} onPointerLeave={() => setActive(null)}
        style={{ '--bl-label': labelWidth ?? 'minmax(7.5rem, 34%)', '--bl-value': `${valueW}px` } as CSSProperties}>
        {reference && (
          <div className="bl-row bl-refhead" aria-hidden="true">
            <span className="bl-label" />
            <div className="bl-track">
              <span className={`bl-reflabel${p(reference.value) > 75 ? ' end' : p(reference.value) < 20 ? ' start' : ''}`}
                style={{ left: `${p(reference.value)}%` }}>{reference.label}</span>
            </div>
            <span />
          </div>
        )}
        {items.map((it, i) => {
          const fill = it.status ? TONE_COLOR[it.status.tone] : it.color ?? color
          return (
            <div key={`${it.label}-${i}`} className={`bl-row${active === i ? ' is-active' : ''}${it.href ? ' is-link' : ''}`}
              onPointerEnter={() => setActive(i)} onClick={it.href ? () => navigate(it.href as string) : undefined}>
              <div className="bl-label"><span>{it.label}</span>{it.sub && <small>{it.sub}</small>}</div>
              <div className="bl-track" ref={(el) => { trackRefs.current[i] = el }}>
                {reference && <span className="bl-refline" style={{ left: `${p(reference.value)}%` }} />}
                <span className="bl-bar" style={{ width: `${p(Math.max(it.value, 0))}%`, background: fill }} />
                {it.marker !== undefined && <span className="bl-marker" style={{ left: `${p(it.marker)}%` }} />}
              </div>
              <div className="bl-value">
                <span>{shown[i]}</span>
                {it.status && <small>{it.status.label}</small>}
              </div>
            </div>
          )
        })}
      </div>
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== StackedBarList */

/** Series of a stacked chart (color from theme.ts: SERIES, ENTITY or STATUS). */
export interface StackSeries { key: string; label: string; color: string }
/** Row of a StackedBarList: values per series key. */
export interface StackItem { label: string; sub?: string; values: Record<string, number>; href?: string }

/**
 * Horizontal stacked bars. mode "percent": every row = 100% (shares inside the segment if they fit);
 * mode "absolute": length = sum, sum on the right (totalFormat). Legend of the series on top.
 */
export function StackedBarList({ series, items, ariaLabel, mode = 'percent', format = num, totalFormat, legend = true, labelWidth }: {
  series: StackSeries[]; items: StackItem[]; ariaLabel: string; mode?: 'percent' | 'absolute'
  format?: (v: number) => string; totalFormat?: (v: number) => string; legend?: boolean; labelWidth?: string
}) {
  const navigate = useNavigate()
  const [wrapRef, W] = useWidth<HTMLDivElement>()
  const segRefs = useRef<Record<string, HTMLSpanElement | null>>({})
  const [hoverSeg, setHoverSeg] = useState<string | null>(null)
  const [fits, setFits] = useState<Record<string, boolean>>({})
  const { active, setActive, focusProps } = useActive(items.length, (i) => { const h = items[i]?.href; if (h) navigate(h) })
  const totals = items.map((it) => series.reduce((s, se) => s + Math.max(0, it.values[se.key] ?? 0), 0))
  const maxTotal = Math.max(1e-9, ...totals)
  const tf = totalFormat ?? (mode === 'absolute' ? format : undefined)
  const valueW = tf ? Math.ceil(Math.max(28, ...totals.map((t) => textWidth(tf(t), 13.5, true)))) + 6 : 0
  const segText = (it: StackItem, i: number, key: string) => {
    const v = it.values[key] ?? 0
    return mode === 'percent' ? pct(totals[i] ? v / totals[i] : 0) : format(v)
  }
  // Segment label only if it reliably fits into the rendered segment (measured at the real width after every layout,
  // with a safety margin). If a shown label overflows anyway, it is dropped for this width (overflowAt remembers the
  // width so that nothing flickers) - better no label than a clipped one.
  const overflowAt = useRef<Record<string, number>>({})
  useLayoutEffect(() => {
    const next: Record<string, boolean> = {}
    items.forEach((it, i) => series.forEach((se) => {
      const key = `${i}-${se.key}`
      const el = segRefs.current[key]
      if (!el) return
      const w = Math.round(el.getBoundingClientRect().width)
      if (el.textContent && el.scrollWidth > el.clientWidth + 0.5) overflowAt.current[key] = w
      next[key] = overflowAt.current[key] !== w && w >= textWidth(segText(it, i, se.key), 12, true) * 1.08 + 16
    }))
    setFits((p) => {
      const keys = Object.keys(next)
      return keys.length === Object.keys(p).length && keys.every((k) => p[k] === next[k]) ? p : next
    })
  })

  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && items[active]) {
    const it = items[active], total = totals[active]
    const seg = hoverSeg ? segRefs.current[`${active}-${hoverSeg}`] : null
    const bar = segRefs.current[`${active}-bar`]
    const r = relRect(seg ?? bar, wrapRef.current)
    if (r) {
      tip = {
        x: r.left + r.width / 2, y: r.top,
        content: {
          title: it.sub ? `${it.label} · ${it.sub}` : it.label,
          rows: series.map((se) => {
            const v = it.values[se.key] ?? 0
            return { label: se.label, value: mode === 'percent' ? `${pct(total ? v / total : 0)} · ${format(v)}` : format(v), color: se.color, mark: 'rect' as const }
          }),
          note: tf ? `Summe ${tf(total)}` : undefined,
        },
      }
    }
  }

  return (
    <div className="chart-wrap" ref={wrapRef}>
      {legend && <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} />}
      <div className="barlist stacked" role="img" aria-label={ariaLabel} {...focusProps}
        onPointerLeave={() => { setActive(null); setHoverSeg(null) }}
        style={{ '--bl-label': labelWidth ?? 'minmax(7.5rem, 34%)', '--bl-value': `${valueW}px` } as CSSProperties}>
        {items.map((it, i) => {
          const total = totals[i]
          const barPct = mode === 'percent' ? 100 : (total / maxTotal) * 100
          const visible = series.filter((se) => (it.values[se.key] ?? 0) > 0)
          return (
            <div key={`${it.label}-${i}`} className={`bl-row${active === i ? ' is-active' : ''}${it.href ? ' is-link' : ''}`}
              onPointerEnter={() => setActive(i)} onClick={it.href ? () => navigate(it.href as string) : undefined}>
              <div className="bl-label"><span>{it.label}</span>{it.sub && <small>{it.sub}</small>}</div>
              <div className="bl-track">
                <span className="sb-bar" style={{ width: `${barPct}%` }} ref={(el) => { segRefs.current[`${i}-bar`] = el }}>
                  {visible.map((se) => (
                    <span key={se.key} className="sb-seg" ref={(el) => { segRefs.current[`${i}-${se.key}`] = el }}
                      onPointerEnter={() => setHoverSeg(se.key)}
                      style={{ flexGrow: it.values[se.key] ?? 0, background: se.color, color: onFill(se.color) }}>
                      {W > 0 && fits[`${i}-${se.key}`] ? segText(it, i, se.key) : ''}
                    </span>
                  ))}
                </span>
              </div>
              <div className="bl-value">{tf ? <span>{tf(total)}</span> : null}</div>
            </div>
          )
        })}
      </div>
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== ColumnChart */

/** Series of a ColumnChart: one value per category; colors colors individual columns (e.g. a blue ramp). */
export interface ColumnSeries { key: string; label: string; values: number[]; color?: string; colors?: string[] }

/** x labels: single-line, two-line or thinned out (every k-th). */
function xLabelLayout(labels: string[], band: number) {
  const w = labels.map((l) => textWidth(l, 11.5))
  if (Math.max(0, ...w) <= band - 6) return { lines: labels.map((l) => [l]), every: 1, twoLine: false }
  const split = labels.map((l) => {
    const i = l.indexOf(' ', Math.floor(l.length / 3))
    return i > 0 ? [l.slice(0, i), l.slice(i + 1)] : [l]
  })
  if (Math.max(0, ...split.flat().map((s) => textWidth(s, 11.5))) <= band - 4) return { lines: split, every: 1, twoLine: true }
  const every = Math.ceil((Math.max(0, ...w) + 8) / Math.max(1, band))
  return { lines: labels.map((l) => [l]), every, twoLine: false }
}

/**
 * Column chart (SVG): 1-2 series grouped or stacked, y axis with round ticks,
 * values on the columns for ≤ 12 columns (valueLabels), optional reference line, hover per category.
 */
export function ColumnChart({ categories, series, ariaLabel, stacked = false, format = num, axisFormat, height = 240, valueLabels = 'auto', reference, yMax, unit, legend = true }: {
  categories: string[]; series: ColumnSeries[]; ariaLabel: string; stacked?: boolean
  format?: (v: number) => string; axisFormat?: (v: number) => string; height?: number
  valueLabels?: 'auto' | boolean; reference?: { value: number; label: string }; yMax?: number
  /** Unit above the y axis, e.g. "Anfragen je Stunde". */
  unit?: string; legend?: boolean
}) {
  const [ref, W] = useWidth<HTMLDivElement>()
  const n = categories.length, ns = series.length
  const { active, setActive, focusProps } = useActive(n)
  const af = axisFormat ?? format
  const sums = categories.map((_, i) => series.reduce((s, se) => s + Math.max(0, se.values[i] ?? 0), 0))
  const dataMax = stacked ? Math.max(0, ...sums) : Math.max(0, ...series.flatMap((s) => s.values))
  const ticks = niceTicks(0, Math.max(yMax ?? dataMax, reference?.value ?? 0, 1e-9), height < 200 ? 3 : 4)
  const top = ticks[ticks.length - 1]
  const ml = Math.ceil(Math.max(...ticks.map((t) => textWidth(af(t), 11.5)))) + 10
  const mr = 6
  const plotW = Math.max(10, W - ml - mr)
  const band = plotW / Math.max(1, n)
  const xl = xLabelLayout(categories, band)
  const mt = unit ? 26 : 18
  const mb = xl.twoLine ? 38 : 24
  const plotH = height - mt - mb
  const y = (v: number) => mt + plotH - (v / top) * plotH
  const groupW = Math.min(band * 0.72, stacked ? 24 : 22 * ns + 2 * (ns - 1))
  const barW = stacked ? groupW : Math.max(2, (groupW - 2 * (ns - 1)) / ns)
  const showValues = valueLabels === true || (valueLabels === 'auto' && (stacked ? n : n * ns) <= 12 &&
    (stacked ? sums : series.flatMap((s) => s.values)).every((v) => textWidth(format(v), 11.5, true) <= (stacked ? band : band / ns) - 2))
  const pointer = (e: ReactPointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setActive(clamp(Math.floor((e.clientX - rect.left) / band), 0, n - 1))
  }

  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && W > 0) {
    const rows: TipRow[] = series.map((se) => ({ label: se.label, value: format(se.values[active] ?? 0), color: se.colors?.[active] ?? se.color ?? BLUE, mark: 'rect' }))
    tip = {
      x: ml + band * (active + 0.5),
      y: y(stacked ? sums[active] : Math.max(...series.map((s) => s.values[active] ?? 0))),
      content: { title: categories[active], rows: ns === 1 ? [{ ...rows[0], label: series[0].label }] : rows, note: stacked && ns > 1 ? `Summe ${format(sums[active])}` : undefined },
    }
  }

  return (
    <div className="chart-wrap" ref={ref}>
      {legend && ns > 1 && <Legend items={series.map((s) => ({ label: s.label, color: s.color ?? BLUE }))} />}
      {W > 0 && (
        <svg width={W} height={height} role="img" aria-label={ariaLabel} className="chart-svg" {...focusProps}>
          {unit && <text x={0} y={11} className="ax-unit">{unit}</text>}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={ml} x2={W - mr} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} />
              <text x={ml - 8} y={y(t) + 4} textAnchor="end" className="ax-tick">{af(t)}</text>
            </g>
          ))}
          {active !== null && <rect x={ml + band * active} y={mt} width={band} height={plotH} fill={NAVY} opacity={0.05} />}
          {categories.map((c, i) => {
            const cx = ml + band * (i + 0.5)
            let acc = 0
            return (
              <g key={c}>
                {series.map((se, si) => {
                  const v = Math.max(0, se.values[i] ?? 0)
                  const fill = se.colors?.[i] ?? se.color ?? BLUE
                  if (stacked) {
                    const y0 = y(acc), y1 = y(acc + v)
                    acc += v
                    const h = Math.max(0, y0 - y1 - (acc > v ? 2 : 0))
                    return v > 0 ? <rect key={se.key} x={cx - barW / 2} y={y1} width={barW} height={h} fill={fill} /> : null
                  }
                  const x = cx - groupW / 2 + si * (barW + 2)
                  return (
                    <g key={se.key}>
                      <rect x={x} y={y(v)} width={barW} height={Math.max(0, y(0) - y(v))} fill={fill} />
                      {showValues && <text x={x + barW / 2} y={y(v) - 5} textAnchor="middle" className="val-label">{format(v)}</text>}
                    </g>
                  )
                })}
                {stacked && showValues && <text x={cx} y={y(sums[i]) - 5} textAnchor="middle" className="val-label">{format(sums[i])}</text>}
                {i % xl.every === 0 && xl.lines[i].map((line, li) => (
                  <text key={li} x={cx} y={mt + plotH + 16 + li * 13} textAnchor="middle" className="ax-tick">{line}</text>
                ))}
              </g>
            )
          })}
          {reference && (
            <g>
              <line x1={ml} x2={W - mr} y1={y(reference.value)} y2={y(reference.value)} stroke={INK_2} strokeDasharray="5 4" strokeWidth={1.25} />
              <text x={W - mr} y={y(reference.value) - 5} textAnchor="end" className="ref-label">{reference.label}</text>
            </g>
          )}
          <rect x={ml} y={mt} width={plotW} height={plotH} fill="transparent" onPointerMove={pointer} onPointerLeave={() => setActive(null)} />
        </svg>
      )}
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== LineChart */

/** Line series: one value per x position (null = gap). */
export interface LineSeries { key: string; label: string; color: string; values: (number | null)[]
  /** draw dashed - for planned values next to measured values */
  dashed?: boolean }

/** Area between two bounds per x value, e.g. a noise band (constant) or a tolerance corridor around a plan. */
export interface LineBand { key: string; label: string; color: string; lower: (number | null)[]; upper: (number | null)[] }

/** Color of a band area in the legend, as muted as in the chart. */
const bandSwatch = (color: string) => `color-mix(in srgb, ${color} 22%, transparent)`

/**
 * Line chart (SVG) with several series, points, direct end labels (from 480 px width),
 * an optional horizontal threshold with label and a crosshair tooltip across all series.
 */
export function LineChart({ x, series, ariaLabel, format = num, axisFormat, height = 260, yMin, yMax, threshold, references = [], bands = [], integerTicks = false, endLabels = true, markers = 'auto', unit, legend = true }: {
  x: string[]; series: LineSeries[]; ariaLabel: string; format?: (v: number) => string; axisFormat?: (v: number) => string
  height?: number; yMin?: number; yMax?: number; threshold?: { value: number; label: string }
  /** vertical markers at x values, e.g. milestones. `short` replaces the label if there is not enough room. */
  references?: { x: string; label: string; short?: string }[]
  /** Areas behind the lines (noise band, tolerance corridor) */
  bands?: LineBand[]
  /** Label the axis with integers only (count metrics) */
  integerTicks?: boolean
  endLabels?: boolean; markers?: 'auto' | 'all' | 'end' | 'none'; unit?: string; legend?: boolean
}) {
  const [ref, W] = useWidth<HTMLDivElement>()
  const n = x.length
  const { active, setActive, focusProps } = useActive(n)
  const af = axisFormat ?? format
  const vals = [...series.flatMap((s) => s.values), ...bands.flatMap((b) => [...b.lower, ...b.upper])]
    .filter((v): v is number => v !== null)
  const lo = yMin ?? Math.min(0, ...vals)
  const hi = Math.max(yMax ?? Math.max(...vals, 0), threshold?.value ?? -Infinity)
  const rawTicks = niceTicks(lo, hi, height < 220 ? 3 : 5)
  // Count metrics: no intermediate values such as 0.5 - rounded, they would produce duplicate labels ("0, 1, 1") on the axis.
  const intTicks = rawTicks.filter((t) => Number.isInteger(t))
  const ticks = integerTicks && intTicks.length >= 2 ? intTicks : rawTicks
  const t0 = ticks[0], t1 = ticks[ticks.length - 1]
  const lastIdx = (s: LineSeries) => { for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] !== null) return i; return -1 }
  const ends = series.map((s) => { const i = lastIdx(s); return { s, i, v: i >= 0 ? (s.values[i] as number) : 0, text: `${s.label} ${i >= 0 ? format(s.values[i] as number) : ''}` } })
  const ml = Math.ceil(Math.max(...ticks.map((t) => textWidth(af(t), 11.5)))) + 10
  const endW = Math.ceil(Math.max(0, ...ends.map((e) => textWidth(e.text, 12, true)))) + 16
  // End labels only if at least 240 px of plot area remain afterwards (otherwise the legend carries them).
  const useEnd = endLabels && W - ml - endW >= 240
  const mr = useEnd ? endW : 12
  const mt = unit ? 26 : 14
  const mb = 24
  const plotW = Math.max(10, W - ml - mr), plotH = height - mt - mb
  const step = n > 1 ? plotW / (n - 1) : 0
  const px = (i: number) => (n > 1 ? ml + i * step : ml + plotW / 2)
  const py = (v: number) => mt + plotH - ((v - t0) / (t1 - t0)) * plotH
  const every = Math.max(1, Math.ceil((Math.max(...x.map((l) => textWidth(l, 11.5))) + 10) / Math.max(1, step || plotW)))
  const showMarkers = (i: number, s: LineSeries) => markers === 'all' || (markers === 'auto' && n <= 12) || ((markers === 'end' || markers === 'auto') && i === lastIdx(s))

  // End labels: on collision, shift them and connect them with a short leader line.
  const labelY = ends.map((e) => ({ k: e.s.key, y: py(e.v) })).sort((a, b) => a.y - b.y)
  for (let i = 1; i < labelY.length; i++) if (labelY[i].y - labelY[i - 1].y < 15) labelY[i].y = labelY[i - 1].y + 15
  const overflow = labelY.length ? labelY[labelY.length - 1].y - (mt + plotH + 4) : 0
  if (overflow > 0) labelY.forEach((l) => { l.y -= overflow })
  const ly = Object.fromEntries(labelY.map((l) => [l.k, l.y]))

  // Marker labels: full texts only if they do not touch within their row and fit into the plot area.
  const refBoxes = (useShort: boolean) => references.map((r, ri) => {
    const i = x.indexOf(r.x)
    const text = useShort ? (r.short ?? r.label) : r.label
    const w = textWidth(text, 11.5)
    const anchor: 'start' | 'end' = i >= 0 && px(i) + w + 8 > ml + plotW ? 'end' : 'start'
    const x0 = i < 0 ? 0 : anchor === 'end' ? px(i) - 5 - w : px(i) + 5
    return { r, i, text, anchor, row: ri % 2, x0, x1: x0 + w }
  })
  const collides = (bs: ReturnType<typeof refBoxes>) => bs.some((a, ai) => a.i >= 0 && (a.x0 < ml || a.x1 > ml + plotW
    || bs.some((b, bi) => bi > ai && b.i >= 0 && b.row === a.row && a.x0 < b.x1 + 6 && b.x0 < a.x1 + 6)))
  const fullRefs = refBoxes(false)
  const refs = collides(fullRefs) ? refBoxes(true) : fullRefs

  const area = (b: LineBand) => {
    const idx = x.map((_, i) => i).filter((i) => b.lower[i] !== null && b.lower[i] !== undefined && b.upper[i] !== null && b.upper[i] !== undefined)
    if (idx.length < 2) return ''
    const top = idx.map((i) => `${px(i).toFixed(1)},${py(b.upper[i] as number).toFixed(1)}`)
    const bottom = [...idx].reverse().map((i) => `${px(i).toFixed(1)},${py(b.lower[i] as number).toFixed(1)}`)
    return `M${top.join('L')}L${bottom.join('L')}Z`
  }

  const path = (s: LineSeries) => {
    let d = '', pen = false
    s.values.forEach((v, i) => {
      if (v === null) { pen = false; return }
      d += `${pen ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`
      pen = true
    })
    return d
  }
  const pointer = (e: ReactPointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setActive(n > 1 ? clamp(Math.round((e.clientX - rect.left) / step), 0, n - 1) : 0)
  }

  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && W > 0) {
    const at = series.map((s) => ({ s, v: s.values[active] })).filter((r): r is { s: LineSeries; v: number } => r.v !== null && r.v !== undefined)
    const yTop = at.length ? Math.min(...at.map((r) => py(r.v))) : mt
    tip = {
      x: px(active), y: yTop,
      content: {
        title: x[active],
        rows: [...at].sort((a, b) => b.v - a.v).map((r) => ({ label: r.s.label, value: format(r.v), color: r.s.color, mark: 'line' as const })),
        note: threshold ? `${threshold.label}` : undefined,
      },
    }
  }

  return (
    <div className="chart-wrap" ref={ref}>
      {legend && (series.length > 1 || bands.length > 0) && <Legend items={[
        ...series.map((s) => ({ label: s.label, color: s.color, shape: (s.dashed ? 'dash' : 'line') as LegendItem['shape'] })),
        ...bands.map((b) => ({ label: b.label, color: bandSwatch(b.color), shape: 'rect' as const })),
      ]} />}
      {W > 0 && (
        <svg width={W} height={height} role="img" aria-label={ariaLabel} className="chart-svg" {...focusProps}>
          {unit && <text x={0} y={11} className="ax-unit">{unit}</text>}
          {bands.map((b) => <path key={b.key} d={area(b)} fill={b.color} fillOpacity={0.14} stroke="none" aria-hidden="true" />)}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={ml} x2={ml + plotW} y1={py(t)} y2={py(t)} stroke={t === 0 ? AXIS : GRID} />
              <text x={ml - 8} y={py(t) + 4} textAnchor="end" className="ax-tick">{af(t)}</text>
            </g>
          ))}
          {x.map((l, i) => (i % every === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= every) ? (
            <text key={l + i} x={px(i)} y={mt + plotH + 17} textAnchor="middle" className="ax-tick">{l}</text>
          ) : null)}
          {threshold && (
            <g>
              <line x1={ml} x2={ml + plotW} y1={py(threshold.value)} y2={py(threshold.value)} stroke={INK_2} strokeDasharray="5 4" strokeWidth={1.25} />
              <text x={ml + 4} y={py(threshold.value) - 6} className="ref-label">{threshold.label}</text>
            </g>
          )}
          {refs.map(({ r, i, text, anchor, row }) => {
            if (i < 0) return null
            // Label inwards and alternately offset; if space is short, the short form (e.g. "M6")
            return (
              <g key={r.x} aria-hidden="true">
                <line x1={px(i)} x2={px(i)} y1={mt} y2={mt + plotH} stroke={STATUS.warn} strokeWidth={1.5} />
                <text x={px(i) + (anchor === 'end' ? -5 : 5)} y={mt + 11 + row * 15} textAnchor={anchor} className="ref-label">{text}</text>
              </g>
            )
          })}
          {active !== null && <line x1={px(active)} x2={px(active)} y1={mt} y2={mt + plotH} stroke={INK_2} strokeWidth={1} />}
          {series.map((s) => (
            <g key={s.key}>
              <path d={path(s)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
                strokeDasharray={s.dashed ? "6 4" : undefined} />
              {s.values.map((v, i) => (v !== null && (showMarkers(i, s) || active === i) ? (
                <circle key={i} cx={px(i)} cy={py(v)} r={active === i ? 5 : 4} fill={s.color} stroke="#fff" strokeWidth={2} />
              ) : null))}
            </g>
          ))}
          {useEnd && ends.map((e) => e.i >= 0 && (
            <g key={e.s.key}>
              {Math.abs(ly[e.s.key] - py(e.v)) > 2 && (
                <polyline points={`${px(e.i) + 6},${py(e.v)} ${px(e.i) + 10},${ly[e.s.key]} ${px(e.i) + 12},${ly[e.s.key]}`} fill="none" stroke={MUTED} strokeWidth={1} />
              )}
              <text x={px(e.i) + 14} y={ly[e.s.key] + 4} className="end-label">
                {e.s.label} <tspan className="end-value">{format(e.v)}</tspan>
              </text>
            </g>
          ))}
          <rect x={ml - step / 2} y={mt} width={plotW + step} height={plotH} fill="transparent" onPointerMove={pointer} onPointerLeave={() => setActive(null)} />
        </svg>
      )}
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== ScatterPlot */

/** Point in the scatter plot. Categorical y axis via lane, numeric via y. size → bubble area. */
export interface ScatterPoint {
  id: string
  x: number
  y?: number
  lane?: string
  size?: number
  color: string
  /** Ring rendering (second encoding next to color, e.g. for "Stabilisieren"). */
  hollow?: boolean
  /** Direct label (use sparingly: only for a few highlighted points). */
  label?: string
  labelPos?: 'right' | 'left' | 'top' | 'bottom'
  /** Tooltip title and further rows. */
  title: string
  rows?: TipRow[]
  href?: string
}

/** Stacks points within a lane without overlap (beeswarm), deterministically. */
function swarm(pts: { px: number; r: number }[], limit: number): number[] {
  const order = pts.map((_, i) => i).sort((a, b) => pts[a].px - pts[b].px || a - b)
  const placed: { px: number; py: number; r: number }[] = []
  const dy = new Array<number>(pts.length).fill(0)
  for (const i of order) {
    const p = pts[i]
    let best = 0
    for (let k = 0; k < 2 * limit; k++) {
      const off = k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 2
      if (placed.every((q) => Math.hypot(q.px - p.px, q.py - off) >= q.r + p.r + 1.5)) { best = off; break }
    }
    dy[i] = best
    placed.push({ px: p.px, py: best, r: p.r })
  }
  return dy
}

/**
 * Scatter/bubble chart (SVG). Numeric y axis (yDomain) or categorical lanes (lanes, top to bottom,
 * points stacked without overlap). references = reference lines, zones = shaded areas with labels.
 * Hover: nearest point within 24 px; click/Enter follows href.
 */
export function ScatterPlot({ points, ariaLabel, xDomain, xFormat = num, xLabel, yDomain, yFormat = num, yLabel, lanes, references = [], zones = [], sizeRange = [5, 16], height = 300, legend }: {
  points: ScatterPoint[]; ariaLabel: string; xDomain?: [number, number]; xFormat?: (v: number) => string; xLabel?: string
  yDomain?: [number, number]; yFormat?: (v: number) => string; yLabel?: string; lanes?: string[]
  references?: { axis: 'x' | 'y'; value: number; label: string }[]
  zones?: { x0: number; x1: number; lane?: string; y0?: number; y1?: number; label?: string }[]
  /** Radius in px for the smallest/largest bubble (only if size is set). */
  sizeRange?: [number, number]
  /** Height for a numeric y axis; with lanes the height follows from the stacking. */
  height?: number
  legend?: LegendItem[]
}) {
  const navigate = useNavigate()
  const [ref, W] = useWidth<HTMLDivElement>()
  const { active, setActive, focusProps } = useActive(points.length, (i) => { const h = points[i]?.href; if (h) navigate(h) })
  // Reference lines belong inside the value range - otherwise they end up outside the plot area
  const xs = [...points.map((p) => p.x), ...references.filter((r) => r.axis === 'x').map((r) => r.value)]
  // Points outside a given value range (e.g. after a simulation) extend it to round values
  const pxs = points.map((p) => p.x)
  const grown: [number, number] | null = xDomain && pxs.some((v) => v < xDomain[0] || v > xDomain[1])
    ? [Math.min(xDomain[0], ...pxs), Math.max(xDomain[1], ...pxs)] : null
  const xt = niceTicks(
    grown ? grown[0] : xDomain?.[0] ?? Math.min(0, ...xs),
    grown ? grown[1] : xDomain?.[1] ?? Math.max(...xs, 1e-9), W < 480 ? 4 : 5)
  const x0 = grown ? xt[0] : xDomain?.[0] ?? xt[0], x1 = grown ? xt[xt.length - 1] : xDomain?.[1] ?? xt[xt.length - 1]
  const xTicks = xt.filter((t) => t >= x0 - 1e-9 && t <= x1 + 1e-9)
  const maxSize = Math.max(0, ...points.map((p) => p.size ?? 0))
  const rad = (p: ScatterPoint) => (p.size !== undefined && maxSize > 0 ? sizeRange[0] + (sizeRange[1] - sizeRange[0]) * Math.sqrt(Math.max(0, p.size) / maxSize) : 6)

  const yVals = [...points.map((p) => p.y ?? 0), ...references.filter((r) => r.axis === 'y').map((r) => r.value)]
  const yt = lanes ? [] : niceTicks(yDomain?.[0] ?? Math.min(0, ...yVals), yDomain?.[1] ?? Math.max(...yVals, 1e-9), 4)
  const yb0 = yDomain?.[0] ?? yt[0] ?? 0, yb1 = yDomain?.[1] ?? yt[yt.length - 1] ?? 1
  const ml = Math.ceil(lanes ? Math.max(...lanes.map((l) => textWidth(l, 12, true))) + 14
    : Math.max(...yt.map((t) => textWidth(yFormat(t), 11.5))) + 10)
  const mr = 14
  const mt = (!lanes && yLabel) || references.some((r) => r.axis === 'x') ? 24 : 10
  const mb = xLabel ? 44 : 26
  const plotW = Math.max(10, W - ml - mr)
  const sx = (v: number) => ml + ((v - x0) / (x1 - x0 || 1)) * plotW

  // Lanes: the stacking per lane determines the lane height.
  const laneOf = (p: ScatterPoint) => (lanes ? Math.max(0, lanes.indexOf(p.lane ?? '')) : 0)
  // Lanes with a labeled zone get 16 px of room at the top so that the label does not cover any points.
  const lanePad = (li: number) => (lanes && zones.some((z) => z.label && z.lane === lanes[li]) ? 16 : 0)
  const offsets = new Array<number>(points.length).fill(0)
  const laneH: number[] = []
  if (lanes) {
    lanes.forEach((_, li) => {
      const idx = points.map((p, i) => (laneOf(p) === li ? i : -1)).filter((i) => i >= 0)
      const dy = swarm(idx.map((i) => ({ px: sx(points[i].x), r: rad(points[i]) })), 40)
      idx.forEach((pi, k) => { offsets[pi] = dy[k] })
      const ext = Math.max(0, ...idx.map((pi, k) => Math.abs(dy[k]) + rad(points[pi])))
      laneH.push(Math.max(64, 2 * ext + 18) + lanePad(li))
    })
  }
  const laneTop = laneH.map((_, i) => laneH.slice(0, i).reduce((a, b) => a + b, 0))
  const plotH = lanes ? laneH.reduce((a, b) => a + b, 0) : height - mt - mb
  const H = lanes ? mt + plotH + mb : height
  const sy = (v: number) => mt + plotH - ((v - yb0) / (yb1 - yb0 || 1)) * plotH
  const pos = points.map((p, i) => ({
    cx: sx(p.x),
    cy: lanes ? mt + laneTop[laneOf(p)] + lanePad(laneOf(p)) + (laneH[laneOf(p)] - lanePad(laneOf(p))) / 2 + offsets[i] : sy(p.y ?? 0),
    r: rad(p),
  }))
  const pointer = (e: ReactPointerEvent<SVGRectElement>) => {
    const svg = e.currentTarget.ownerSVGElement
    if (!svg) return
    const b = svg.getBoundingClientRect()
    const mx = e.clientX - b.left, my = e.clientY - b.top
    let best = -1, bd = Infinity
    pos.forEach((q, i) => { const d = Math.hypot(q.cx - mx, q.cy - my) - q.r; if (d < bd) { bd = d; best = i } })
    setActive(bd <= 24 ? best : null)
  }
  const laneZone = (z: { lane?: string; y0?: number; y1?: number }) => {
    if (lanes && z.lane !== undefined) { const li = lanes.indexOf(z.lane); return { top: mt + laneTop[li], h: laneH[li] } }
    if (!lanes && z.y0 !== undefined && z.y1 !== undefined) return { top: sy(z.y1), h: sy(z.y0) - sy(z.y1) }
    return { top: mt, h: plotH }
  }

  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && points[active] && W > 0) {
    const p = points[active]
    tip = { x: pos[active].cx, y: pos[active].cy - pos[active].r, content: { title: p.title, rows: p.rows ?? [{ label: xLabel ?? 'x', value: xFormat(p.x) }] } }
  }
  const order = points.map((_, i) => i).sort((a, b) => pos[b].r - pos[a].r)

  // Direct labels without overlap: preferred side, otherwise above (two heights), right, left, below. If no position
  // is free of points, reference lines and other labels, the label is dropped - tooltip and data table name the point.
  type Box = { x0: number; y0: number; x1: number; y1: number }
  type Side = 'right' | 'left' | 'top' | 'top2' | 'bottom'
  const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
  const circles: Box[] = pos.map((q) => ({ x0: q.cx - q.r, y0: q.cy - q.r, x1: q.cx + q.r, y1: q.cy + q.r }))
  const taken: Box[] = references.map((r) => {
    const w = textWidth(r.label, 11.5, true)
    if (r.axis === 'y') return { x0: ml + plotW - w, y0: sy(r.value) - 17, x1: ml + plotW, y1: sy(r.value) - 2 }
    const cx = sx(r.value), left = cx > ml + plotW - 60 ? cx - w : cx < ml + 60 ? cx : cx - w / 2
    return { x0: left, y0: mt - 20, x1: left + w, y1: mt - 4 }
  })
  const labels: { id: string; text: string; x: number; y: number; anchor: 'start' | 'end' | 'middle' }[] = []
  points.forEach((p, i) => {
    if (!p.label || W === 0) return
    const q = pos[i], w = textWidth(p.label, 11.5)
    const pref: Side = p.labelPos ?? 'right'
    const sides: Side[] = [pref, ...(['top', 'top2', 'right', 'left', 'bottom'] as Side[]).filter((s) => s !== pref)]
    for (const side of sides) {
      const anchor = side === 'right' ? 'start' : side === 'left' ? 'end' : 'middle'
      const x = side === 'right' ? q.cx + q.r + 5 : side === 'left' ? q.cx - q.r - 5 : q.cx
      const y = side === 'top' ? q.cy - q.r - 6 : side === 'top2' ? q.cy - q.r - 22 : side === 'bottom' ? q.cy + q.r + 14 : q.cy + 4
      const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2
      const box = { x0: left - 2, y0: y - 11, x1: left + w + 2, y1: y + 3 }
      const inside = box.x0 >= ml && box.x1 <= ml + plotW + mr && box.y0 >= 0 && box.y1 <= mt + plotH + 8
      if (inside && !taken.some((b) => hit(b, box)) && !circles.some((c, k) => k !== i && hit(c, box))) {
        taken.push(box)
        labels.push({ id: p.id, text: p.label, x, y, anchor })
        return
      }
    }
  })

  return (
    <div className="chart-wrap" ref={ref}>
      {legend && <Legend items={legend} />}
      {W > 0 && (
        <svg width={W} height={H} role="img" aria-label={ariaLabel} className="chart-svg" {...focusProps}
          style={{ cursor: active !== null && points[active]?.href ? 'pointer' : undefined }}>
          {zones.map((z, i) => {
            const zz = laneZone(z), zx0 = sx(clamp(z.x0, x0, x1)), zx1 = sx(clamp(z.x1, x0, x1))
            return (
              <g key={i}>
                <rect x={zx0} y={zz.top} width={Math.max(0, zx1 - zx0)} height={zz.h} fill={BLUE} opacity={0.08} />
                {z.label && <text x={zx1 - 6} y={zz.top + 14} textAnchor="end" className="zone-label">{z.label}</text>}
              </g>
            )
          })}
          {xTicks.map((t) => (
            <g key={t}>
              <line x1={sx(t)} x2={sx(t)} y1={mt} y2={mt + plotH} stroke={GRID} />
              <text x={sx(t)} y={mt + plotH + 17} textAnchor="middle" className="ax-tick">{xFormat(t)}</text>
            </g>
          ))}
          {xLabel && <text x={ml + plotW / 2} y={mt + plotH + 38} textAnchor="middle" className="ax-title">{xLabel}</text>}
          {lanes ? lanes.map((l, i) => (
            <g key={l}>
              {i > 0 && <line x1={ml} x2={ml + plotW} y1={mt + laneTop[i]} y2={mt + laneTop[i]} stroke={AXIS} />}
              <text x={ml - 12} y={mt + laneTop[i] + lanePad(i) + (laneH[i] - lanePad(i)) / 2 + 4} textAnchor="end" className="lane-label">{l}</text>
            </g>
          )) : yt.map((t) => (
            <g key={t}>
              <line x1={ml} x2={ml + plotW} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? AXIS : GRID} />
              <text x={ml - 8} y={sy(t) + 4} textAnchor="end" className="ax-tick">{yFormat(t)}</text>
            </g>
          ))}
          {!lanes && yLabel && <text x={0} y={12} className="ax-unit">{yLabel}</text>}
          {lanes && yLabel && <text x={0} y={mt + plotH + 38} className="ax-unit">{yLabel}</text>}
          <line x1={ml} x2={ml + plotW} y1={mt + plotH} y2={mt + plotH} stroke={AXIS} />
          {references.map((r, i) => r.axis === 'x' ? (
            <g key={i}>
              <line x1={sx(r.value)} x2={sx(r.value)} y1={mt - 4} y2={mt + plotH} stroke={INK_2} strokeDasharray="5 4" strokeWidth={1.25} />
              <text x={sx(r.value)} y={mt - 8} textAnchor={sx(r.value) > ml + plotW - 60 ? 'end' : sx(r.value) < ml + 60 ? 'start' : 'middle'} className="ref-label">{r.label}</text>
            </g>
          ) : (
            <g key={i}>
              <line x1={ml} x2={ml + plotW} y1={sy(r.value)} y2={sy(r.value)} stroke={INK_2} strokeDasharray="5 4" strokeWidth={1.25} />
              <text x={ml + plotW} y={sy(r.value) - 5} textAnchor="end" className="ref-label">{r.label}</text>
            </g>
          ))}
          {order.map((i) => {
            const p = points[i], q = pos[i]
            return (
              <circle key={p.id} cx={q.cx} cy={q.cy} r={q.r} fill={p.hollow ? '#fff' : p.color} fillOpacity={p.size !== undefined && !p.hollow ? 0.85 : 1}
                stroke={p.hollow ? p.color : '#fff'} strokeWidth={2} />
            )
          })}
          {labels.map((l) => <text key={`l-${l.id}`} x={l.x} y={l.y} textAnchor={l.anchor} className="point-label">{l.text}</text>)}
          {active !== null && pos[active] && (
            <circle cx={pos[active].cx} cy={pos[active].cy} r={pos[active].r + 3} fill="none" stroke={NAVY} strokeWidth={2} />
          )}
          <rect x={0} y={0} width={W} height={H} fill="transparent" onPointerMove={pointer} onPointerLeave={() => setActive(null)}
            onClick={() => { const h = active !== null ? points[active]?.href : undefined; if (h) navigate(h) }} />
        </svg>
      )}
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== Waterfall */

/** Step of a waterfall: start (from 0), delta (from the running total), total (from 0, result). */
export interface WaterfallStep { label: string; value: number; kind?: 'start' | 'delta' | 'total'; sub?: string; display?: string; color?: string }

/**
 * Waterfall from top to bottom: start value → contributions → result, with connector lines, zero line and axis.
 * Without kind: first step start, last step total, delta in between. Negative values are allowed (e.g. log-odds).
 * Laid out horizontally in HTML so that long labels also wrap legibly on narrow screens.
 */
export function Waterfall({ steps, ariaLabel, format = num, deltaFormat, axisLabel, axisFormat }: {
  steps: WaterfallStep[]; ariaLabel: string; format?: (v: number) => string
  /** Format of the contributions (default: format with sign). */
  deltaFormat?: (v: number) => string
  /** Label of the value axis, e.g. "Beitrag zum Risiko-Score (Log-Odds)". */
  axisLabel?: string; axisFormat?: (v: number) => string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const barRefs = useRef<(HTMLSpanElement | null)[]>([])
  const { active, setActive, focusProps } = useActive(steps.length)
  const df = deltaFormat ?? ((v: number) => (v > 0 ? `+${format(v)}` : format(v)))
  const af = axisFormat ?? format
  let run = 0
  const segs = steps.map((s, i) => {
    const kind = s.kind ?? (i === 0 ? 'start' : i === steps.length - 1 ? 'total' : 'delta')
    const prev = run
    let from = 0, to = s.value
    if (kind === 'delta') { from = run; to = run + s.value }
    run = kind === 'delta' ? to : s.value
    return { ...s, kind, from, to, prev, end: run }
  })
  const all = segs.flatMap((s) => [s.from, s.to])
  const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all), 4)
  const lo = ticks[0], hi = ticks[ticks.length - 1]
  const p = (v: number) => ((v - lo) / (hi - lo || 1)) * 100
  const shown = segs.map((s) => s.display ?? (s.kind === 'delta' ? df(s.value) : format(s.value)))
  const valueW = Math.ceil(Math.max(30, ...shown.map((t) => textWidth(t, 13.5, true)))) + 6
  const colorOf = (s: (typeof segs)[number]) => s.color ?? (s.kind === 'delta' ? BLUE_RAMP[0] : BLUE_RAMP[3])

  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && segs[active]) {
    const s = segs[active]
    const r = relRect(barRefs.current[active], wrapRef.current)
    if (r) {
      const rows: TipRow[] = [{ label: s.kind === 'delta' ? 'Beitrag' : s.kind === 'start' ? 'Startwert' : 'Ergebnis', value: shown[active], color: colorOf(s), mark: 'rect' }]
      if (s.kind === 'delta') rows.push({ label: 'Zwischenstand danach', value: format(s.end) })
      tip = { x: r.left + r.width / 2, y: r.top, content: { title: s.sub ? `${s.label} · ${s.sub}` : s.label, rows } }
    }
  }

  return (
    <div className="chart-wrap" ref={wrapRef}>
      <div className="waterfall" role="img" aria-label={ariaLabel} {...focusProps} onPointerLeave={() => setActive(null)}
        style={{ '--bl-value': `${valueW}px` } as CSSProperties}>
        {segs.map((s, i) => {
          const a = Math.min(s.from, s.to), b = Math.max(s.from, s.to)
          return (
            <div key={`${s.label}-${i}`} className={`wf-row${active === i ? ' is-active' : ''}${s.kind !== 'delta' ? ' is-total' : ''}`} onPointerEnter={() => setActive(i)}>
              <div className="bl-label"><span>{s.label}</span>{s.sub && <small>{s.sub}</small>}</div>
              <div className="wf-track">
                {ticks.map((t) => <span key={t} className={t === 0 ? 'wf-zero' : 'wf-grid'} style={{ left: `${p(t)}%` }} />)}
                {i > 0 && <span className="wf-conn up" style={{ left: `${p(s.kind === 'delta' ? s.from : s.to)}%` }} />}
                {i < segs.length - 1 && <span className="wf-conn down" style={{ left: `${p(s.end)}%` }} />}
                <span className="wf-bar" ref={(el) => { barRefs.current[i] = el }}
                  style={{ left: `${p(a)}%`, width: `max(2px, ${p(b) - p(a)}%)`, background: colorOf(s) }} />
              </div>
              <div className="bl-value"><span>{shown[i]}</span></div>
            </div>
          )
        })}
        <div className="wf-row wf-axis" aria-hidden="true">
          <span />
          <div className="wf-ticks">
            {ticks.map((t, i) => (
              <span key={t} style={{ left: `${p(t)}%` }} className={i === 0 ? 'first' : i === ticks.length - 1 ? 'last' : undefined}>{af(t)}</span>
            ))}
          </div>
          <span />
        </div>
        {axisLabel && <div className="wf-row wf-axis-label" aria-hidden="true"><span /><div>{axisLabel}</div><span /></div>}
      </div>
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== Meter */

/**
 * Linear gauge (e.g. default probability, pressure to act, utilization) with threshold markers.
 * tone colors it in a status color (then always with text next to it), otherwise color/navy. size "sm" for table cells.
 */
export function Meter({ value, max = 1, thresholds = [], tone, color, format = pct, label, size = 'md', showValue = true }: {
  value: number; max?: number; thresholds?: { value: number; label?: string }[]; tone?: Tone; color?: string
  format?: (v: number) => string
  /** Accessible name, e.g. "Ausfallwahrscheinlichkeit Musterbau GmbH". */
  label: string
  size?: 'sm' | 'md'; showValue?: boolean
}) {
  const p = (v: number) => clamp((v / (max || 1)) * 100, 0, 100)
  const fill = tone ? TONE_COLOR[tone] : color ?? NAVY
  const track = tone === 'ok' ? STATUS_TINT.good : tone === 'warn' ? STATUS_TINT.warn : tone === 'bad' ? STATUS_TINT.crit : '#d5dce6'
  const th = thresholds.length ? ` (Schwellen: ${thresholds.map((t) => t.label ?? format(t.value)).join(', ')})` : ''
  const showLabels = size === 'md' && thresholds.some((t) => t.label)
  return (
    <div className={`gauge ${size}${showLabels ? ' has-labels' : ''}`} role="img" aria-label={`${label}: ${format(value)}${th}`} title={`${label}: ${format(value)}${th}`}>
      <div className="gauge-track" style={{ background: track }}>
        <span className="gauge-fill" style={{ width: `${p(value)}%`, background: fill }} />
        {thresholds.map((t) => <span key={t.value} className="gauge-tick" style={{ left: `${p(t.value)}%` }} />)}
        {showLabels && thresholds.map((t) => t.label && (
          <span key={`l${t.value}`} className="gauge-tlabel" style={{ left: `${p(t.value)}%` }}>{t.label}</span>
        ))}
      </div>
      {showValue && <span className="gauge-value">{format(value)}</span>}
    </div>
  )
}

/* =============================================================== Sparkline */

/**
 * Small trend line across the full container width (e.g. recent response times). null = failed measurement,
 * shown as a gap with a tick on the baseline. Hover shows the individual value.
 */
export function Sparkline({ values, ariaLabel, format = num, height = 40, color = BLUE, labels }: {
  values: (number | null)[]; ariaLabel: string; format?: (v: number) => string; height?: number; color?: string
  /** Label per point for the tooltip (default: "Messung n"). */
  labels?: string[]
}) {
  const [ref, W] = useWidth<HTMLDivElement>()
  const { active, setActive, focusProps } = useActive(values.length)
  const nums = values.filter((v): v is number => v !== null)
  const hi = Math.max(1e-9, ...nums) * 1.15
  const n = values.length
  const pad = 5
  const step = n > 1 ? (W - 2 * pad) / (n - 1) : 0
  const px = (i: number) => pad + i * step
  const py = (v: number) => height - 4 - (v / hi) * (height - 10)
  let d = '', pen = false
  values.forEach((v, i) => {
    if (v === null) { pen = false; return }
    d += `${pen ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`
    pen = true
  })
  let last = -1
  for (let i = n - 1; i >= 0; i--) if (values[i] !== null) { last = i; break }
  const pointer = (e: ReactPointerEvent<SVGRectElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    setActive(n > 1 ? clamp(Math.round((e.clientX - b.left - pad) / step), 0, n - 1) : 0)
  }
  let tip: { x: number; y: number; content: TipContent } | null = null
  if (active !== null && W > 0 && active < n) {
    const v = values[active]
    tip = { x: px(active), y: v === null ? height - 6 : py(v), content: { rows: [{ label: labels?.[active] ?? `Messung ${active + 1} von ${n}`, value: v === null ? 'keine Antwort' : format(v), color, mark: 'line' }] } }
  }
  return (
    <div className="chart-wrap spark" ref={ref}>
      {W > 0 && (
        <svg width={W} height={height} role="img" aria-label={ariaLabel} className="chart-svg" {...focusProps}>
          <line x1={pad} x2={W - pad} y1={height - 4} y2={height - 4} stroke={GRID} />
          {values.map((v, i) => (v === null ? <line key={i} x1={px(i)} x2={px(i)} y1={height - 9} y2={height - 1} stroke={MUTED} strokeWidth={1.5} /> : null))}
          <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {nums.length === 1 && last >= 0 && <circle cx={px(last)} cy={py(values[last] as number)} r={3.5} fill={color} />}
          {last >= 0 && <circle cx={px(last)} cy={py(values[last] as number)} r={4} fill={color} stroke="#fff" strokeWidth={2} />}
          {active !== null && <line x1={px(active)} x2={px(active)} y1={0} y2={height} stroke={INK_2} />}
          <rect x={0} y={0} width={W} height={height} fill="transparent" onPointerMove={pointer} onPointerLeave={() => setActive(null)} />
        </svg>
      )}
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* =============================================================== Traffic-light mini bar */

/** Narrow traffic-light bar with counts as text ("22 rot · 2 gelb · 0 grün") - for table cells. */
export function AmpelMini({ red, yellow, green, label }: { red: number; yellow: number; green: number; label?: string }) {
  const text = `${red} rot · ${yellow} gelb · ${green} grün`
  return (
    <div className="ampel-mini" role="img" aria-label={`${label ? `${label}: ` : ''}${text}`} title={text}>
      <div className="ampel-bar">
        {red > 0 && <span style={{ flexGrow: red, background: STATUS.crit }} />}
        {yellow > 0 && <span style={{ flexGrow: yellow, background: STATUS.warn }} />}
        {green > 0 && <span style={{ flexGrow: green, background: STATUS.good }} />}
      </div>
      <small>{text}</small>
    </div>
  )
}
