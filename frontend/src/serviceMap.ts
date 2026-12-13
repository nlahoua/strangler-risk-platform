import { useEffect, useRef, useState } from 'react'
import { ApiError, get } from './api'
import { PRODUCTS } from './data/products'

/**
 * Service map: asks the API gateway, for each product, which process serves it
 * (GET /api/<product>/service-info). Nginx forwards to the product container if it is running, otherwise to the
 * monolith - so the responses show live how the platform is currently sliced.
 */

/** Response of /api/<product>/service-info (see backend/common .../platform/ServiceInfo.java). */
export interface ServiceInfo {
  product: string
  productName: string
  /** MONOLITH = several products in this process, SERVICE = own process */
  deployment: 'MONOLITH' | 'SERVICE'
  /** Identifier of the process; same identifier = same process */
  instance: string
  productsInProcess: string[]
  endpointsInProcess: number
  javaVersion: string
  springBoot: string
  startedAt: string
  uptimeSeconds: number
  heapUsedMb: number
  heapMaxMb: number
  /** The product's own database (ADR-0006); null in the monolith */
  database: DatabaseInfo | null
  /** Simulation in the container; null in the monolith */
  simulation: SimulationInfo | null
}

/** Operational data of the product database (backend/common .../db/DatabaseInfoService.java). */
export interface DatabaseInfo {
  /** Container name, e.g. "CloudHosting_partner-compliance-db" */
  container: string
  /** simulated hosting class */
  hosting: 'ON_PREMISES' | 'CLOUD_HOSTING'
  location: string
  status: 'UP' | 'DOWN'
  engine: string | null
  tls: boolean | null
  tlsVersion: string | null
  schemaVersion: string | null
  sizeBytes: number | null
  latencyMs: number | null
  tables: { name: string; rows: number }[]
  pool: { active: number; idle: number; max: number }
  checkedAt: string
}

/** State of the simulation in the product container (backend/common .../db/SimulationEngine.java). */
export interface SimulationInfo {
  enabled: boolean
  intervalSeconds: number
  tick: number
  eventsSinceStart: number
  lastEventAt: string | null
  timeScale: string
}

/** Label of the hosting class. */
export const HOSTING_LABEL: Record<DatabaseInfo['hosting'], string> = { ON_PREMISES: 'On-Premises', CLOUD_HOSTING: 'Cloud-Hosting' }

/** Result of one request per product; ms = response time measured in the browser. */
export interface Probe { slug: string; name: string; ok: boolean; info?: ServiceInfo; ms: number | null; status?: number }

/** A running process with the products the gateway currently routes to it. */
export interface ProcessGroup {
  instance: string
  /** Monolith = the process contains several product modules */
  monolith: boolean
  info: ServiceInfo
  /** Products currently answered by this process */
  served: Probe[]
}

export interface ServiceMapState {
  probes: Probe[]
  /** Time of the last complete round of requests (ms since epoch), or null before the first one */
  updatedAt: number | null
  /** Median response time per round of requests (null = no response), the last 24 rounds */
  history: (number | null)[]
}

const HISTORY = 24

export const median = (values: number[]): number | null => {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

async function probe(slug: string, name: string, signal: AbortSignal): Promise<Probe> {
  const t0 = performance.now()
  try {
    const info = await get<ServiceInfo>(`/api/${slug}/service-info`, signal)
    return { slug, name, ok: true, info, ms: performance.now() - t0 }
  } catch (e) {
    return { slug, name, ok: false, ms: null, status: e instanceof ApiError ? e.status : 0 }
  }
}

/** Queries all ten products - immediately and then every refreshMs while the tab is visible. */
export function useServiceMap(refreshMs = 5000): ServiceMapState {
  const [state, setState] = useState<ServiceMapState>({ probes: [], updatedAt: null, history: [] })
  const busy = useRef(false)

  useEffect(() => {
    let alive = true
    const ctrl = new AbortController()
    const run = async () => {
      if (busy.current || document.visibilityState === 'hidden') return
      busy.current = true
      const probes = await Promise.all(PRODUCTS.map((p) => probe(p.slug, p.name, ctrl.signal)))
      busy.current = false
      if (!alive) return
      const med = median(probes.filter((p) => p.ok && p.ms !== null).map((p) => p.ms as number))
      setState((s) => ({ probes, updatedAt: Date.now(), history: [...s.history, med].slice(-HISTORY) }))
    }
    run()
    const timer = window.setInterval(run, refreshMs)
    const onVisible = () => { if (document.visibilityState === 'visible') run() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      busy.current = false // otherwise an aborted run blocks the next one (StrictMode in the dev server)
      ctrl.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshMs])

  return state
}

/** Aggregates the requests: processes, monolith/container split, totals and median. */
export function summarize(probes: Probe[]) {
  const ok = probes.filter((p) => p.ok && p.info)
  const groups = new Map<string, ProcessGroup>()
  ok.forEach((p) => {
    const info = p.info as ServiceInfo
    const g = groups.get(info.instance) ?? { instance: info.instance, monolith: info.productsInProcess.length > 1, info, served: [] }
    g.served.push(p)
    groups.set(info.instance, g)
  })
  // Monolith first, then containers in the order of the products
  const processes = [...groups.values()].sort((a, b) => Number(b.monolith) - Number(a.monolith))
  const inMonolith = ok.filter((p) => (p.info as ServiceInfo).productsInProcess.length > 1).length
  return {
    total: probes.length,
    reachable: ok.length,
    unreachable: probes.filter((p) => !p.ok),
    processes,
    inMonolith,
    inContainers: ok.length - inMonolith,
    medianMs: median(ok.filter((p) => p.ms !== null).map((p) => p.ms as number)),
    heapUsedMb: processes.reduce((a, g) => a + g.info.heapUsedMb, 0),
    heapMaxMb: processes.reduce((a, g) => a + g.info.heapMaxMb, 0),
    versions: [...new Set(processes.map((g) => `Java ${g.info.javaVersion} · Spring Boot ${g.info.springBoot}`))],
  }
}

/** Deployment mode in one sentence - basis for headings in the dashboard. */
export function deploymentSentence(s: ReturnType<typeof summarize>): string {
  if (!s.reachable) return 'Die Plattform ist gerade nicht erreichbar'
  if (s.inContainers === 0) return `Alle ${s.reachable === 10 ? 'zehn' : s.reachable} Produkte laufen in einem Prozess – dem modularen Monolithen`
  if (s.inMonolith === 0) return `Jedes der ${s.reachable === 10 ? 'zehn' : s.reachable} Produkte läuft im eigenen Container`
  return `${s.inContainers} ${s.inContainers === 1 ? 'Produkt läuft' : 'Produkte laufen'} bereits im eigenen Container, ${s.inMonolith} noch im Monolithen`
}
