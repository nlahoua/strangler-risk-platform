import { Anteile, STATUSES, STATUS_LABEL, pct } from './baseline'

/** 100% bar red/amber/green with labels (from 8%) and a tooltip per segment. */
export function StatusBar({ label, anteile, sub }: { label: string; anteile: Anteile; sub?: string }) {
  return (
    <div className="sbar">
      <div className="sbar-label">
        <span>{label}</span>
        {sub && <small>{sub}</small>}
      </div>
      <div className="sbar-track" role="img"
        aria-label={`${label}: ${STATUSES.map((s) => `${STATUS_LABEL[s]} ${pct(anteile[s])}`).join(', ')}`}>
        {STATUSES.map((s) => anteile[s] > 0.004 && (
          <div key={s} className={`seg seg-${s === 'GRÜN' ? 'GRUEN' : s}`} style={{ width: `${anteile[s] * 100}%` }}
            title={`${label} · ${STATUS_LABEL[s]}: ${pct(anteile[s])}`}>
            {anteile[s] >= 0.08 ? pct(anteile[s]) : ''}
          </div>
        ))}
      </div>
    </div>
  )
}

export function StatusLegend() {
  return (
    <div className="legend">
      {STATUSES.map((s) => (
        <span key={s}><i className={`dot seg-${s === 'GRÜN' ? 'GRUEN' : s}`} />{STATUS_LABEL[s]}</span>
      ))}
    </div>
  )
}

export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="stat">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

/** Notice line "Illustrativ: ..." - mandatory on every page with figures (text without a final full stop). */
export function Disclaimer({ text }: { text: string }) {
  return <p className="disclaimer"><strong>Illustrativ:</strong> {text}.</p>
}

/** Loading/error state for static files (useJson). For the live API, use ApiState from ui.tsx. */
export function Loading({ error }: { error?: string }) {
  return error
    ? <p className="api-error compact" role="alert">Die Auswertungsdaten konnten nicht geladen werden ({error}).</p>
    : <div className="api-loading" role="status"><span className="api-spinner" aria-hidden="true" />Lade Daten …</div>
}
