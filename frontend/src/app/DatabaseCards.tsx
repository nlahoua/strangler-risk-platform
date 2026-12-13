import type { ReactNode } from 'react'
import { bytes, dateTime, dec, int } from '../format'
import { HOSTING_LABEL, ServiceInfo } from '../serviceMap'
import { Badge } from '../ui'
import { viaGateway } from './env'

/**
 * Operations (ADR-0006): the product's database, the simulation and a sketch of the 1:1 coupling - browser → (gateway) →
 * product container → its own database in its own network. All values live from service-info.
 */

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="app-fact"><dt>{label}</dt><dd>{children}</dd></div>
}

export function DatabaseCard({ info }: { info: ServiceInfo }) {
  const db = info.database
  if (!db) {
    return (
      <div className="card">
        <h2 className="chart-title">Datenbank</h2>
        <p className="hint">Dieser Prozess hat keine eigene Datenbank: Im Monolithen (Ist-Zustand) liegen die Daten im Prozess.
          Eine Datenbank je Produkt gibt es erst im Zielbild mit einem Container je Produkt.</p>
      </div>
    )
  }
  const up = db.status === 'UP'
  return (
    <div className="card">
      <h2 className="chart-title">Datenbank dieses Produkts</h2>
      <dl className="app-facts">
        <Fact label="Container"><code>{db.container}</code></Fact>
        <Fact label="Hosting (simuliert)">
          <Badge tone={db.hosting === 'CLOUD_HOSTING' ? 'info' : 'neutral'}>{HOSTING_LABEL[db.hosting]}</Badge>{' '}
          <small>{db.location}</small>
        </Fact>
        <Fact label="Zustand">
          <Badge tone={up ? 'ok' : 'bad'}>{up ? 'erreichbar' : 'nicht erreichbar'}</Badge>
          {up && db.latencyMs !== null && <small>Ping {dec(db.latencyMs, 1)} ms</small>}
        </Fact>
        <Fact label="Verbindung">
          {db.tls === null ? '–' : db.tls
            ? <><Badge tone="ok">verschlüsselt</Badge> <small>{db.tlsVersion} · TLS-Pflicht</small></>
            : <><Badge tone="neutral">unverschlüsselt</Badge> <small>nur im isolierten Paar-Netz erreichbar</small></>}
        </Fact>
        <Fact label="Engine">{db.engine ?? '–'}</Fact>
        <Fact label="Schema-Version (Flyway)">{db.schemaVersion ? `V${db.schemaVersion}` : '–'}</Fact>
        <Fact label="Größe">{db.sizeBytes !== null ? bytes(db.sizeBytes) : '–'}</Fact>
        <Fact label="Verbindungspool">{int(db.pool.active)} aktiv · {int(db.pool.idle)} frei · höchstens {int(db.pool.max)}</Fact>
      </dl>
      {db.tables.length > 0 && (
        <div className="table-wrap scroll-x">
          <table>
            <thead><tr><th scope="col">Tabelle</th><th scope="col" className="num">Zeilen</th></tr></thead>
            <tbody>
              {db.tables.map((t) => <tr key={t.name}><th scope="row" style={{ fontWeight: 400 }}><code>{t.name}</code></th><td className="num">{int(t.rows)}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">
        Stand {dateTime(db.checkedAt)}. Die Datenbank hängt nur im Netz <code>db-{info.product}</code> zusammen mit diesem Container –
        kein anderes Produkt, nicht einmal das Gateway, kann sie erreichen. Die App verbindet sich mit einer eigenen Rolle ohne
        Administratorrechte.
      </p>
    </div>
  )
}

export function SimulationCard({ info }: { info: ServiceInfo }) {
  const sim = info.simulation
  if (!sim) return null
  return (
    <div className="card">
      <h2 className="chart-title">Simulation im Container</h2>
      <dl className="app-facts">
        <Fact label="Zustand"><Badge tone={sim.enabled ? 'ok' : 'neutral'}>{sim.enabled ? 'läuft' : 'abgeschaltet'}</Badge></Fact>
        <Fact label="Takt">alle {int(sim.intervalSeconds)} Sekunden</Fact>
        <Fact label="Zeitmaßstab">{sim.timeScale}</Fact>
        <Fact label="Takte gesamt">{int(sim.tick)}</Fact>
        <Fact label="Ereignisse seit Start">{int(sim.eventsSinceStart)}</Fact>
        <Fact label="Letztes Ereignis">{sim.lastEventAt ? dateTime(sim.lastEventAt) : '–'}</Fact>
      </dl>
      <p className="hint">
        Die Simulation erzeugt Geschäftsvorfälle mit der Fachlogik des Produkts und schreibt sie nur in die eigene Datenbank.
        Die REST-API bleibt schreibgeschützt. Ein Neustart des Containers setzt den Stand fort.
      </p>
    </div>
  )
}

/** Sketch of the coupling with the real names. */
export function CouplingSketch({ info }: { info: ServiceInfo }) {
  const db = info.database
  return (
    <div className="card">
      <h2 className="chart-title">Eine App, ein Container, eine Datenbank</h2>
      <ol className="app-chain" aria-label="Weg einer Anfrage">
        <li><strong>Browser</strong><span>diese App</span></li>
        {viaGateway() && <li><strong>Gateway</strong><span>/apps/{info.product}/ · /api/{info.product}/</span></li>}
        <li className="is-own"><strong>Container {info.product}</strong><span>Oberfläche · REST-API · Simulation</span></li>
        <li className={db ? 'is-own' : ''}>
          <strong>{db ? db.container : 'keine eigene Datenbank'}</strong>
          <span>{db ? `PostgreSQL · Netz db-${info.product}${db.tls ? ' · TLS' : ''}` : 'Daten im Prozess (Monolith)'}</span>
        </li>
      </ol>
    </div>
  )
}
