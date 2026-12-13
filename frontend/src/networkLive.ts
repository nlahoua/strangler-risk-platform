import { useEffect, useState } from 'react'
import { get } from './api'
import { useServiceMap, type Probe } from './serviceMap'

/**
 * Live state of all containers for the "Netzwerk" page. Sources - all through the gateway, without access to Docker:
 *   - /api/<product>/service-info   product containers and their databases (useServiceMap, every 5 s)
 *   - /api/platform/info            monolith (answered only by the monolith)
 *   - /prometheus/api/v1/query      scrape targets ("up") and request rate (for the load generator)
 *   - /grafana/api/health           Grafana
 * Containers without a measurable source show "unbekannt" (unknown) - never guessed.
 */

/** up = running · down = unreachable · off = not started, another process takes over (strangler fallback) · unknown = no check */
export type LiveState = 'up' | 'down' | 'off' | 'unknown'

/** State of a container with a short reason and measurements for the display. */
export interface Live {
  state: LiveState
  /** Sentence on the state, e.g. "antwortet in 34 ms" or "Container läuft nicht – der Monolith antwortet" */
  reason: string
  /** Measurements as pairs, e.g. [['Antwortzeit', '34 ms'], ['Heap', '25 von 232 MB']] */
  metrics: [string, string][]
}

interface PlatformInfo { uptimeSeconds: number; heapUsedMb: number; heapMaxMb: number; products: number }
interface PromVector { data: { result: { metric: Record<string, string>; value: [number, string] }[] } }
export interface KiAuditorLive {
  status: string
  mode: string
  provider: string
  model: string
  onlineLlm: boolean
  dbNetworksConnected: number
  totalDbNetworks: number
  inspectedProducts: number
  airlockDigestSha256: string
  payloadBytes: number
}

export interface NetworkLiveState {
  probes: Probe[]
  monolith: PlatformInfo | null | undefined
  /** Scrape targets: instance → 1 (reachable) or 0 */
  targets: Record<string, number> | null | undefined
  /** API requests per second across all processes */
  requestRate: number | null | undefined
  grafana: boolean | undefined
  kiAuditor: KiAuditorLive | null | undefined
  updatedAt: number | null
}

const PROM = '/prometheus/api/v1/query?query='
const Q_UP = encodeURIComponent('up{job="risk-platform"}')
const Q_RATE = encodeURIComponent('sum(rate(http_server_requests_seconds_count{uri=~"/api/.+"}[1m]))')

/** Queries monolith, Prometheus, Grafana and KI-Auditor - immediately and then every refreshMs while the tab is visible. */
export function useNetworkLive(refreshMs = 5000): NetworkLiveState {
  const map = useServiceMap(refreshMs)
  const [extra, setExtra] = useState<Omit<NetworkLiveState, 'probes'>>({
    monolith: undefined, targets: undefined, requestRate: undefined, grafana: undefined, kiAuditor: undefined, updatedAt: null,
  })
  useEffect(() => {
    let alive = true
    let timer = 0
    const ctrl = new AbortController()
    const run = async () => {
      const [mono, up, rate, graf, audit] = await Promise.allSettled([
        get<PlatformInfo>('/api/platform/info', ctrl.signal),
        get<PromVector>(PROM + Q_UP, ctrl.signal),
        get<PromVector>(PROM + Q_RATE, ctrl.signal),
        get<unknown>('/grafana/api/health', ctrl.signal),
        get<KiAuditorLive>('/ki-auditor/status', ctrl.signal),
      ])
      if (!alive) return
      setExtra({
        monolith: mono.status === 'fulfilled' ? mono.value : null,
        targets: up.status === 'fulfilled'
          ? Object.fromEntries(up.value.data.result.map((r) => [r.metric.instance, Number(r.value[1])]))
          : null,
        requestRate: rate.status === 'fulfilled' ? Number(rate.value.data.result[0]?.value[1] ?? 0) : null,
        grafana: graf.status === 'fulfilled',
        kiAuditor: audit.status === 'fulfilled' && audit.value?.status === 'UP' ? audit.value : null,
        updatedAt: Date.now(),
      })
      timer = window.setTimeout(tick, refreshMs)
    }
    const tick = () => {
      if (document.visibilityState === 'visible') void run()
      else timer = window.setTimeout(tick, refreshMs)
    }
    void run()
    return () => { alive = false; ctrl.abort(); window.clearTimeout(timer) }
  }, [refreshMs])
  return { probes: map.probes, ...extra, updatedAt: extra.updatedAt ?? map.updatedAt }
}
