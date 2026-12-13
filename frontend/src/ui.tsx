import { FormEvent, ReactNode, useId } from 'react'
import { ApiResult } from './api'
import { ms as fmtMs } from './format'
import { Tone } from './theme'

/**
 * UI building blocks for all pages (same design system as the presentation: navy, Georgia headings, flat surfaces).
 * Charts live in charts.tsx, formatters in format.ts, colors in theme.ts.
 */

export { Disclaimer } from './components'
export type { Tone } from './theme'

/* ------------------------------------------------------------------ Metrics */

/** Metric tile: value in Georgia, label below, optional hint (comparison, source) and badge. */
export function Kpi({ value, label, hint, badge }: { value: ReactNode; label: ReactNode; hint?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      {(hint || badge) && <div className="stat-hint">{badge}{badge && hint ? ' ' : null}{hint}</div>}
    </div>
  )
}

/** Grid for 2-4 KPI tiles (wraps automatically when narrow). */
export function KpiRow({ children, label }: { children: ReactNode; label?: string }) {
  return <section className="stats" aria-label={label ?? 'Kennzahlen'}>{children}</section>
}

/* ------------------------------------------------------------------ Structure */

/**
 * Page section with h2 and an optional intro sentence; card = as a tinted card. nav = short name for "Auf dieser Seite"
 * in the header (otherwise the heading up to the first colon, middle dot, dash or opening parenthesis).
 */
export function Section({ title, intro, id, card = false, nav, children }: {
  title: ReactNode; intro?: ReactNode; id?: string; card?: boolean; nav?: string; children: ReactNode
}) {
  return (
    <section className={card ? 'section card' : 'section'} id={id}>
      <h2 data-nav={nav}>{title}</h2>
      {intro && <p className="section-intro">{intro}</p>}
      {children}
    </section>
  )
}

/** Two-column grid for cards (single column below ~900 px). three = three columns. */
export function Grid({ children, three = false }: { children: ReactNode; three?: boolean }) {
  return <div className={three ? 'grid-3' : 'grid-2'}>{children}</div>
}

/* ------------------------------------------------------------------ Status */

/** Small status label - always with text (color alone never carries meaning). */
export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return <span className={`badge ${tone}`} title={title}>{children}</span>
}

/* ------------------------------------------------------------------ API states */

/** Text shown when the live data does not arrive. */
export const API_DOWN_TEXT = 'Die Live-Daten des Backends sind gerade nicht erreichbar.'

/**
 * Loading and error state for a useApi call; renders children(data) as soon as data is available.
 * This way a page never shows an empty table: without data a calm notice with "Erneut versuchen" appears.
 * If a reload fails, the last data stays visible (with a short notice).
 */
export function ApiState<T>({ api, children, what = 'die Daten', minHeight = 160 }: {
  api: ApiResult<T>; children: (data: T) => ReactNode; what?: string; minHeight?: number
}) {
  if (api.data !== undefined) {
    return (
      <>
        {api.error && (
          <p className="api-stale" role="status">
            Aktualisierung fehlgeschlagen – angezeigt wird der zuletzt geladene Stand.{' '}
            <button type="button" className="link-btn" onClick={api.reload}>Erneut versuchen</button>
          </p>
        )}
        {children(api.data)}
      </>
    )
  }
  if (api.error) {
    // Read endpoints: 404 (endpoint missing) and 5xx count as "not reachable"; only 400 is a business rejection.
    const e = api.error
    const down = e.unreachable || e.status === 404 || e.status >= 500
    return (
      <div className="api-error" role="alert" style={{ minHeight }}>
        <p className="api-error-title">{down ? API_DOWN_TEXT : e.serverMessage}</p>
        <p>
          {down
            ? `Sobald die REST-API wieder antwortet, erscheinen hier ${what}. Die Seite selbst funktioniert weiter.`
            : 'Die REST-API hat die Anfrage abgelehnt.'}
        </p>
        <p className="api-error-meta">
          <button type="button" className="btn small" onClick={api.reload} disabled={api.loading}>
            {api.loading ? 'Wird abgefragt …' : 'Erneut versuchen'}
          </button>
          <span>
            {api.url ? `GET ${api.url}` : ''}{e.status ? ` · HTTP ${e.status}` : ' · keine Antwort'}
            {down && e.serverMessage ? ` · ${e.serverMessage}` : ''}
          </span>
        </p>
      </div>
    )
  }
  return (
    <div className="api-loading" role="status" style={{ minHeight }}>
      <span className="api-spinner" aria-hidden="true" />Lade Live-Daten …
    </div>
  )
}

/* ------------------------------------------------------------------ Forms */

/** Labeled form field (label, control, optional hint). For custom controls: htmlFor = id. */
export function Field({ label, htmlFor, hint, children }: { label: ReactNode; htmlFor?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </div>
  )
}

/**
 * Number field. value is a string so that empty or invalid input can also reach the API
 * (which then answers with 400 and a German message). format shows the input in readable form ("= 5.000.000 €").
 */
export function NumberInput({ label, value, onChange, min, max, step = 1, unit, hint, format }: {
  label: string; value: string; onChange: (value: string) => void
  min?: number; max?: number; step?: number | 'any'; unit?: string; hint?: ReactNode; format?: (v: number) => string
}) {
  const id = useId()
  const n = Number(value)
  const echo = format && value.trim() !== '' && Number.isFinite(n) ? `= ${format(n)}` : null
  return (
    <Field label={label} htmlFor={id} hint={echo || hint ? <>{echo}{echo && hint ? ' · ' : null}{hint}</> : undefined}>
      <span className="input-unit">
        <input id={id} type="number" inputMode="decimal" value={value} min={min} max={max} step={step}
          onChange={(e) => onChange(e.target.value)} />
        {unit && <span aria-hidden="true">{unit}</span>}
      </span>
    </Field>
  )
}

/** Slider with the current value next to the label (format for the display). */
export function RangeInput({ label, value, onChange, min, max, step = 1, format = String, hint }: {
  label: string; value: number; onChange: (value: number) => void
  min: number; max: number; step?: number; format?: (v: number) => string; hint?: ReactNode
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id} className="range-label"><span>{label}</span><output htmlFor={id}>{format(value)}</output></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value}
        aria-valuetext={format(value)} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="range-scale" aria-hidden="true"><span>{format(min)}</span><span>{format(max)}</span></span>
      {hint && <small className="field-hint">{hint}</small>}
    </div>
  )
}

/** Select list. options as strings or { value, label }. */
export function Select({ label, value, onChange, options, hint }: {
  label: string; value: string; onChange: (value: string) => void
  options: (string | { value: string; label: string })[]; hint?: ReactNode
}) {
  const id = useId()
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => {
          const opt = typeof o === 'string' ? { value: o, label: o } : o
          return <option key={opt.value} value={opt.value}>{opt.label}</option>
        })}
      </select>
    </Field>
  )
}

/** Text field (maxLength 80, like the API validation). */
export function TextInput({ label, value, onChange, placeholder, hint, maxLength = 80 }: {
  label: string; value: string; onChange: (value: string) => void; placeholder?: string; hint?: ReactNode; maxLength?: number
}) {
  const id = useId()
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <input id={id} type="text" value={value} placeholder={placeholder} maxLength={maxLength} autoComplete="off"
        onChange={(e) => onChange(e.target.value)} />
    </Field>
  )
}

/* ------------------------------------------------------------------ Calculator */

/**
 * Live calculation via the REST API: form on the left, result on the right, the button "Berechnen" and the line
 * "Antwort der REST-API in 12 ms · GET /api/...". Pattern:
 *   const [path, setPath] = useState(build(defaults))   // computes once with the defaults on load
 *   const api = useApi<Result>(path)
 *   <CalcPanel title="..." api={api} onSubmit={() => setPath(build(form))} inputs={<>...fields...</>}>
 *     {(r) => ...result...}
 *   </CalcPanel>
 * Every submit triggers a new request (even for the same path). 400/404 show the API's German message.
 */
export function CalcPanel<T>({ title, intro, api, onSubmit, inputs, children, submitLabel = 'Berechnen', aside, paramLabels }: {
  title: ReactNode; intro?: ReactNode; api: ApiResult<T>; onSubmit: () => void
  inputs: ReactNode; children: (data: T) => ReactNode; submitLabel?: string; aside?: ReactNode
  /** German field names for parameters in API messages, e.g. { revenue: 'Jahresumsatz' } ("revenue" → "Jahresumsatz"). */
  paramLabels?: Record<string, string>
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit()
    api.reload()
  }
  const err = api.error
  return (
    <div className="card calc">
      <div className="calc-head">
        <h3>{title}</h3>
        {intro && <p className="section-intro">{intro}</p>}
      </div>
      <div className="calc-body">
        <form className="calc-form" onSubmit={submit} noValidate>
          {inputs}
          <div className="calc-actions">
            <button type="submit" className="btn primary" disabled={api.loading}>{api.loading ? 'Berechne …' : submitLabel}</button>
          </div>
          <p className="calc-meta" aria-live="polite">
            {api.loading && api.updatedAt === null ? 'Anfrage läuft …'
              : err?.unreachable ? 'REST-API nicht erreichbar'
              : api.ms !== null ? <>Antwort der REST-API in {fmtMs(api.ms)}</> : null}
            {api.url && <><br /><code>GET {api.url}</code></>}
          </p>
          {aside}
        </form>
        <div className={`calc-result${api.loading ? ' is-loading' : ''}`} aria-live="polite">
          {err ? (
            err.unreachable ? (
              <div className="api-error compact" role="alert">
                <p className="api-error-title">{API_DOWN_TEXT}</p>
                <p>Das Ergebnis kann gerade nicht berechnet werden. Bitte versuchen Sie es in einem Moment erneut.</p>
              </div>
            ) : (
              <div className="calc-reject" role="alert">
                <p className="calc-reject-title">Eingabe nicht verarbeitet</p>
                <p>{relabel(err.serverMessage ?? '', paramLabels)}</p>
                <p className="hint">Antwort der API: HTTP {err.status}</p>
              </div>
            )
          ) : api.data !== undefined ? children(api.data)
            : <div className="api-loading" role="status"><span className="api-spinner" aria-hidden="true" />Berechne …</div>}
        </div>
      </div>
    </div>
  )
}

/** Replaces parameter names inside „...“ quotes with German field names. */
function relabel(msg: string, labels?: Record<string, string>): string {
  if (!labels) return msg
  return msg.replace(/„([A-Za-z0-9_]+)[“"]/g, (m, k: string) => (labels[k] ? `„${labels[k]}“` : m))
}

/** Result row in the calculator: label on the left, value on the right (strong = highlighted). */
export function ResultRow({ label, value, strong = false }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className={strong ? 'result-row strong' : 'result-row'}>
      <span>{label}</span><span>{value}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ Code */

/** Monospace block for XML/JSON with a title bar (e.g. "SAP-IDoc (XML)"). */
export function CodeBlock({ code, title, lang }: { code: string; title?: ReactNode; lang?: string }) {
  return (
    <figure className="code-block">
      {(title || lang) && <figcaption><span>{title}</span>{lang && <small>{lang}</small>}</figcaption>}
      <pre tabIndex={0}><code>{code}</code></pre>
    </figure>
  )
}

/* ------------------------------------------------------------------ Tables */

/** Column of a DataTable. num = right-aligned with tabular figures. */
export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T, index: number) => ReactNode
  num?: boolean
  center?: boolean
  /** Minimum width of the column (CSS), e.g. "11rem" - prevents line breaks in name columns. */
  width?: string
  /** Column label in the stacked mobile view (default: header, if it is a string). */
  label?: string
}

/**
 * Table with a navy header row. stack = below 640 px as cards per row (with column labels),
 * otherwise horizontally scrollable. Empty list → empty text instead of an empty table.
 */
export function DataTable<T>({ columns, rows, rowKey, caption, stack = true, empty = 'Keine Einträge.' }: {
  columns: Column<T>[]; rows: T[]; rowKey: (row: T, index: number) => string
  caption?: ReactNode; stack?: boolean; empty?: ReactNode
}) {
  if (rows.length === 0) return <p className="hint">{empty}</p>
  const cls = (c: Column<T>) => (c.num ? 'num' : c.center ? 'c' : undefined)
  return (
    <div className={stack ? 'table-wrap stack' : 'table-wrap scroll-x'}>
      <table className={stack ? 'rtable' : undefined}>
        {caption && <caption>{caption}</caption>}
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={cls(c)} style={c.width ? { minWidth: c.width } : undefined}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey(r, i)}>
              {columns.map((c) => (
                <td key={c.key} className={cls(c)} data-label={c.label ?? (typeof c.header === 'string' ? c.header : '')}>
                  {stack ? <div className="td-content">{c.render(r, i)}</div> : c.render(r, i)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
