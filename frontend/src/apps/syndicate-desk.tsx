import { useApi } from '../api'
import { AppList, numParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { eur } from '../format'
import meta from '../products/meta/syndicate-desk.json'
import { Customer, SyndicateDeskCalc, SyndicateDeskOverview, Portfolio } from '../products/SyndicateDesk'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Multi-Insurer Desk - multi-insurer management (ADR-0005). */

const API = meta.apiBase
const usePortfolio = () => useApi<Portfolio>(`${API}/portfolio`, { refreshMs: 10_000 })

/** Urgency: largest coverage gap first, then by required limit. */
const byUrgency = (a: Customer, b: Customer) => b.uncovered - a.uncovered || b.requiredLimit - a.requiredLimit

const columns: Column<Customer>[] = [
  { key: 'c', header: 'Kunde', width: '11rem', render: (c) => <strong>{c.customer}</strong> },
  { key: 'r', header: 'benötigtes Limit', num: true, render: (c) => eur(c.requiredLimit) },
  { key: 'g', header: 'gedeckt', num: true, render: (c) => eur(c.covered) },
  { key: 'u', header: 'ungedeckt', num: true, render: (c) => (c.uncovered > 0 ? eur(c.uncovered) : '–') },
  { key: 'v', header: 'Versicherer', render: (c) => c.shares.filter((s) => s.share > 0).map((s) => s.insurer).join(', ') },
  { key: 's', header: 'Deckung', render: (c) => <Badge tone={c.uncovered > 0 ? 'warn' : 'ok'}>{c.uncovered > 0 ? 'Deckungslücke' : 'voll gedeckt'}</Badge> },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/portfolio`, label: 'Kunden des Programms, Versicherer mit Kapazität und Deckungsquote' },
    { path: `${API}/allocate?totalLimit=1000000`, label: 'Verteilung eines zusätzlichen Limits auf die freie Kapazität' },
    { path: `${API}/allocations`, label: 'Älterer Listen-Endpunkt: Limitverteilungen' },
  ],
  Overview() {
    const api = usePortfolio()
    return <ApiState api={api} what="die Limitverteilung des Programms">{(p) => <SyndicateDeskOverview p={p} />}</ApiState>
  },
  List({ onPick }) {
    const api = usePortfolio()
    return (
      <ApiState api={api} what="die Kunden des Programms">
        {(p) => (
          <AppList<Customer>
            rows={[...p.customers].sort(byUrgency)} columns={columns} rowKey={(c) => c.customer}
            search={(c) => `${c.customer} ${c.shares.map((s) => s.insurer).join(' ')}`} searchLabel="Kunde suchen" searchHint="Kunde oder Versicherer"
            filter={{
              label: 'Deckung',
              options: [
                { value: 'gap', label: 'mit Deckungslücke', test: (c) => c.uncovered > 0 },
                { value: 'full', label: 'voll gedeckt', test: (c) => c.uncovered <= 0 },
              ],
            }}
            onPick={(c) => onPick({ totalLimit: c.requiredLimit })}
            pickLabel="Limit verteilen" noun="Kunden" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    const api = usePortfolio()
    return <SyndicateDeskCalc p={api.data} initial={{ totalLimit: numParam(params, 'totalLimit') }} />
  },
}

export default app
