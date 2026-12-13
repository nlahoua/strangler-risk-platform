import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useApi } from '../api'
import { appPath, productBySlug } from '../data/products'
import { duration } from '../format'
import type { ServiceInfo } from '../serviceMap'
import { Badge, CodeBlock } from '../ui'
import './s-strategy.css'

/**
 * Notice page under /apps/<product>/ (ADR-0005). The gateway forwards this address to the product's container; if the
 * container is not running, the gateway answers with 503 and serves the dashboard instead, which explains here why the
 * app is currently unavailable. The page polls every 5 s and offers "App öffnen" as soon as the container is back.
 */
export default function AppOffline() {
  const { slug = '' } = useParams()
  const product = productBySlug(slug)
  const info = useApi<ServiceInfo>(product ? `${product.apiBase}/service-info` : null, { refreshMs: 5000 })

  useEffect(() => {
    document.title = product ? `App nicht gestartet · ${product.name}` : 'Unbekannte App'
  }, [product])

  if (!product) {
    return (
      <article className="page">
        <p className="kicker">Eigenständige Produkt-Apps</p>
        <h1>Unbekannte App</h1>
        <p className="lead">Unter „/apps/{slug}/“ gibt es keine Produkt-App.</p>
        <p><Link to="/betrieb#apps">Zur Liste der Produkt-Apps</Link></p>
      </article>
    )
  }

  const d = info.data
  const back = d?.deployment === 'SERVICE'
  const start = `docker compose --profile services up -d --wait ${product.slug}`
  return (
    <article className="page">
      <p className="kicker">Eigenständige Produkt-App · {product.name}</p>
      <h1>{back ? `${product.name} läuft wieder im eigenen Container` : `Die App ${product.name} ist gerade nicht gestartet`}</h1>
      <p className="lead">
        Die App „{product.name} · {product.app.subtitle}“ wird vom Container des Produkts ausgeliefert – zusammen mit seiner
        REST-API. Läuft der Container nicht, gibt es die App nicht; das Gateway weicht für Oberflächen bewusst nicht auf den
        Monolithen aus.
      </p>

      <div className="card s-offline">
        <p className="s-card-title">Wer beantwortet die API von {product.name} gerade?</p>
        {back ? (
          <p><Badge tone="ok">eigener Container</Badge> Instanz <code>{d.instance}</code>, läuft seit {duration(d.uptimeSeconds)}.</p>
        ) : d && !info.error ? (
          <p>
            <Badge tone="warn">Monolith</Badge> Die API läuft weiter im modularen Monolithen (Instanz <code>{d.instance}</code>,
            {' '}{d.productsInProcess.length} Produkte in einem Prozess) – das Cockpit im Dashboard funktioniert deshalb weiter.
          </p>
        ) : info.error ? (
          <p><Badge tone="bad">niemand</Badge> Weder der Container noch der Monolith antworten.</p>
        ) : (
          <p className="hint">Wird abgefragt …</p>
        )}
        <div className="actions compact">
          {back
            ? <a className="btn primary" href={appPath(product.slug)}>App öffnen</a>
            : <span className="hint">Diese Seite prüft alle 5 Sekunden und bietet „App öffnen“ an, sobald der Container läuft.</span>}
          <Link className="btn" to={`/${product.slug}`}>Cockpit {product.name}</Link>
          <Link className="btn" to="/betrieb#apps">Alle Produkt-Apps</Link>
        </div>
      </div>

      {!back && (
        <div className="card">
          <p className="s-card-title">Container starten</p>
          <CodeBlock code={start} />
          <p className="hint">
            Das Gateway erkennt den neuen Container nach spätestens 2 Sekunden; ein Neustart des Gateways ist nicht nötig.
            Alle zehn Produkte auf einmal: <code>docker compose --profile services up -d --wait</code>
          </p>
        </div>
      )}
    </article>
  )
}
