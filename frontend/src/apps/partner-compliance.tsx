import { useApi } from '../api'
import { AppList, textParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import meta from '../products/meta/partner-compliance.json'
import { PartnerComplianceCalc, PartnerComplianceOverview, Monitoring, Partner, byUrgency, partnerColumns } from '../products/PartnerCompliance'
import { SCREEN_STATUS } from '../products/p2-shared'
import { ApiState } from '../ui'

/** Standalone app Partner Screening - partner screening and LkSG (ADR-0005). */

const API = meta.apiBase
const useMonitoring = () => useApi<Monitoring>(`${API}/monitoring`, { refreshMs: 10_000 })

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/monitoring`, label: 'Überwachte Geschäftspartner, Treffer je Liste und LkSG-Risiko' },
    { path: `${API}/screen?name=Shadow%20Trading%20Limited&country=GB`, label: 'Abgleich eines Namens gegen die Sanktions- und PEP-Liste' },
    { path: `${API}/screenings`, label: 'Älterer Listen-Endpunkt: Prüfergebnisse' },
  ],
  Overview() {
    const api = useMonitoring()
    return <ApiState api={api} what="die Überwachung der Geschäftspartner">{(m) => <PartnerComplianceOverview m={m} />}</ApiState>
  },
  List({ onPick }) {
    const api = useMonitoring()
    return (
      <ApiState api={api} what="die Geschäftspartner">
        {(m) => (
          <AppList<Partner>
            rows={[...m.partners].sort(byUrgency)}
            columns={partnerColumns}
            rowKey={(p) => p.name}
            search={(p) => `${p.name} ${p.sector} ${p.country}`}
            searchLabel="Geschäftspartner suchen" searchHint="Name, Branche oder Land"
            filter={{
              label: 'Prüfergebnis',
              options: ['HIT', 'POSSIBLE', 'CLEAR'].map((code) => ({ value: code, label: SCREEN_STATUS[code].label, test: (p: Partner) => p.status === code })),
            }}
            onPick={(p) => onPick({ name: p.name, country: p.country })}
            pickLabel="Prüfen" noun="Geschäftspartnern" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    return <PartnerComplianceCalc initial={{ name: textParam(params, 'name'), country: textParam(params, 'country') }} />
  },
}

export default app
