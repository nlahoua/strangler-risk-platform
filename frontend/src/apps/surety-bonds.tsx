import { useApi } from '../api'
import { AppList, numParam, textParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { eur, int } from '../format'
import meta from '../products/meta/surety-bonds.json'
import { IssueCalculator, Portfolio, PortfolioView, STAGE_TEXT, SuretyItem } from '../products/SuretyBonds'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Core Surety Bonds - surety bond management (ADR-0005). */

const API = meta.apiBase
const usePortfolio = () => useApi<Portfolio>(`${API}/portfolio`, { refreshMs: 10_000 })

/** Urgency: open stages first (application before review before issuance), active surety bonds last. */
const STAGES = ['Antrag', 'Prüfung', 'Policierung', 'Urkunde']
const stageRank = (s: string) => { const i = STAGES.indexOf(s); return i < 0 ? STAGES.length : i }
const byUrgency = (a: SuretyItem, b: SuretyItem) => stageRank(a.stage) - stageRank(b.stage) || b.amount - a.amount

const columns: Column<SuretyItem>[] = [
  { key: 'b', header: 'Bürgschaft', width: '10rem', render: (s) => <><strong>{s.id}</strong><br /><small className="muted">{s.type}</small></> },
  { key: 'p', header: 'Auftraggeber', render: (s) => s.principal },
  { key: 'a', header: 'Betrag', num: true, render: (s) => eur(s.amount) },
  { key: 't', header: 'Laufzeit', num: true, render: (s) => `${int(s.termMonths)} Mon.` },
  { key: 's', header: 'Stufe', render: (s) => <Badge tone={s.stage === 'Urkunde' ? 'ok' : 'neutral'} title={STAGE_TEXT[s.stage]}>{s.stage}</Badge> },
  { key: 'f', header: 'Fälligkeit', render: (s) => s.maturityQuarter },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/portfolio`, label: 'Bürgschaftsbestand, Lebenszyklus, Avalrahmen und Fälligkeiten' },
    { path: `${API}/issue?principal=Musterbau%20GmbH&amount=250000&termMonths=24`, label: 'Ausstellung einer Bürgschaft (Simulation, Bestand bleibt unverändert)' },
    { path: `${API}/sureties`, label: 'Älterer Listen-Endpunkt: Bürgschaften' },
  ],
  Overview() {
    const api = usePortfolio()
    return <ApiState api={api} what="den Bürgschaftsbestand">{(d) => <PortfolioView d={d} />}</ApiState>
  },
  List({ onPick }) {
    const api = usePortfolio()
    return (
      <ApiState api={api} what="die Bürgschaften">
        {(d) => (
          <AppList<SuretyItem>
            rows={[...d.sureties].sort(byUrgency)} columns={columns} rowKey={(s) => s.id}
            search={(s) => `${s.id} ${s.principal} ${s.type}`} searchLabel="Bürgschaft suchen" searchHint="Nummer, Auftraggeber oder Art"
            filter={{ label: 'Stufe', options: STAGES.map((st) => ({ value: st, label: st, test: (s: SuretyItem) => s.stage === st })) }}
            onPick={(s) => onPick({ principal: s.principal, amount: s.amount, termMonths: s.termMonths })}
            pickLabel="Ausstellen" noun="Bürgschaften" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    const api = usePortfolio()
    return (
      <IssueCalculator facilities={api.data?.facilities}
        initial={{ principal: textParam(params, 'principal'), amount: numParam(params, 'amount'), termMonths: numParam(params, 'termMonths') }} />
    )
  },
}

export default app
