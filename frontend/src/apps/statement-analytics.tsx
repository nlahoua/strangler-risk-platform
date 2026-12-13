import { useApi } from '../api'
import { AppList, numParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import meta from '../products/meta/statement-analytics.json'
import { Balance, Company, StatementAnalyticsCalc, StatementAnalyticsOverview, Portfolio, companyColumns } from '../products/StatementAnalytics'
import { RATING } from '../products/p2-shared'
import { ApiState } from '../ui'

/** Standalone app Statement Analytics - analysis of annual financial statements (ADR-0005). */

const API = meta.apiBase
const usePortfolio = () => useApi<Portfolio>(`${API}/portfolio`, { refreshMs: 10_000 })
const BALANCE_KEYS: (keyof Balance)[] = ['equity', 'totalAssets', 'ebit', 'interest', 'currentAssets', 'currentLiab']

/** Urgency: weakest rating first, within each rating by ascending equity ratio. */
const RATING_RANK: Record<string, number> = { C: 0, B: 1, A: 2 }
const byUrgency = (a: Company, b: Company) => (RATING_RANK[a.rating] ?? 3) - (RATING_RANK[b.rating] ?? 3) || a.equityRatio - b.equityRatio

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/portfolio`, label: 'Analysierte Jahresabschlüsse, Peer-Group und Ratingverteilung' },
    { path: `${API}/analyze?equity=2100000&totalAssets=9800000&ebit=780000&interest=210000&currentAssets=6400000&currentLiab=3900000`, label: 'Kennzahlen und Rating aus sechs Bilanzwerten' },
    { path: `${API}/analyses`, label: 'Älterer Listen-Endpunkt: Bilanzanalysen' },
  ],
  Overview() {
    const api = usePortfolio()
    return <ApiState api={api} what="die analysierten Jahresabschlüsse">{(p) => <StatementAnalyticsOverview p={p} />}</ApiState>
  },
  List({ onPick }) {
    const api = usePortfolio()
    return (
      <ApiState api={api} what="die Jahresabschlüsse">
        {(p) => (
          <AppList<Company>
            rows={[...p.companies].sort(byUrgency)} columns={companyColumns} rowKey={(c) => c.company}
            search={(c) => `${c.company} ${c.industry}`} searchLabel="Unternehmen suchen" searchHint="Name oder Branche"
            filter={{ label: 'Ratingklasse', options: ['C', 'B', 'A'].map((r) => ({ value: r, label: RATING[r].label, test: (c: Company) => c.rating === r })) }}
            onPick={(c) => onPick({ ...c.balance })}
            pickLabel="Analysieren" noun="Jahresabschlüssen" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    const initial = Object.fromEntries(BALANCE_KEYS.map((k) => [k, numParam(params, k)])) as Partial<Balance>
    return <StatementAnalyticsCalc initial={initial} />
  },
}

export default app
