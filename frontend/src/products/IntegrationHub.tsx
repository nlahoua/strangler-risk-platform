import { ReactNode, useState } from 'react'
import { qs, useApi } from '../api'
import { modulesOf, useResults } from '../baseline'
import { BarList, ChartCard, ColumnChart } from '../charts'
import { eur, int, pct, pct1, word } from '../format'
import { ApiState, Badge, CalcPanel, CodeBlock, Kpi, KpiRow, NumberInput, ResultRow, Section, Select, TextInput } from '../ui'
import { BigResult, CONNECTOR_STATUS, CONNECTOR_TYPE, CodeBadge, labelOf, withFieldLabels } from './p2-shared'

/* JSON structures from backend/.../integrationhub/IntegrationHubDtos.java */
export interface Connector {
  id: string; name: string; type: string; protocol: string; messagesPerDay: number; errorRate: number; p95Ms: number; status: string
}
export interface Topology {
  kpis: { connectors: number; messagesPerDay: number; errorRate: number; p95Ms: number }
  thresholds: { warnP95Ms: number; critP95Ms: number; warnErrorRate: number; critErrorRate: number }
  connectors: Connector[]
  hourly: { hour: number; messages: number }[]
}
interface Transformation {
  idoc: string
  canonical: { customer: { id: string; name: string }; exposure: number; source: string }
  agency: { provider: string; customer: string; score: number; recommendation: string }
}

const msFmt = (v: number) => `${int(v)} ms`
const hh = (h: number) => String(h).padStart(2, '0')
/** Prefix for compound words ("Auskunftei-Konnektoren"). */
const TYPE_PREFIX: Record<string, string> = { ERP: 'ERP', AUSKUNFTEI: 'Auskunftei', VERSICHERER: 'Versicherer', BROKER: 'Makler' }
export const RECOMMENDATION_TONE: Record<string, 'ok' | 'warn' | 'bad'> = {
  'kreditwürdig': 'ok', 'eingeschränkt kreditwürdig': 'warn', 'nicht kreditwürdig': 'bad',
}

/* ------------------------------------------------------------------ Metrics */

function HubKpis({ t }: { t: Topology }) {
  const worst = [...t.connectors].sort((a, b) => b.p95Ms - a.p95Ms)[0]
  const byType = Object.keys(CONNECTOR_TYPE).map((k) => ({ k, n: t.connectors.filter((c) => c.type === k).length })).filter((x) => x.n)
  return (
    <KpiRow label="Kennzahlen des Integration Layers">
      <Kpi value={int(t.kpis.connectors)} label="angebundene Konnektoren"
        hint={byType.map((x) => `${x.n} ${x.k === 'AUSKUNFTEI' ? (x.n === 1 ? 'Auskunftei' : 'Auskunfteien') : x.k === 'VERSICHERER' ? 'Versicherer' : x.k === 'BROKER' ? 'Makler' : 'ERP'}`).join(' · ')} />
      <Kpi value={int(t.kpis.messagesPerDay)} label="Nachrichten pro Tag" hint="über alle Konnektoren, beide Richtungen" />
      <Kpi value={pct1(t.kpis.errorRate)} label="Fehlerquote" hint="nach Nachrichtenvolumen gewichtet" />
      <Kpi value={msFmt(t.kpis.p95Ms)} label="höchste P95-Latenz" hint={worst.name}
        badge={<CodeBadge map={CONNECTOR_STATUS} code={worst.status} />} />
    </KpiRow>
  )
}

/* ------------------------------------------------------------------ Charts */

function LatencyChart({ t }: { t: Topology }) {
  const sla = t.thresholds.warnP95Ms
  const sorted = [...t.connectors].sort((a, b) => b.p95Ms - a.p95Ms)
  const above = sorted.filter((c) => c.p95Ms >= sla)
  const worst = sorted[0]
  const types = [...new Set(above.map((c) => c.type))]
  const ofType = types.length === 1 ? t.connectors.filter((c) => c.type === types[0]).length : 0
  let title: string
  if (above.length === 0) title = `Alle Konnektoren halten das P95-SLA von ${msFmt(sla)} ein`
  else if (types.length === 1 && ofType === above.length) {
    title = `Alle ${word(above.length)} ${TYPE_PREFIX[types[0]]}-Konnektoren überschreiten das P95-SLA von ${msFmt(sla)}`
  } else title = `${word(above.length, true)} von ${word(t.connectors.length)} Konnektoren überschreiten das P95-SLA von ${msFmt(sla)}`
  if (worst.status === 'CRIT') title += ` – „${worst.name}“ ist mit ${msFmt(worst.p95Ms)} kritisch`
  return (
    <ChartCard
      title={title}
      subtitle={`P95-Latenz je Konnektor in ms (95 % der Antworten sind schneller) · Status aus Latenz und Fehlerquote: Warnung ab ${msFmt(sla)} oder ${pct(t.thresholds.warnErrorRate)} Fehlern, kritisch ab ${msFmt(t.thresholds.critP95Ms)} oder ${pct(t.thresholds.critErrorRate)}`}
      source="Quelle: Mock-REST-API /api/integration-hub/topology (synthetische Betriebswerte)"
      table={{
        head: ['Konnektor', 'Typ', 'Protokoll', 'P95-Latenz', 'Fehlerquote', 'Status'],
        rows: sorted.map((c) => [c.name, CONNECTOR_TYPE[c.type] ?? c.type, c.protocol, msFmt(c.p95Ms), pct1(c.errorRate), labelOf(CONNECTOR_STATUS, c.status)]),
        align: ['left', 'left', 'left', 'right', 'right', 'left'],
      }}>
      <BarList
        ariaLabel={`P95-Latenz je Konnektor gegenüber SLA ${msFmt(sla)}: ${sorted.map((c) => `${c.name} ${msFmt(c.p95Ms)} (${labelOf(CONNECTOR_STATUS, c.status)})`).join(', ')}`}
        items={sorted.map((c) => ({
          label: c.name,
          sub: `${CONNECTOR_TYPE[c.type] ?? c.type} · ${c.protocol} · Fehlerquote ${pct1(c.errorRate)}`.replace(/ /g, ' ').replace(/ · /g, ' · '),
          value: c.p95Ms,
          status: { tone: CONNECTOR_STATUS[c.status]?.tone ?? 'neutral', label: labelOf(CONNECTOR_STATUS, c.status) },
        }))}
        format={msFmt} valueLabel="P95-Latenz" reference={{ value: sla, label: `SLA ${msFmt(sla)}` }} labelWidth="minmax(10rem, 32%)" />
    </ChartCard>
  )
}

function HourlyChart({ t }: { t: Topology }) {
  const values = t.hourly.map((h) => h.messages)
  const peak = t.hourly.reduce((a, b) => (b.messages > a.messages ? b : a))
  const night = t.hourly.filter((h) => h.hour <= 5)
  const nightPeak = night.reduce((a, b) => (b.messages > a.messages ? b : a))
  const nightLow = Math.min(...night.map((h) => h.messages))
  const batch = nightPeak.messages >= 2 * nightLow
  const title = `Lastspitze um ${hh(peak.hour)} Uhr mit ${int(peak.messages)} Nachrichten` +
    (batch ? `; nachts um ${hh(nightPeak.hour)} Uhr folgt der IDoc-Stapellauf mit ${int(nightPeak.messages)}` : '')
  return (
    <ChartCard
      title={title}
      subtitle={`Nachrichten je Stunde über alle Konnektoren, Summe ${int(t.kpis.messagesPerDay)} pro Tag`}
      source="Tagesprofil synthetisch: Geschäftszeiten 08–17 Uhr, nächtliche Stapelverarbeitung der SAP-IDocs"
      table={{ head: ['Stunde', 'Nachrichten'], rows: t.hourly.map((h) => [`${hh(h.hour)}:00–${hh(h.hour)}:59`, int(h.messages)]) }}>
      <ColumnChart
        ariaLabel={`Nachrichten je Stunde, Spitze um ${hh(peak.hour)} Uhr mit ${int(peak.messages)}, nachts um ${hh(nightPeak.hour)} Uhr ${int(nightPeak.messages)}`}
        categories={t.hourly.map((h) => hh(h.hour))}
        series={[{ key: 'msg', label: 'Nachrichten', values }]}
        format={int} unit="Nachrichten je Stunde" height={230} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Topology */

function Node({ c }: { c: Connector }) {
  const s = CONNECTOR_STATUS[c.status]
  return (
    <li className={`p2-node tone-${s?.tone ?? 'neutral'}`}>
      <span className="p2-node-name">{c.name}</span>
      <span className="p2-node-meta">{c.protocol} · {int(c.messagesPerDay)}/Tag · {msFmt(c.p95Ms)}</span>
      <CodeBadge map={CONNECTOR_STATUS} code={c.status} />
    </li>
  )
}

function Topology({ t }: { t: Topology }) {
  const of = (type: string) => t.connectors.filter((c) => c.type === type)
  const groups = [
    { title: 'Auskunfteien', items: of('AUSKUNFTEI') },
    { title: 'Warenkreditversicherer', items: of('VERSICHERER') },
    { title: 'Makler', items: of('BROKER') },
  ].filter((g) => g.items.length)
  const crit = t.connectors.filter((c) => c.status !== 'OK')
  return (
    <Section title="Integrations-Topologie"
      intro={`Alle Kunden-ERP-Systeme sprechen nur mit dem Integration Hub; der Integration Layer übersetzt in das kanonische Core-Modell und routet an ${word(t.connectors.length - of('ERP').length)} externe Partner. ${crit.length ? `Auffällig sind ${word(crit.length)} Konnektoren – alle auf der Seite der ${[...new Set(crit.map((c) => CONNECTOR_TYPE[c.type]))].map((x) => (x === 'Auskunftei' ? 'Auskunfteien' : x)).join(' und ')}.` : 'Alle Konnektoren laufen stabil.'}`}>
      <div className="card p2-topo-wrap">
        <div className="p2-topo" role="group" aria-label="Integrations-Topologie: Kunden-ERP, Core Integration Hub, externe Partner">
          <div className="p2-topo-col">
            <h3 className="p2-topo-h">Kunden-ERP</h3>
            <ul>{of('ERP').map((c) => <Node key={c.id} c={c} />)}</ul>
          </div>
          <div className="p2-topo-link" aria-hidden="true"><span>IDoc/XML</span></div>
          <div className="p2-topo-hub">
            <h3 className="p2-topo-h">Core Integration Hub · Integration Layer</h3>
            <ol>
              <li><strong>Empfang</strong><span>IDoc/XML, REST, SOAP, MQ</span></li>
              <li><strong>Transformation</strong><span>Mapping je Quellformat</span></li>
              <li><strong>Kanonisches Modell</strong><span>ein Debitorenmodell für alle Core-Produkte</span></li>
              <li><strong>Routing</strong><span>an Auskunftei, Versicherer oder Makler</span></li>
            </ol>
            <p className="p2-topo-sum">{int(t.kpis.messagesPerDay)} Nachrichten pro Tag · Fehlerquote {pct1(t.kpis.errorRate)}</p>
          </div>
          <div className="p2-topo-link" aria-hidden="true"><span>REST · SOAP<br />MQ</span></div>
          <div className="p2-topo-col">
            {groups.map((g) => (
              <div key={g.title} className="p2-topo-group">
                <h3 className="p2-topo-h">{g.title}</h3>
                <ul>{g.items.map((c) => <Node key={c.id} c={c} />)}</ul>
              </div>
            ))}
          </div>
        </div>
        <p className="hint table-note">Je Konnektor: Protokoll · Nachrichten pro Tag · P95-Latenz; Status als Text (stabil, Warnung, kritisch), abgeleitet aus P95-Latenz und Fehlerquote.</p>
      </div>
    </Section>
  )
}

/* ------------------------------------------------------------------ Transformation (calculator) */

const PROVIDERS = ['Creditreform', 'Schufa', 'Dun & Bradstreet']
const FIELD_LABELS = { debtorNo: 'Debitor-Nr.', name: 'Name', amount: 'Obligo', provider: 'Auskunftei' }
interface Form { debtorNo: string; name: string; amount: string; provider: string }
/** A credit bureau request from /api/integration-hub/integrations (the app's work list). */
export interface Integration { debtorNo: string; customer: string; exposure: number; provider: string; score: number; recommendation: string }
const DEFAULTS: Form = { debtorNo: 'DE-1001', name: 'Musterbau GmbH', amount: '120000', provider: 'Creditreform' }
const transformPath = (f: Form) => `/api/integration-hub/transform?${qs({ debtorNo: f.debtorNo, name: f.name, amount: f.amount, provider: f.provider })}`

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function TransformCalc({ initial }: { initial?: { debtorNo?: string; name?: string; amount?: number; provider?: string } }) {
  const start: Form = {
    debtorNo: initial?.debtorNo ?? DEFAULTS.debtorNo,
    name: initial?.name ?? DEFAULTS.name,
    amount: initial?.amount !== undefined ? String(initial.amount) : DEFAULTS.amount,
    provider: initial?.provider ?? DEFAULTS.provider,
  }
  const [form, setForm] = useState<Form>(start)
  const [path, setPath] = useState(() => transformPath(start))
  // A taken-over credit bureau stays selectable even if it is not one of the three defaults
  const providers = PROVIDERS.includes(form.provider) ? PROVIDERS : [...PROVIDERS, form.provider]
  const api = withFieldLabels(useApi<Transformation>(path), FIELD_LABELS)
  const set = (k: keyof Form) => (v: string) => setForm((f) => ({ ...f, [k]: v }))
  const r = api.data
  return (
    <Section title="Live-Berechnung über die REST-API"
      intro="Vom SAP-IDoc zum kanonischen Modell: Ein Debitor aus dem Kunden-ERP wird empfangen, auf das kanonische Core-Modell abgebildet und an die gewählte Auskunftei geroutet.">
      <CalcPanel<Transformation>
        title="Vom SAP-IDoc zum kanonischen Modell"
        api={api}
        onSubmit={() => setPath(transformPath(form))}
        inputs={<>
          <TextInput label="Debitor-Nr. (SAP KUNNR)" value={form.debtorNo} onChange={set('debtorNo')} maxLength={20}
            hint="Buchstaben, Ziffern und Bindestrich, höchstens 20 Zeichen" />
          <TextInput label="Name des Debitors" value={form.name} onChange={set('name')} />
          <NumberInput label="Obligo" value={form.amount} onChange={set('amount')} min={0} step={1000} unit="€" format={eur} />
          <Select label="Auskunftei" value={form.provider} onChange={set('provider')} options={providers} />
        </>}>
        {(t) => (
          <div>
            <BigResult value={int(t.agency.score)} label={`Score von ${t.agency.provider} für ${t.agency.customer}`}
              badge={<Badge tone={RECOMMENDATION_TONE[t.agency.recommendation] ?? 'neutral'}>{t.agency.recommendation}</Badge>} />
            <ResultRow label="KUNNR → Kunden-ID im Core-Modell" value={t.canonical.customer.id} />
            <ResultRow label="NAME1 → Kundenname" value={t.canonical.customer.name} />
            <ResultRow label="Z1CRDEXP/OBLIGO → Obligo" value={eur(t.canonical.exposure, 2)} />
            <ResultRow label="Quellsystem" value={t.canonical.source} />
            <p className="hint p2-note">
              Der Score ist simuliert und reproduzierbar: 40 plus die Summe der Zeichencodes des Namens modulo 56.
              Empfehlung ab 70 „kreditwürdig“, 50–69 „eingeschränkt kreditwürdig“, darunter „nicht kreditwürdig“.
            </p>
          </div>
        )}
      </CalcPanel>
      {r && !api.error && (
        <div className="p2-code-grid">
          <CodeBlock title="1 · SAP-IDoc vom Kunden-ERP" lang="XML · DEBMAS07" code={r.idoc} />
          <CodeBlock title="2 · Kanonisches Core-Modell" lang="JSON" code={JSON.stringify(r.canonical, null, 2)} />
          <CodeBlock title={`3 · Antwort ${r.agency.provider}`} lang="JSON" code={JSON.stringify(r.agency, null, 2)} />
        </div>
      )}
    </Section>
  )
}

/* ------------------------------------------------------------------ Page */

/** Metrics, connector operations and topology - overview in cockpit and app. */
export function HubOverview({ t, intro }: { t: Topology; intro?: ReactNode }) {
  return (
    <>
      <HubKpis t={t} />
      <Section title="Betrieb der Konnektoren" intro={intro}>
        <LatencyChart t={t} />
        <HourlyChart t={t} />
      </Section>
      <Topology t={t} />
    </>
  )
}

function BaselineNote() {
  const { data } = useResults()
  if (!data) return null
  const top = modulesOf(data, 'P06')[0]
  if (!top) return null
  const rank = top.rang === 1
    ? `den höchsten Handlungsdruck aller ${int(data.meta.module)} Module (${pct(top.handlungsdruck)})`
    : `mit ${pct(top.handlungsdruck)} Handlungsdruck Rang ${top.rang} von ${int(data.meta.module)} Modulen`
  return (
    <>Die Ist-Analyse weist dem Modul „{top.name}“ {rank} zu; die Betriebswerte zeigen, warum: Die Auskunftei-Anbindung ist der Engpass des Integration Layers.</>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function IntegrationHubCockpit() {
  const api = useApi<Topology>('/api/integration-hub/topology')
  return (
    <>
      <ApiState api={api} what="die Betriebswerte des Integration Layers">
        {(t) => <HubOverview t={t} intro={<BaselineNote />} />}
      </ApiState>
      <TransformCalc />
    </>
  )
}
