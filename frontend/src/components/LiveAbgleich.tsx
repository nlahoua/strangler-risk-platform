import { Link } from 'react-router-dom'
import type { Compliance, LiveCheckId } from '../compliance'
import type { LiveSummary } from '../legalLive'
import { Badge } from '../ui'

/**
 * Card "Technischer Live-Abgleich mit dem Docker-Netzwerk" (technical live check against the Docker network) and the
 * live badge on individual requirements. The values come from legalLive.ts (the same gateway requests as the
 * "Netzwerk" page). Without a running backend the card shows a calm notice; all other content comes from the
 * evaluated workbook.
 */

/** Live badge of a requirement (only if it has a live check). */
export function LiveBadge({ summary, id }: { summary: LiveSummary; id: LiveCheckId | null }) {
  if (!id) return null
  const r = summary.results[id]
  return <Badge tone={r.tone} title={r.text}>Live: {r.badge}</Badge>
}

export default function LiveAbgleich({ data, summary, headingLevel = 2, intro = true }: {
  data: Compliance; summary: LiveSummary; headingLevel?: 2 | 3; intro?: boolean
}) {
  const H = headingLevel === 2 ? 'h2' : 'h3'
  const state = summary.waiting ? 'wait' : summary.reachable ? 'up' : 'down'
  const anzahl = (id: LiveCheckId) => data.anforderungen.filter((a) => a.live_check === id).length
  return (
    <section className="card l-live" aria-labelledby="live-abgleich">
      <div className="platform-head">
        <H id="live-abgleich" style={{ margin: 0 }} data-nav="Live-Abgleich">Technischer Live-Abgleich mit dem Docker-Netzwerk</H>
        <span className="status-line" role="status">
          <i className={`status-dot ${state}`} aria-hidden="true" />
          {state === 'wait' ? 'Abfrage läuft …' : state === 'up' ? 'Gateway antwortet · alle 5 s' : 'Backend nicht erreichbar'}
        </span>
      </div>
      {intro && (
        <p className="hint" style={{ margin: '.2rem 0 .8rem' }}>
          Dokumentierte Nachweise und laufende Container im Vergleich: Die Seite fragt wie die{' '}
          <Link to="/netzwerk">Netzwerkkarte</Link> über das Gateway <code>/api/&lt;produkt&gt;/service-info</code>,{' '}
          <code>/api/platform/info</code>, Prometheus und Grafana ab – ohne eigenen Container und ohne Zugriff auf die
          Paar-Netze der Datenbanken (ADR-0005, ADR-0006).
        </p>
      )}
      {state === 'down' && (
        <p className="down-note" role="status" style={{ margin: '0 0 .8rem' }}>
          <strong>Docker-Backend derzeit nicht erreichbar</strong>
          <span>Anzeige basiert auf der ausgewerteten Arbeitsmappe (compliance.json); die Live-Prüfung läuft weiter.</span>
        </p>
      )}
      <ul className="l-live-list">
        {data.live_checks.map((c) => {
          const r = summary.results[c.id]
          return (
            <li key={c.id}>
              <div className="l-live-title">
                <strong>{c.titel}</strong>
                <small>{c.bezug} · prüft {anzahl(c.id)} Anforderungen</small>
              </div>
              <div className="l-live-result">
                <Badge tone={r.tone}>{r.badge}</Badge>
                <span>{r.text}</span>
              </div>
              {r.items.length > 0 && !summary.waiting && (
                <ul className="l-live-items" aria-label={`Einzelergebnisse ${c.titel}`}>
                  {r.items.map((it) => (
                    <li key={it.slug} className={`is-${it.state}`} title={it.note}>
                      <i aria-hidden="true" /><span>{it.name}<span className="l-live-word">: {it.word}</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
