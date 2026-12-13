import { useApi } from '../api'
import { AppList, numParam, textParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { eur, int, pct1 } from '../format'
import meta from '../products/meta/integration-hub.json'
import { Connector, HubOverview, Integration, RECOMMENDATION_TONE, Topology, TransformCalc } from '../products/IntegrationHub'
import { CONNECTOR_STATUS, CONNECTOR_TYPE, CodeBadge } from '../products/p2-shared'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Core Integration Hub - integration console (ADR-0005). */

const API = meta.apiBase
const useTopology = () => useApi<Topology>(`${API}/topology`, { refreshMs: 10_000 })

/** Urgency: critical connectors first, then warnings, within each group by P95 latency. */
const STATUS_RANK: Record<string, number> = { CRIT: 0, WARN: 1, OK: 2 }
const byUrgency = (a: Connector, b: Connector) => (STATUS_RANK[a.status] ?? 3) - (STATUS_RANK[b.status] ?? 3) || b.p95Ms - a.p95Ms

const connectorColumns: Column<Connector>[] = [
  { key: 'n', header: 'Konnektor', width: '13rem', render: (c) => <><strong>{c.name}</strong><br /><small className="muted">{CONNECTOR_TYPE[c.type] ?? c.type} · {c.id}</small></> },
  { key: 'p', header: 'Protokoll', render: (c) => c.protocol },
  { key: 'm', header: 'Nachrichten je Tag', num: true, render: (c) => int(c.messagesPerDay) },
  { key: 'e', header: 'Fehlerquote', num: true, render: (c) => pct1(c.errorRate) },
  { key: 'l', header: 'P95-Latenz', num: true, render: (c) => `${int(c.p95Ms)} ms` },
  { key: 's', header: 'Status', render: (c) => <CodeBadge map={CONNECTOR_STATUS} code={c.status} /> },
]

const integrationColumns: Column<Integration>[] = [
  { key: 'd', header: 'Debitor', width: '12rem', render: (i) => <><strong>{i.customer}</strong><br /><small className="muted">SAP KUNNR {i.debtorNo}</small></> },
  { key: 'o', header: 'Obligo', num: true, render: (i) => eur(i.exposure) },
  { key: 'a', header: 'Auskunftei', render: (i) => i.provider },
  { key: 's', header: 'Score', num: true, render: (i) => int(i.score) },
  { key: 'r', header: 'Empfehlung', render: (i) => <Badge tone={RECOMMENDATION_TONE[i.recommendation] ?? 'neutral'}>{i.recommendation}</Badge> },
]

const RECOMMENDATIONS = ['nicht kreditwürdig', 'eingeschränkt kreditwürdig', 'kreditwürdig']

function List({ onPick }: { onPick: (params: Record<string, string | number>) => void }) {
  const topology = useTopology()
  const integrations = useApi<Integration[]>(`${API}/integrations`, { refreshMs: 10_000 })
  return (
    <>
      <h2>Konnektoren</h2>
      <ApiState api={topology} what="die Konnektoren">
        {(t) => (
          <AppList<Connector>
            rows={[...t.connectors].sort(byUrgency)} columns={connectorColumns} rowKey={(c) => c.id}
            search={(c) => `${c.name} ${c.id} ${c.protocol} ${CONNECTOR_TYPE[c.type] ?? c.type}`}
            searchLabel="Konnektor suchen" searchHint="Name, Protokoll oder Typ"
            filter={{ label: 'Status', options: ['CRIT', 'WARN', 'OK'].map((s) => ({ value: s, label: CONNECTOR_STATUS[s].label, test: (c: Connector) => c.status === s })) }}
            noun="Konnektoren" />
        )}
      </ApiState>
      <h2>Auskunftei-Abfragen aus dem Kunden-ERP</h2>
      <p className="hint">Mit „Transformieren“ wird der Debitor erneut als SAP-IDoc empfangen, auf das kanonische Modell abgebildet und an die Auskunftei geroutet.</p>
      <ApiState api={integrations} what="die Auskunftei-Abfragen">
        {(rows) => (
          <AppList<Integration>
            rows={[...rows].sort((a, b) => a.score - b.score)} columns={integrationColumns} rowKey={(i) => i.debtorNo}
            search={(i) => `${i.customer} ${i.debtorNo} ${i.provider}`} searchLabel="Debitor suchen" searchHint="Name, Debitor-Nr. oder Auskunftei"
            filter={{ label: 'Empfehlung', options: RECOMMENDATIONS.map((r) => ({ value: r, label: r, test: (i: Integration) => i.recommendation === r })) }}
            onPick={(i) => onPick({ debtorNo: i.debtorNo, name: i.customer, amount: i.exposure, provider: i.provider })}
            pickLabel="Transformieren" noun="Abfragen" />
        )}
      </ApiState>
    </>
  )
}

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/topology`, label: 'Konnektoren mit Durchsatz, Fehlerquote, P95-Latenz und Status' },
    { path: `${API}/integrations`, label: 'Auskunftei-Abfragen aus dem Kunden-ERP' },
    { path: `${API}/transform?debtorNo=DE-1001&name=Musterbau%20GmbH&amount=120000&provider=Creditreform`, label: 'Vom SAP-IDoc zum kanonischen Modell und zur Auskunftei' },
  ],
  Overview() {
    const api = useTopology()
    return <ApiState api={api} what="die Betriebswerte des Integration Layers">{(t) => <HubOverview t={t} />}</ApiState>
  },
  List,
  Function({ params }) {
    return (
      <TransformCalc initial={{
        debtorNo: textParam(params, 'debtorNo'), name: textParam(params, 'name'),
        amount: numParam(params, 'amount'), provider: textParam(params, 'provider'),
      }} />
    )
  },
}

export default app
