import { useApi } from '../api'
import { AppList, numParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { Meter } from '../charts'
import { eur, eurCompact, int } from '../format'
import meta from '../products/meta/trade-credit.json'
import { Debtor, LimitCalculator, Portfolio, PortfolioView } from '../products/TradeCredit'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Core Trade Credit - receivables and credit risk management (ADR-0005). */

const API = meta.apiBase
const usePortfolio = () => useApi<Portfolio>(`${API}/portfolio`, { refreshMs: 10_000 })

/** Urgency: blocked debtors first, then by limit utilization. */
const byUrgency = (a: Debtor, b: Debtor) => Number(a.approved) - Number(b.approved) || (b.utilization ?? 0) - (a.utilization ?? 0)

const columns: Column<Debtor>[] = [
  { key: 'd', header: 'Debitor', width: '12rem', render: (d) => <><strong>{d.customer}</strong><br /><small className="muted">{d.industry} · Umsatz {eurCompact(d.revenue)}</small></> },
  { key: 's', header: 'Score', num: true, render: (d) => int(d.score) },
  { key: 'o', header: 'Überfällig', num: true, render: (d) => (d.daysOverdue ? `${int(d.daysOverdue)} Tage` : '–') },
  { key: 'f', header: 'Offene Forderungen', num: true, render: (d) => eur(d.exposure) },
  { key: 'l', header: 'Kreditlimit', num: true, render: (d) => (d.approved ? eur(d.limit) : '–') },
  { key: 'u', header: 'Auslastung', width: '9rem', render: (d) => (d.utilization === null
    ? <span className="muted">kein Limit</span>
    : <Meter value={d.utilization} size="sm" label={`Limitauslastung ${d.customer}`}
        tone={d.utilization > 1 ? 'bad' : d.utilization >= 0.8 ? 'warn' : undefined} thresholds={[{ value: 0.8 }, { value: 1 }]} />) },
  { key: 'st', header: 'Status', render: (d) => <Badge tone={d.approved ? 'ok' : 'bad'}>{d.approved ? 'freigegeben' : 'gesperrt'}</Badge> },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/portfolio`, label: 'Debitoren, Kennzahlen und Fälligkeitsstruktur des Portfolios' },
    { path: `${API}/evaluate?revenue=5000000&score=92&daysOverdue=0`, label: 'Kreditlimit aus Umsatz, Score und Zahlungsverhalten' },
    { path: `${API}/credit-limits`, label: 'Älterer Listen-Endpunkt: Kreditentscheidungen' },
  ],
  Overview() {
    const api = usePortfolio()
    return <ApiState api={api} what="die Debitorenübersicht">{(d) => <PortfolioView d={d} />}</ApiState>
  },
  List({ onPick }) {
    const api = usePortfolio()
    return (
      <ApiState api={api} what="die Debitoren">
        {(p) => (
          <AppList<Debtor>
            rows={[...p.debtors].sort(byUrgency)} columns={columns} rowKey={(d) => d.customer}
            search={(d) => `${d.customer} ${d.industry}`} searchLabel="Debitor suchen" searchHint="Name oder Branche"
            filter={{
              label: 'Status',
              options: [
                { value: 'blocked', label: 'gesperrt', test: (d) => !d.approved },
                { value: 'over', label: 'über 80 % Auslastung', test: (d) => (d.utilization ?? 0) >= 0.8 },
                { value: 'approved', label: 'freigegeben', test: (d) => d.approved },
              ],
            }}
            onPick={(d) => onPick({ revenue: d.revenue, score: d.score, daysOverdue: d.daysOverdue })}
            pickLabel="Limit prüfen" noun="Debitoren" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    return <LimitCalculator initial={{ revenue: numParam(params, 'revenue'), score: numParam(params, 'score'), daysOverdue: numParam(params, 'daysOverdue') }} />
  },
}

export default app
