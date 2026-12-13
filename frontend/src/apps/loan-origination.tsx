import { useApi } from '../api'
import { AppList, numParam, textParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { eur, pct, sec } from '../format'
import meta from '../products/meta/loan-origination.json'
import { Application, Pipeline, PipelineView, RESULT, Result, StpCalculator } from '../products/LoanOrigination'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Core Loan Origination - credit and leasing decisions (ADR-0005). */

const API = meta.apiBase
const usePipeline = () => useApi<Pipeline>(`${API}/pipeline`, { refreshMs: 10_000 })

/** Urgency: manual reviews first (waiting for case handling), then rejections, then approvals. */
const RANK: Record<Result, number> = { REVIEW: 0, DECLINE: 1, APPROVE: 2 }
const byUrgency = (a: Application, b: Application) => RANK[a.result] - RANK[b.result] || b.amount - a.amount

const columns: Column<Application>[] = [
  { key: 'a', header: 'Antrag', render: (a) => <><strong>{a.requestId}</strong><br /><small className="muted">{a.product}</small></> },
  { key: 'b', header: 'Betrag', num: true, render: (a) => eur(a.amount) },
  { key: 'r', header: 'Rating', center: true, render: (a) => a.rating },
  { key: 'c', header: 'Besicherung', num: true, render: (a) => pct(a.collateralRatio) },
  { key: 'e', header: 'Ergebnis', render: (a) => <Badge tone={RESULT[a.result].tone}>{RESULT[a.result].label}</Badge> },
  { key: 's', header: 'Entscheidungszeit', num: true, render: (a) => sec(a.seconds) },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/pipeline`, label: 'Antragsstrecke: Anträge, STP-Quote und Ergebnisse je Ratingklasse' },
    { path: `${API}/decide?amount=250000&rating=B&collateral=0.3`, label: 'STP-Entscheidung mit revisionssicherem Pfad' },
    { path: `${API}/decisions`, label: 'Älterer Listen-Endpunkt: STP-Entscheidungen' },
  ],
  Overview() {
    const api = usePipeline()
    return <ApiState api={api} what="die Antragsstrecke">{(d) => <PipelineView d={d} />}</ApiState>
  },
  List({ onPick }) {
    const api = usePipeline()
    return (
      <ApiState api={api} what="die Anträge">
        {(d) => (
          <AppList<Application>
            rows={[...d.applications].sort(byUrgency)} columns={columns} rowKey={(a) => a.requestId}
            search={(a) => `${a.requestId} ${a.product}`} searchLabel="Antrag suchen" searchHint="Antragsnummer oder Produkt"
            filter={{
              label: 'Ergebnis',
              options: (['REVIEW', 'DECLINE', 'APPROVE'] as Result[]).map((r) => ({ value: r, label: RESULT[r].label, test: (a: Application) => a.result === r })),
            }}
            onPick={(a) => onPick({ amount: a.amount, rating: a.rating, collateral: a.collateralRatio })}
            pickLabel="Entscheiden" noun="Anträgen" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    return <StpCalculator initial={{ amount: numParam(params, 'amount'), rating: textParam(params, 'rating'), collateral: numParam(params, 'collateral') }} />
  },
}

export default app
