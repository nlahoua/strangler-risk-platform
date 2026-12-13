import { useApi } from '../api'
import { int, time } from '../format'
import { ApiState, Badge } from '../ui'

/** Response of /api/<product>/activity (backend/common .../db/ActivityController.java). */
interface Activity {
  product: string
  source: 'DATABASE' | 'IN_MEMORY'
  events: { id: number; at: string; kind: string; title: string; severity: 'INFO' | 'WARN' | 'CRIT' }[]
}

const SEVERITY: Record<string, { label: string; tone: 'neutral' | 'warn' | 'bad' }> = {
  INFO: { label: 'Info', tone: 'neutral' },
  WARN: { label: 'Warnung', tone: 'warn' },
  CRIT: { label: 'kritisch', tone: 'bad' },
}

/**
 * "Live-Aktivität" (ADR-0006): the latest business events of the simulation from the product's database, refreshed
 * every 5 s while the tab is visible. The monolith has no database of its own and no simulation.
 */
export default function ActivityFeed({ apiBase }: { apiBase: string }) {
  const api = useApi<Activity>(`${apiBase}/activity?limit=8`, { refreshMs: 5_000 })
  return (
    <div className="card app-feed">
      <h2 className="chart-title">Live-Aktivität</h2>
      <p className="chart-sub">Simulierte Geschäftsvorfälle aus der eigenen Datenbank · neueste zuerst · aktualisiert alle 5 Sekunden</p>
      <ApiState api={api} what="die jüngsten Ereignisse" minHeight={80}>
        {(a) => a.source === 'IN_MEMORY'
          ? <p className="hint">Dieser Prozess hat keine eigene Datenbank (Monolith) – die Simulation läuft nur im Container des Produkts.</p>
          : a.events.length === 0
            ? <p className="hint">Noch keine Ereignisse – der erste Simulationstakt folgt in wenigen Sekunden.</p>
            : (
              <ol className="app-feed-list" aria-live="polite">
                {a.events.map((e) => (
                  <li key={e.id}>
                    <time dateTime={e.at}>{time(e.at)}</time>
                    <Badge tone={SEVERITY[e.severity]?.tone ?? 'neutral'}>{SEVERITY[e.severity]?.label ?? e.severity}</Badge>
                    <span>{e.title}</span>
                  </li>
                ))}
              </ol>
            )}
      </ApiState>
      {api.data && api.data.source === 'DATABASE' && (
        <p className="hint" style={{ margin: '.5rem 0 0' }}>{int(api.data.events.length)} jüngste Ereignisse · Quelle: Tabelle „activity“</p>
      )}
    </div>
  )
}
