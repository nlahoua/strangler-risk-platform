import { useEffect, useState } from 'react'
import { ApiError, get, qs } from '../api'
import { BarList, ChartCard, LineChart } from '../charts'
import { productBySlug } from '../data/products'
import { CodeBlock, Kpi, KpiRow, Section } from '../ui'
import { dec, int, ms, num } from '../format'
import { SERIES } from '../theme'

/**
 * Measurements from Prometheus (profile "monitoring"): load, P95 response time and memory per process.
 * The queries go through the gateway (/prometheus/api/v1/query|query_range, GET only). If monitoring is not running,
 * the section shows how to start it - the rest of the page is unaffected.
 */

const PROM = '/prometheus/api/v1'
// Count API requests only: since ADR-0005 the product containers also serve the files of their app (/, /assets/...)
const NOACT = 'uri=~"/api/.+"'
const Q = {
  rate: `sum by (application) (rate(http_server_requests_seconds_count{${NOACT}}[1m]))`,
  p95: `histogram_quantile(0.95, sum by (application, le) (rate(http_server_requests_seconds_bucket{${NOACT}}[1m])))`,
  heap: 'sum by (application) (jvm_memory_used_bytes{area="heap"})',
  up: 'up{job="risk-platform"}',
  rateTotal: `sum(rate(http_server_requests_seconds_count{${NOACT}}[1m]))`,
  p95Max: `max(histogram_quantile(0.95, sum by (application, le) (rate(http_server_requests_seconds_bucket{${NOACT}}[1m]))))`,
  // ADR-0006: simulation and connection pool per product container with its own database
  simPerMin: 'sum by (application) (rate(platform_simulation_events_total[5m])) * 60',
  // Accesses instead of the instantaneous "active" value: a query holds the connection only for milliseconds, so that value is almost always 0
  dbUse: 'sum by (application) (rate(hikaricp_connections_usage_seconds_count[5m])) * 60',
  dbOpen: 'sum by (application) (hikaricp_connections)',
  dbMax: 'sum by (application) (hikaricp_connections_max)',
}
/** KPI P01 from the KPI catalog: P95 response time below 200 ms */
const SLA_MS = 200
const WINDOW_S = 15 * 60
const STEP_S = 15

interface Sample { metric: Record<string, string>; value?: [number, string]; values?: [number, string][] }
interface PromResponse { status: string; data: { result: Sample[] } }

interface Metrics {
  rate: Sample[]; p95: Sample[]; heap: Sample[]; up: Sample[]
  rateRange: Sample[]; p95Range: Sample[]
  simPerMin: Sample[]; dbUse: Sample[]; dbOpen: Sample[]; dbMax: Sample[]
}

const toNum = (s?: string): number | null => {
  if (s === undefined) return null
  const v = Number(s)
  return Number.isFinite(v) ? v : null
}
const label = (application?: string) =>
  !application ? 'unbekannt' : application === 'monolith' ? 'Monolith' : productBySlug(application)?.name ?? application

function useMetrics(refreshMs = 10000) {
  const [state, setState] = useState<{ metrics?: Metrics; down?: boolean; updatedAt?: number }>({})
  useEffect(() => {
    let alive = true
    const ctrl = new AbortController()
    const instant = (q: string) => get<PromResponse>(`${PROM}/query?${qs({ query: q })}`, ctrl.signal).then((r) => r.data.result)
    const range = (q: string) => {
      const end = Math.floor(Date.now() / 1000)
      return get<PromResponse>(`${PROM}/query_range?${qs({ query: q, start: end - WINDOW_S, end, step: STEP_S })}`, ctrl.signal)
        .then((r) => r.data.result)
    }
    const run = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const [rate, p95, heap, up, rateRange, p95Range, simPerMin, dbUse, dbOpen, dbMax] = await Promise.all([
          instant(Q.rate), instant(Q.p95), instant(Q.heap), instant(Q.up), range(Q.rateTotal), range(Q.p95Max),
          instant(Q.simPerMin), instant(Q.dbUse), instant(Q.dbOpen), instant(Q.dbMax),
        ])
        if (alive) setState({ metrics: { rate, p95, heap, up, rateRange, p95Range, simPerMin, dbUse, dbOpen, dbMax }, updatedAt: Date.now() })
      } catch (e) {
        if (alive && !(e instanceof DOMException && e.name === 'AbortError')) {
          setState((s) => ({ ...s, down: e instanceof ApiError ? true : s.down, metrics: e instanceof ApiError ? undefined : s.metrics }))
        }
      }
    }
    run()
    const t = window.setInterval(run, refreshMs)
    return () => { alive = false; ctrl.abort(); window.clearInterval(t) }
  }, [refreshMs])
  return state
}

/** Time series → labels (HH:MM) and values; missing points = null. */
function series(samples: Sample[], scale = 1) {
  const pts = samples[0]?.values ?? []
  const fmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })
  return {
    x: pts.map(([t]) => fmt.format(new Date(t * 1000))),
    values: pts.map(([, v]) => { const n = toNum(v); return n === null ? null : n * scale }),
  }
}

export default function OpsMetrics() {
  const { metrics, down } = useMetrics()

  if (!metrics) {
    return (
      <Section title="Messwerte aus Prometheus" intro="Last, Antwortzeit und Speicher je Prozess – erfasst über Spring Boot Actuator.">
        <div className="card">
          <p className="s-card-title">{down ? 'Monitoring ist nicht gestartet' : 'Messwerte werden geladen …'}</p>
          {down && (
            <>
              <p style={{ margin: '0 0 .6rem', color: 'var(--ink-2)' }}>
                Prometheus, Grafana und ein synthetischer Lastgenerator laufen als eigenes Profil. Nach dem Start erscheinen die
                Messwerte hier nach etwa einer Minute; Grafana ist dann unter <code>/grafana/</code> erreichbar.
              </p>
              <CodeBlock code="docker compose --profile monitoring up -d" lang="shell" />
            </>
          )}
        </div>
      </Section>
    )
  }

  const p95Items = metrics.p95
    .map((s) => ({ app: s.metric.application, v: toNum(s.value?.[1]) }))
    .filter((r): r is { app: string; v: number } => r.v !== null)
    .map((r) => ({ label: label(r.app), value: r.v * 1000 }))
    .sort((a, b) => b.value - a.value)
  const rateItems = metrics.rate
    .map((s) => ({ label: label(s.metric.application), value: toNum(s.value?.[1]) ?? 0 }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
  const upCount = metrics.up.filter((s) => s.value?.[1] === '1').length
  const monolithUp = metrics.up.some((s) => s.metric.instance?.startsWith('backend:') && s.value?.[1] === '1')
  const monolithServes = metrics.rate.some((s) => s.metric.application === 'monolith' && (toNum(s.value?.[1]) ?? 0) > 0)
  const heapMb = metrics.heap.reduce((a, s) => a + (toNum(s.value?.[1]) ?? 0), 0) / (1024 * 1024)
  const totalRate = rateItems.reduce((a, r) => a + r.value, 0)
  const worst = p95Items[0]
  const over = p95Items.filter((r) => r.value > SLA_MS).length
  const simItems = metrics.simPerMin
    .map((s) => ({ label: label(s.metric.application), value: toNum(s.value?.[1]) ?? 0 }))
    .sort((a, b) => b.value - a.value)
  const simTotal = simItems.reduce((a, r) => a + r.value, 0)
  const pool = (list: Sample[], app?: string) => toNum(list.find((m) => m.metric.application === app)?.value?.[1])
  const dbItems = metrics.dbUse
    .map((s) => ({
      label: label(s.metric.application), value: toNum(s.value?.[1]) ?? 0,
      open: pool(metrics.dbOpen, s.metric.application), max: pool(metrics.dbMax, s.metric.application),
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'de'))
  const dbBusy = dbItems.filter((r) => r.value > 0).length
  // Pool usage: same value for all → once in the subtitle, otherwise briefly next to the product
  const poolKey = (r: { open: number | null; max: number | null }) => r.open === null || r.max === null ? '' : `${int(r.open)} von ${int(r.max)}`
  const poolKeys = new Set(dbItems.map(poolKey))
  const poolCommon = poolKeys.size === 1 ? [...poolKeys][0] : ''
  const rateTs = series(metrics.rateRange)
  const p95Ts = series(metrics.p95Range, 1000)

  return (
    <Section title="Messwerte aus Prometheus"
      intro={`Live über Spring Boot Actuator, alle 10 s aktualisiert. Die Last erzeugt ein synthetischer Lastgenerator (Profil „monitoring“).`}>
      <KpiRow label="Messwerte">
        <Kpi value={`${dec(totalRate, 1)}/s`} label="Anfragen über alle Prozesse" hint="gleitend über eine Minute" />
        <Kpi value={worst ? ms(worst.value) : '–'} label="Antwortzeit P95, höchster Prozess" hint={`Soll KPI P01: unter ${SLA_MS} ms`} />
        <Kpi value={int(upCount)} label={upCount === 1 ? 'Prozess mit Messwerten' : 'Prozesse mit Messwerten'} hint={monolithUp && !monolithServes ? 'inkl. Monolith im Leerlauf' : 'von Prometheus erreicht'} />
        <Kpi value={`${int(heapMb)} MB`} label="Heap aller Prozesse" />
      </KpiRow>
      <div className="grid-2">
        <ChartCard
          title={over === 0
            ? `Alle ${p95Items.length === 1 ? 'Prozesse liegen' : `${p95Items.length} Prozesse liegen`} unter dem Soll von ${SLA_MS} ms (P95)`
            : `${over} von ${p95Items.length} Prozessen liegen über dem Soll von ${SLA_MS} ms (P95)`}
          subtitle="Antwortzeit P95 je Prozess in ms, gleitend über eine Minute"
          source="Quelle: Prometheus, Metrik http.server.requests (Histogramm); ohne Actuator-Aufrufe."
          table={{ head: ['Prozess', 'P95'], rows: p95Items.map((r) => [r.label, ms(r.value)]) }}>
          <BarList ariaLabel="Antwortzeit P95 je Prozess" format={ms}
            reference={{ value: SLA_MS, label: `Soll ${SLA_MS} ms` }}
            items={p95Items.map((r) => ({
              label: r.label, value: r.value,
              status: r.value > SLA_MS ? { tone: 'bad' as const, label: 'über Soll' } : { tone: 'ok' as const, label: 'im Soll' },
            }))} />
        </ChartCard>
        <ChartCard
          title={rateItems.length > 1
            ? `Die Last verteilt sich auf ${rateItems.length} Prozesse`
            : rateItems.length === 1 ? `Ein Prozess trägt die gesamte Last: ${rateItems[0].label}` : 'Noch keine Last gemessen'}
          subtitle="Anfragen je Sekunde und Prozess, gleitend über eine Minute"
          source="Im Ist-Zustand trägt der Monolith alles; im Zielbild verteilt das Gateway die Last auf die Produkt-Container."
          table={{ head: ['Prozess', 'Anfragen/s'], rows: rateItems.map((r) => [r.label, num(r.value, 2)]) }}>
          <BarList ariaLabel="Anfragen je Sekunde je Prozess" format={(v) => `${num(v, 2)}/s`} color={SERIES[0]}
            items={rateItems.map((r) => ({ label: r.label, value: r.value }))} />
        </ChartCard>
      </div>
      <div className="grid-2" style={{ marginTop: '1.25rem' }}>
        <ChartCard title="Anfragen je Sekunde, letzte 15 Minuten" subtitle="Summe über alle Prozesse"
          source="Wechsel der Betriebsform (z. B. Container starten) unterbrechen die Kurve nicht – das Gateway leitet nahtlos um."
          table={{ head: ['Uhrzeit', 'Anfragen/s'], rows: rateTs.x.map((t, i) => [t, rateTs.values[i] === null ? '–' : num(rateTs.values[i] as number, 2)]) }}>
          <LineChart x={rateTs.x} ariaLabel="Anfragen je Sekunde über 15 Minuten" format={(v) => `${num(v, 2)}/s`} height={200} markers="none"
            series={[{ key: 'rate', label: 'Anfragen/s', color: SERIES[0], values: rateTs.values }]} legend={false} endLabels={false} />
        </ChartCard>
        <ChartCard title="Antwortzeit P95 des langsamsten Prozesses, letzte 15 Minuten" subtitle="in ms; gestrichelt: Soll KPI P01"
          source="Ab dem Start eines Containers braucht die JVM einige Aufrufe zum Aufwärmen – sichtbar als kurzer Ausschlag."
          table={{ head: ['Uhrzeit', 'P95'], rows: p95Ts.x.map((t, i) => [t, p95Ts.values[i] === null ? '–' : ms(p95Ts.values[i] as number)]) }}>
          <LineChart x={p95Ts.x} ariaLabel="Antwortzeit P95 über 15 Minuten" format={ms} height={200} markers="none" yMin={0}
            threshold={{ value: SLA_MS, label: `Soll ${SLA_MS} ms` }}
            series={[{ key: 'p95', label: 'P95', color: SERIES[0], values: p95Ts.values }]} legend={false} endLabels={false} />
        </ChartCard>
      </div>
      <div className="grid-2" style={{ marginTop: '1.25rem' }}>
        <ChartCard
          title={simItems.length ? `${int(simItems.length)} Produkte schreiben zusammen ${dec(simTotal, 0)} Simulationsereignisse je Minute` : 'Noch keine Simulation gemessen'}
          subtitle="Ereignisse je Minute und Produkt in die eigene Datenbank, gleitend über 5 Minuten"
          source="Quelle: Prometheus, Zähler platform.simulation.events; nur Produkt-Container mit Datenbank (ADR-0006)."
          table={{ head: ['Produkt', 'Ereignisse/min'], rows: simItems.map((r) => [r.label, num(r.value, 1)]) }}>
          {simItems.length
            ? <BarList ariaLabel="Simulationsereignisse je Minute je Produkt" format={(v) => `${num(v, 1)}/min`} color={SERIES[0]}
                items={simItems.map((r) => ({ label: r.label, value: r.value }))} />
            : <p className="hint">Erscheint, sobald die Produkt-Container laufen (Profil „services“).</p>}
        </ChartCard>
        <ChartCard
          title={dbItems.length
            ? dbBusy === dbItems.length ? `Alle ${int(dbItems.length)} Produkte arbeiten mit ihrer eigenen Datenbank` : `${int(dbBusy)} von ${int(dbItems.length)} Produkten greifen auf ihre Datenbank zu`
            : 'Noch keine Datenbankverbindung gemessen'}
          subtitle={`Datenbankzugriffe je Minute und Produkt, gleitend über 5 Minuten${poolCommon ? ` · je Produkt ${poolCommon} Verbindungen im Pool offen` : ''}`}
          source="Quelle: Prometheus, Verbindungspool HikariCP (höchstens 5 Verbindungen je Produkt). Ein Zugriff belegt eine Verbindung nur für die Dauer einer Abfrage oder eines Simulationstakts."
          table={{ head: ['Produkt', 'Zugriffe/min', 'offene Verbindungen', 'Pool maximal'],
            rows: dbItems.map((r) => [r.label, num(r.value, 1), r.open === null ? '–' : int(r.open), r.max === null ? '–' : int(r.max)]) }}>
          {dbItems.length
            ? <BarList ariaLabel="Datenbankzugriffe je Minute je Produkt" format={(v) => `${num(v, 1)}/min`} color={SERIES[0]}
                items={dbItems.map((r) => ({ label: poolCommon || !poolKey(r) ? r.label : `${r.label} · ${poolKey(r)} offen`, value: r.value }))} />
            : <p className="hint">Erscheint, sobald die Produkt-Container laufen (Profil „services“).</p>}
        </ChartCard>
      </div>
      <p className="s-note">
        Vollständiges Dashboard mit CPU, Heap, Erreichbarkeit, Simulation und Datenbankverbindungen je Prozess: <a href="/grafana/d/plattform-betrieb" target="_blank" rel="noreferrer">Grafana öffnen</a>{' '}
        (nur lesend, ohne Anmeldung).
      </p>
    </Section>
  )
}
