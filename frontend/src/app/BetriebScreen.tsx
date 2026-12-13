import { ReactNode, useEffect, useState } from 'react'
import { ApiResult } from '../api'
import { Meter } from '../charts'
import { dateTime, duration, int } from '../format'
import type { ServiceInfo } from '../serviceMap'
import { ApiState, Badge, CodeBlock } from '../ui'
import { CouplingSketch, DatabaseCard, SimulationCard } from './DatabaseCards'
import { viaGateway } from './env'
import { ProductApp } from './types'

/**
 * "Betrieb" (operations) screen: operational data of the process, origin of the UI, endpoints and the commands for the
 * demo. The UI requests its own entry file with HEAD; the container sets the X-Service-Instance header on every
 * response. If it matches the instance of the API, UI and API come from the same process.
 */

type UiOrigin = { state: 'wait' } | { state: 'ok'; instance: string | null } | { state: 'error' }

function useUiOrigin(): UiOrigin {
  const [origin, setOrigin] = useState<UiOrigin>({ state: 'wait' })
  useEffect(() => {
    const ctrl = new AbortController()
    // Entry file of the app relative to the current address: /apps/<slug>/ behind the gateway, / for direct access
    fetch(new URL('./', window.location.href).toString(), { method: 'HEAD', cache: 'no-store', signal: ctrl.signal })
      .then((r) => setOrigin({ state: 'ok', instance: r.headers.get('X-Service-Instance') }))
      .catch(() => { if (!ctrl.signal.aborted) setOrigin({ state: 'error' }) })
    return () => ctrl.abort()
  }, [])
  return origin
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="app-fact"><dt>{label}</dt><dd>{children}</dd></div>
}

function ProcessFacts({ info }: { info: ServiceInfo }) {
  const own = info.deployment === 'SERVICE'
  return (
    <div className="card">
      <h2 className="chart-title">Prozess, der dieses Produkt bedient</h2>
      <dl className="app-facts">
        <Fact label="Betriebsform">
          <Badge tone={own ? 'ok' : 'warn'}>{own ? 'eigener Container' : 'Monolith'}</Badge>
        </Fact>
        <Fact label="Instanz"><code>{info.instance}</code></Fact>
        <Fact label="Produkte im Prozess">
          {int(info.productsInProcess.length)} · {info.productsInProcess.join(', ')}
        </Fact>
        <Fact label="Fachliche Endpunkte im Prozess">{int(info.endpointsInProcess)}</Fact>
        <Fact label="Gestartet">{dateTime(info.startedAt)}</Fact>
        <Fact label="Laufzeit">{duration(info.uptimeSeconds)}</Fact>
        <Fact label="Laufzeitumgebung">Java {info.javaVersion} · Spring Boot {info.springBoot}</Fact>
        <Fact label="Heap">
          <Meter value={info.heapMaxMb ? info.heapUsedMb / info.heapMaxMb : 0} label="Heap-Belegung" size="sm" showValue={false} />
          <small>{int(info.heapUsedMb)} von {int(info.heapMaxMb)} MB belegt</small>
        </Fact>
      </dl>
      <p className="hint">
        {own
          ? 'Der Prozess kennt nur dieses eine Produkt – welche Produkte ein Prozess bedient, bestimmt allein sein Klassenpfad.'
          : 'Der Container dieses Produkts antwortet gerade nicht; das Gateway hat die API an den Monolithen übergeben.'}
      </p>
    </div>
  )
}

function OriginCard({ info }: { info?: ServiceInfo }) {
  const origin = useUiOrigin()
  const gateway = viaGateway()
  const address = `${window.location.origin}${window.location.pathname}`
  let verdict: ReactNode = 'Wird geprüft …'
  if (origin.state === 'error') verdict = 'Die Startdatei der Oberfläche konnte nicht erneut abgefragt werden.'
  if (origin.state === 'ok') {
    if (!origin.instance) verdict = 'Die Antwort trägt keine Instanz-Kennung (z. B. im Entwicklungsserver).'
    else if (info && origin.instance === info.instance) {
      verdict = <><Badge tone="ok">derselbe Prozess</Badge> Oberfläche und REST-API kommen aus Instanz <code>{origin.instance}</code>.</>
    } else {
      verdict = <><Badge tone="warn">verschiedene Prozesse</Badge> Oberfläche aus Instanz <code>{origin.instance}</code>, API aus Instanz <code>{info?.instance ?? '–'}</code>.</>
    }
  }
  return (
    <div className="card">
      <h2 className="chart-title">Woher die Oberfläche kommt</h2>
      <dl className="app-facts">
        <Fact label="Geladen von"><code className="app-wrap">{address}</code></Fact>
        <Fact label="Zugang">
          {gateway
            ? 'über das API-Gateway (Pfad /apps/…) – auf dem Live-Server mit HTTPS'
            : 'direkt über den Port des Containers – ohne Gateway, ohne Dashboard'}
        </Fact>
        <Fact label="Prüfung">{verdict}</Fact>
      </dl>
      <p className="hint">
        Die App wird vom Spring-Boot-Prozess des Produkts ausgeliefert, nicht vom Dashboard. Läuft der Container nicht, gibt es
        die App nicht – das Gateway zeigt dann einen Hinweis statt auf den Monolithen auszuweichen.
      </p>
    </div>
  )
}

export default function BetriebScreen({ app, info }: { app: ProductApp; info: ApiResult<ServiceInfo> }) {
  const { meta } = app
  const port = meta.app.port
  return (
    <>
      <ApiState api={info} what="die Betriebsdaten des Prozesses">
        {(i) => (
          <>
            <CouplingSketch info={i} />
            <ProcessFacts info={i} />
            <div className="grid-2">
              <DatabaseCard info={i} />
              <SimulationCard info={i} />
            </div>
          </>
        )}
      </ApiState>
      <div className="grid-2">
        <OriginCard info={info.data} />
        <div className="card">
          <h2 className="chart-title">REST-API dieses Produkts</h2>
          <ul className="app-endpoints">
            {[...app.endpoints, { path: `${meta.apiBase}/service-info`, label: 'Betriebsdaten des Prozesses (diese Seite)' }].map((e) => (
              <li key={e.path}>
                <a href={e.path} target="_blank" rel="noopener">GET {e.path}</a>
                <span>{e.label}</span>
              </li>
            ))}
          </ul>
          <p className="hint">Nur lesende Endpunkte; Rechen-Endpunkte nehmen Parameter in der Adresse entgegen. Der Link öffnet die Rohantwort (JSON).</p>
        </div>
      </div>
      <div className="card">
        <h2 className="chart-title">Eigenständigkeit vorführen</h2>
        <div className="app-steps">
          <div>
            <p className="s-card-title">1 · Container anhalten</p>
            <CodeBlock code={`docker compose stop ${meta.slug}`} />
            <p className="hint">Diese App ist danach nicht mehr erreichbar; das Gateway zeigt unter /apps/{meta.slug}/ einen Hinweis. Das Cockpit im Dashboard läuft über den Monolithen weiter, die übrigen neun Apps sind unberührt.</p>
          </div>
          <div>
            <p className="s-card-title">2 · Container wieder starten</p>
            <CodeBlock code={`docker compose --profile services up -d --wait ${meta.slug}`} />
            <p className="hint">Nach wenigen Sekunden ist die App zurück – ohne Neustart des Gateways.</p>
          </div>
          <div>
            <p className="s-card-title">3 · Direkt öffnen, ohne Gateway</p>
            <CodeBlock code={`docker compose -f docker-compose.yml -f deploy/docker-compose.direct.yml --profile services up -d --wait\n# danach: http://localhost:${port}/`} />
            <p className="hint">Nur für die lokale Vorführung: Der Container veröffentlicht dann Port {port}. Selbst wenn Dashboard und Monolith gestoppt sind (<code>docker compose stop frontend backend</code>), bleibt die App bedienbar.</p>
          </div>
        </div>
      </div>
    </>
  )
}
