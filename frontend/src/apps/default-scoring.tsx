import { useApi } from '../api'
import { AppList, numParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { dec, int, pct, pct1 } from '../format'
import meta from '../products/meta/default-scoring.json'
import { DefaultScoringOverview, Calculator, Company, Portfolio, Regulation } from '../products/DefaultScoring'
import { CodeBadge, RISK_BAND } from '../products/p2-shared'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Default Risk AI - default prediction with explainable AI (ADR-0005). */

const API = meta.apiBase
const usePortfolio = () => useApi<Portfolio>(`${API}/portfolio`, { refreshMs: 10_000 })

/** Urgency: highest default probability first. */
const byUrgency = (a: Company, b: Company) => b.defaultProbability - a.defaultProbability

const columns: Column<Company>[] = [
  { key: 'c', header: 'Unternehmen', width: '13rem', render: (c) => <strong>{c.company}</strong> },
  { key: 'd', header: 'Ø Überfälligkeit', num: true, render: (c) => `${dec(c.daysPastDue, 0)} Tage` },
  { key: 's', header: 'Stornierungen', num: true, render: (c) => int(c.cancellations) },
  { key: 'l', header: 'verspätet', num: true, render: (c) => pct(c.lateRatio) },
  { key: 'p', header: 'Ausfallwahrscheinlichkeit', num: true, render: (c) => pct1(c.defaultProbability) },
  { key: 'b', header: 'Risikoband', render: (c) => <CodeBadge map={RISK_BAND} code={c.band} /> },
  { key: 'r', header: 'Prüfung', render: (c) => (c.humanReview ? <Badge tone="bad">manuell</Badge> : <span className="muted">automatisch</span>) },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/portfolio`, label: 'Unternehmen mit Prognose, Beiträgen der Merkmale und Verlauf; Modellbeschreibung' },
    { path: `${API}/predict?daysPastDue=20&cancellations=2&lateRatio=0.3`, label: 'Ausfallprognose mit erklärbaren Beiträgen und Modellversion' },
    { path: `${API}/predictions`, label: 'Älterer Listen-Endpunkt: Prognosen' },
  ],
  Overview() {
    const api = usePortfolio()
    return (
      <ApiState api={api} what="die Ausfallprognosen">
        {(p) => (
          <>
            <DefaultScoringOverview p={p} />
            <Regulation model={p.model} />
          </>
        )}
      </ApiState>
    )
  },
  List({ onPick }) {
    const api = usePortfolio()
    return (
      <ApiState api={api} what="die Unternehmen">
        {(p) => (
          <AppList<Company>
            rows={[...p.companies].sort(byUrgency)} columns={columns} rowKey={(c) => c.company}
            search={(c) => c.company} searchLabel="Unternehmen suchen" searchHint="Name des Unternehmens"
            filter={{ label: 'Risikoband', options: ['HIGH', 'ELEVATED', 'LOW'].map((b) => ({ value: b, label: RISK_BAND[b].label, test: (c: Company) => c.band === b })) }}
            onPick={(c) => onPick({ daysPastDue: c.daysPastDue, cancellations: c.cancellations, lateRatio: c.lateRatio })}
            pickLabel="Erklären" noun="Unternehmen" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    const api = usePortfolio()
    return (
      <Calculator model={api.data?.model}
        initial={{ daysPastDue: numParam(params, 'daysPastDue'), cancellations: numParam(params, 'cancellations'), lateRatio: numParam(params, 'lateRatio') }} />
    )
  },
}

export default app
