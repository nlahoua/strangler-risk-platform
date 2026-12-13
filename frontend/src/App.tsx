import {
  Component, ComponentType, ErrorInfo, LazyExoticComponent, ReactNode, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState,
} from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { PAGES, storyIndex, storyPage } from './shell/nav'
import { ShellApi, ShellContext } from './shell/sections'
import Sidebar from './shell/Sidebar'
import StoryNav from './shell/StoryNav'
import Topbar from './shell/Topbar'
import './shell/shell.css'

/**
 * App frame: sidebar, header (breadcrumbs, "Auf dieser Seite", search, live indicator, present), pages loaded lazily
 * via React.lazy, an error boundary per route (a broken page never takes down the whole app), story navigation in the
 * page footer, scroll to top and page title on route change. Navigation model: shell/nav.ts.
 */

const COMPONENTS: Record<string, LazyExoticComponent<ComponentType>> = {
  '/': lazy(() => import('./pages/Overview')),
  '/ist-analyse': lazy(() => import('./pages/Baseline')),
  '/kpi-verlauf': lazy(() => import('./pages/KpiTrends')),
  '/praesentation': lazy(() => import('./pages/Presentation')),
  '/technologie-radar': lazy(() => import('./pages/TechRadar')),
  '/zielarchitektur': lazy(() => import('./pages/Architecture')),
  '/roadmap': lazy(() => import('./pages/Roadmap')),
  '/betrieb': lazy(() => import('./pages/Operations')),
  '/netzwerk': lazy(() => import('./pages/Network')),
  /** "Legals" area: regulation of the containers of this Docker stack (Excel chain + live check through the gateway). */
  '/regulatorik-radar': lazy(() => import('./pages/RegulatorikRadar')),
  '/regulatorik-umsetzung': lazy(() => import('./pages/RegulatorikUmsetzung')),
  '/trade-credit': lazy(() => import('./pages/TradeCredit')),
  '/pos-credit': lazy(() => import('./pages/PosCredit')),
  '/loan-origination': lazy(() => import('./pages/LoanOrigination')),
  '/credit-underwriting': lazy(() => import('./pages/CreditUnderwriting')),
  '/surety-bonds': lazy(() => import('./pages/SuretyBonds')),
  '/integration-hub': lazy(() => import('./pages/IntegrationHub')),
  '/statement-analytics': lazy(() => import('./pages/StatementAnalytics')),
  '/partner-compliance': lazy(() => import('./pages/PartnerCompliance')),
  '/default-scoring': lazy(() => import('./pages/DefaultScoring')),
  '/syndicate-desk': lazy(() => import('./pages/SyndicateDesk')),
}

/** Notice page when the container of a product app is not running (the gateway then serves the dashboard, ADR-0005). */
const AppOffline = lazy(() => import('./pages/AppOffline'))
/** Search & jump (Ctrl + K) - loaded only on first open. */
const CommandPalette = lazy(() => import('./shell/CommandPalette'))
const SITE = 'Enterprise Risk Platform — Cloud-Native Strangler Transformation'

/** Error boundary per route: shows a calm notice instead of an empty page; resets on route change. */
class RouteBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`Seite „${this.props.label}" konnte nicht dargestellt werden`, error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <article className="page">
        <p className="kicker">{this.props.label}</p>
        <h1>Diese Seite konnte nicht dargestellt werden</h1>
        <div className="api-error" role="alert">
          <p className="api-error-title">Beim Aufbau der Seite ist ein Fehler aufgetreten. Die übrigen Bereiche funktionieren weiter.</p>
          <p className="api-error-meta">
            <button type="button" className="btn small" onClick={() => window.location.reload()}>Seite neu laden</button>
            <Link to="/">Zum Überblick</Link>
            <span>{this.state.error.message}</span>
          </p>
        </div>
      </article>
    )
  }
}

/**
 * On route change, scroll to the top and set the page title. With a jump mark (#budget, #trend ...), scroll to the
 * target as soon as the page has rendered it - after loading its data (up to 4 s).
 */
function RouteEffects() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const page = PAGES.find((p) => p.path === pathname)
    document.title = page && page.path !== '/' ? `${page.label} · ${SITE}` : SITE
  }, [pathname])
  useEffect(() => {
    window.scrollTo(0, 0)
    if (!hash) return
    const id = decodeURIComponent(hash.slice(1))
    let tries = 0
    const timer = window.setInterval(() => {
      const el = document.getElementById(id)
      if (el || ++tries > 40) {
        window.clearInterval(timer)
        el?.scrollIntoView({ block: 'start' })
      }
    }, 100)
    return () => window.clearInterval(timer)
  }, [pathname, hash])
  return null
}

function Loader() {
  return <div className="api-loading page-loading" role="status"><span className="api-spinner" aria-hidden="true" />Lade Seite …</div>
}

/** Keyboard shortcuts do not apply while someone is typing or a control uses the arrow keys itself. */
function typing(e: KeyboardEvent): boolean {
  const t = e.target
  if (!(t instanceof Element)) return false
  return (t instanceof HTMLElement && t.isContentEditable) || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)
    || !!t.closest('svg, [role="slider"], [role="listbox"], [role="tablist"], [role="radiogroup"]')
}

export default function App() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [main, setMain] = useState<HTMLElement | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [presenting, setPresentingState] = useState(false)
  const viaFullscreen = useRef(false)

  // Presentation mode: sidebar off, story progress in the header, full screen (part of the same user gesture)
  const setPresenting = useCallback((on: boolean) => {
    setPresentingState(on)
    const el = document.documentElement
    if (on && !document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen().then(() => { viaFullscreen.current = true }).catch(() => { viaFullscreen.current = false })
    } else if (!on && document.fullscreenElement && document.exitFullscreen) {
      viaFullscreen.current = false
      document.exitFullscreen().catch(() => undefined)
    }
  }, [])

  // Esc in full screen also ends presentation mode
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement && viaFullscreen.current) {
        viaFullscreen.current = false
        setPresentingState(false)
      }
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  useEffect(() => { setNavOpen(false) }, [pathname])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
        return
      }
      if (searchOpen || e.defaultPrevented) return
      if (e.key === 'Escape') {
        if (navOpen) setNavOpen(false)
        else if (presenting) setPresenting(false)
        return
      }
      if (!presenting || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || typing(e)) return
      const i = storyIndex(pathname)
      const target = e.key === 'ArrowRight' ? storyPage(i + 1) : e.key === 'ArrowLeft' ? storyPage(i - 1) : undefined
      if (target) {
        e.preventDefault()
        navigate(target.path)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, navOpen, presenting, pathname, navigate, setPresenting])

  const shell: ShellApi = useMemo(() => ({ presenting, setPresenting, openSearch: () => setSearchOpen(true) }), [presenting, setPresenting])
  const cls = ['layout', presenting && 'is-presenting', navOpen && 'nav-open'].filter(Boolean).join(' ')

  return (
    <ShellContext.Provider value={shell}>
      <a href="#inhalt" className="skip-link">Zum Inhalt springen</a>
      <div className={cls}>
        <RouteEffects />
        <Sidebar id="hauptnavigation" open={navOpen} onNavigate={() => setNavOpen(false)} />
        {navOpen && <div className="nav-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}
        <div className="workspace">
          <Topbar main={main} navOpen={navOpen} onToggleNav={() => setNavOpen((v) => !v)} onSearch={() => setSearchOpen(true)}
            presenting={presenting} onPresent={setPresenting} />
          <main className="content" id="inhalt" ref={setMain} tabIndex={-1}>
            <Routes>
              {PAGES.map((p) => {
                const El = COMPONENTS[p.path]
                return (
                  <Route key={p.path} path={p.path} element={
                    <RouteBoundary key={pathname} label={p.label}>
                      <Suspense fallback={<Loader />}><El /></Suspense>
                    </RouteBoundary>
                  } />
                )
              })}
              <Route path="/apps/:slug/*" element={
                <RouteBoundary key={pathname} label="Produkt-App">
                  <Suspense fallback={<Loader />}><AppOffline /></Suspense>
                </RouteBoundary>
              } />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            <StoryNav />
          </main>
        </div>
      </div>
      {searchOpen && (
        <Suspense fallback={null}>
          <CommandPalette main={main} onClose={() => setSearchOpen(false)} presenting={presenting} setPresenting={setPresenting} />
        </Suspense>
      )}
    </ShellContext.Provider>
  )
}
