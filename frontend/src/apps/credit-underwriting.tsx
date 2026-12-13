import { useApi } from '../api'
import { AppList, numParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { eur, int } from '../format'
import meta from '../products/meta/credit-underwriting.json'
import { Application, UnderwriteCalculator, Underwriting, UnderwritingView, rate } from '../products/CreditUnderwriting'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Core Credit Underwriting - underwriting for trade credit insurers (ADR-0005). */

const API = meta.apiBase
const useUnderwriting = () => useApi<Underwriting>(`${API}/underwriting`, { refreshMs: 10_000 })

/** Urgency: manual applications first (waiting for the underwriter), then by requested limit. */
const byUrgency = (a: Application, b: Application) => Number(a.autoProcessed) - Number(b.autoProcessed) || b.requestedLimit - a.requestedLimit

const columns: Column<Application>[] = [
  { key: 'a', header: 'Antrag', width: '11rem', render: (a) => <><strong>{a.buyer}</strong><br /><small className="muted">{a.applicationId}</small></> },
  { key: 's', header: 'Käufer-Score', num: true, render: (a) => int(a.buyerScore) },
  { key: 'r', header: 'beantragt', num: true, render: (a) => eur(a.requestedLimit) },
  { key: 'g', header: 'gewährt', num: true, render: (a) => <>{eur(a.grantedLimit)}{a.cappedByScore && <><br /><small className="muted">gekappt</small></>}</> },
  { key: 'p', header: 'Prämie', num: true, render: (a) => rate(a.premiumRate) },
  { key: 'w', header: 'Bearbeitung', render: (a) => <Badge tone={a.autoProcessed ? 'info' : 'neutral'}>{a.autoProcessed ? 'Dunkelverarbeitung' : 'manuell'}</Badge> },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/underwriting`, label: 'Limitanträge, Dunkelverarbeitungsquote und Anträge je Score-Band' },
    { path: `${API}/underwrite?requestedLimit=400000&buyerScore=72`, label: 'Zeichnung eines Limitantrags mit Score-Kappung' },
    { path: `${API}/policies`, label: 'Älterer Listen-Endpunkt: Policen' },
  ],
  Overview() {
    const api = useUnderwriting()
    return <ApiState api={api} what="die Limitanträge">{(d) => <UnderwritingView d={d} />}</ApiState>
  },
  List({ onPick }) {
    const api = useUnderwriting()
    return (
      <ApiState api={api} what="die Limitanträge">
        {(d) => (
          <AppList<Application>
            rows={[...d.applications].sort(byUrgency)} columns={columns} rowKey={(a) => a.applicationId}
            search={(a) => `${a.buyer} ${a.applicationId}`} searchLabel="Antrag suchen" searchHint="Käufer oder Antragsnummer"
            filter={{
              label: 'Bearbeitungsweg',
              options: [
                { value: 'manual', label: 'manuell (Underwriter)', test: (a) => !a.autoProcessed },
                { value: 'auto', label: 'Dunkelverarbeitung', test: (a) => a.autoProcessed },
              ],
            }}
            onPick={(a) => onPick({ requestedLimit: a.requestedLimit, buyerScore: a.buyerScore })}
            pickLabel="Zeichnen" noun="Limitanträgen" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    return <UnderwriteCalculator initial={{ requestedLimit: numParam(params, 'requestedLimit'), buyerScore: numParam(params, 'buyerScore') }} />
  },
}

export default app
