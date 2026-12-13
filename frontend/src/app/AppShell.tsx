import { Component, ErrorInfo, ReactNode, useEffect } from 'react'
import { NavLink, Navigate, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiResult, qs, useApi } from '../api'
import { duration } from '../format'
import type { ServiceInfo } from '../serviceMap'
import ActivityFeed from './ActivityFeed'
import BetriebScreen from './BetriebScreen'
import { DISCLAIMER, viaGateway } from './env'
import { ProductApp } from './types'

/**
 * Frame of a standalone product app: header with container indicator, navigation with four screens, footer with a
 * notice. The app runs in its product's container - behind the gateway under /apps/<slug>/ or directly via the
 * container's port (overlay deploy/docker-compose.direct.yml). Routing uses the hash (#/liste ...) so that both base
 * paths work without a server-side fallback rule.
 */

/** Header indicator: who is answering this product's API right now? */
function ContainerBadge({ api }: { api: ApiResult<ServiceInfo> }) {
  const info = api.data
  let tone: 'ok' | 'warn' | 'bad' | 'wait' = 'wait'
  let text: ReactNode = 'Container wird abgefragt …'
  if (api.error || (!info && api.updatedAt)) {
    tone = 'bad'
    text = 'Backend nicht erreichbar'
  } else if (info && info.deployment === 'SERVICE' && info.database?.status === 'DOWN') {
    tone = 'bad'
    text = <>Eigener Container · <strong>Datenbank nicht erreichbar</strong><span className="app-badge-sub"> ({info.database.container})</span></>
  } else if (info && info.deployment === 'SERVICE') {
    tone = 'ok'
    text = <>Eigener Container · Instanz <code>{info.instance}</code>
      {info.database && <span className="app-badge-sub"> · Datenbank {info.database.container}</span>}
      <span className="app-badge-sub"> · läuft seit {duration(info.uptimeSeconds)}</span></>
  } else if (info) {
    tone = 'warn'
    text = <>API wird gerade vom Monolithen beantwortet (Instanz <code>{info.instance}</code>)</>
  }
  return (
    <p className={`app-badge is-${tone}`} role="status" aria-live="polite">
      <span className="app-dot" aria-hidden="true" />{text}
    </p>
  )
}

/** Error boundary per screen: an error never takes down the whole app. */
class ScreenBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Bildschirm „${this.props.label}" konnte nicht dargestellt werden`, error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="api-error" role="alert">
        <p className="api-error-title">Dieser Bildschirm konnte nicht dargestellt werden. Die übrigen Bereiche funktionieren weiter.</p>
        <p className="api-error-meta">
          <button type="button" className="btn small" onClick={() => window.location.reload()}>Neu laden</button>
          <span>{this.state.error.message}</span>
        </p>
      </div>
    )
  }
}

/** One screen: heading, introduction, page title in the tab, its own error boundary. */
function Screen({ app, label, lead, children }: { app: ProductApp; label: string; lead: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${label} · ${app.meta.name}`
    window.scrollTo(0, 0)
  }, [label, app.meta.name])
  return (
    <section className="app-screen" aria-labelledby="app-screen-title">
      <h1 id="app-screen-title">{label}</h1>
      <p className="lead">{lead}</p>
      <ScreenBoundary key={label} label={label}>{children}</ScreenBoundary>
    </section>
  )
}

function FunctionScreen({ app }: { app: ProductApp }) {
  const [params] = useSearchParams()
  const key = params.toString()
  return (
    <Screen app={app} label={app.meta.app.functionLabel}
      lead={key
        ? 'Werte aus der Arbeitsliste übernommen und sofort über die REST-API berechnet. Ändern Sie die Eingaben und rechnen Sie erneut.'
        : `Live-Berechnung über die REST-API dieses Containers. Aus der Liste „${app.meta.app.listLabel}“ lässt sich jede Zeile übernehmen.`}>
      {/* key: a new take-over resets the form and computes immediately */}
      <app.Function key={key} params={params} />
    </Screen>
  )
}

export default function AppShell({ app }: { app: ProductApp }) {
  const { meta } = app
  const navigate = useNavigate()
  const info = useApi<ServiceInfo>(`${meta.apiBase}/service-info`, { refreshMs: 10000 })
  const gateway = viaGateway()
  const linkClass = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '')
  const pick = (params: Record<string, string | number>) => navigate(`/funktion?${qs(params)}`)

  return (
    <div className="app">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="app-brand">
            <p className="app-name">{meta.name}<span className="app-subtitle">{meta.app.subtitle}</span></p>
            <p className="app-segment">{meta.segment} · Demonstrator, synthetische Daten</p>
          </div>
          <ContainerBadge api={info} />
        </div>
        <nav className="app-nav" aria-label={`Navigation ${meta.name}`}>
          <div className="app-nav-inner">
            <NavLink to="/" end className={linkClass}>Übersicht</NavLink>
            <NavLink to="/liste" className={linkClass}>{meta.app.listLabel}</NavLink>
            <NavLink to="/funktion" className={linkClass}>{meta.app.functionLabel}</NavLink>
            <NavLink to="/betrieb" className={({ isActive }) => `app-nav-ops ${linkClass({ isActive })}`}>Betrieb</NavLink>
          </div>
        </nav>
      </header>

      <main className="app-main page" id="inhalt">
        <Routes>
          <Route path="/" element={
            <Screen app={app} label="Übersicht" lead={meta.aufgabe}>
              <ActivityFeed apiBase={meta.apiBase} />
              <app.Overview />
            </Screen>
          } />
          <Route path="/liste" element={
            <Screen app={app} label={meta.app.listLabel}
              lead={`Sortiert nach Dringlichkeit. Mit der Aktion am Zeilenende übernehmen Sie die Werte einer Zeile in „${meta.app.functionLabel}“.`}>
              <app.List onPick={pick} />
            </Screen>
          } />
          <Route path="/funktion" element={<FunctionScreen app={app} />} />
          <Route path="/betrieb" element={
            <Screen app={app} label="Betrieb"
              lead="Nachweis der Eigenständigkeit: Oberfläche und REST-API dieses Produkts kommen aus einem eigenen Container. Die Angaben stammen live aus dem Prozess.">
              <BetriebScreen app={app} info={info} />
            </Screen>
          } />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <footer className="app-footer">
        <div className="app-footer-inner">
          <p className="disclaimer"><strong>Illustrativ:</strong> {DISCLAIMER}</p>
          {gateway && (
            <p className="app-back">
              <a href="/">Transformations-Dashboard</a>
              <span aria-hidden="true"> · </span>
              <a href={`/${meta.slug}`}>Cockpit {meta.name} im Dashboard</a>
              <span aria-hidden="true"> · </span>
              <a href="/betrieb#apps">Alle Produkt-Apps</a>
            </p>
          )}
        </div>
      </footer>
    </div>
  )
}
