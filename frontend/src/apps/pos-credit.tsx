import { useApi } from '../api'
import { AppList, numParam, textParam } from '../app/AppList'
import { ProductApp } from '../app/types'
import { Meter } from '../charts'
import { eur } from '../format'
import meta from '../products/meta/pos-credit.json'
import { PosCheck, Site, Sites, SitesView, statusOf } from '../products/PosCredit'
import { ApiState, Badge, Column } from '../ui'

/** Standalone app Core POS Credit - limit check at the point of sale (ADR-0005). */

const API = meta.apiBase
const useSites = () => useApi<Sites>(`${API}/sites`, { refreshMs: 10_000 })

const columns: Column<Site>[] = [
  { key: 's', header: 'Baustelle', width: '11rem', render: (s) => <><strong>{s.site}</strong><br /><small className="muted">{s.customer}</small></> },
  { key: 'l', header: 'Baustellenlimit', num: true, render: (s) => eur(s.limit) },
  { key: 'u', header: 'belegt', num: true, render: (s) => eur(s.used) },
  { key: 'a', header: 'frei', num: true, render: (s) => eur(s.available) },
  { key: 'm', header: 'Auslastung', width: '9rem', render: (s) => (
    <Meter value={s.utilization} size="sm" label={`Auslastung ${s.site}`} tone={statusOf(s.utilization)?.tone} thresholds={[{ value: 0.8 }]} />
  ) },
  { key: 'st', header: 'Status', render: (s) => {
    const st = statusOf(s.utilization)
    return <Badge tone={st?.tone ?? 'ok'}>{st?.label ?? 'frei'}</Badge>
  } },
]

const app: ProductApp = {
  meta,
  endpoints: [
    { path: `${API}/sites`, label: 'Baustellenlimite, Auslastung und POS-Anfragen je Stunde' },
    { path: `${API}/check?site=Baustelle%20Nord&amount=4500`, label: 'Prüfung eines Warenkorbs an der Warenausgabe' },
    { path: `${API}/pos`, label: 'Älterer Listen-Endpunkt: POS-Entscheidungen' },
  ],
  Overview() {
    const api = useSites()
    return <ApiState api={api} what="die Baustellenlimite">{(d) => <SitesView d={d} />}</ApiState>
  },
  List({ onPick }) {
    const api = useSites()
    return (
      <ApiState api={api} what="die Baustellen">
        {(d) => (
          <AppList<Site>
            rows={[...d.sites].sort((a, b) => b.utilization - a.utilization)} columns={columns} rowKey={(s) => s.site}
            search={(s) => `${s.site} ${s.customer}`} searchLabel="Baustelle suchen" searchHint="Baustelle oder Kunde"
            filter={{
              label: 'Auslastung',
              options: [
                { value: 'near', label: 'ab 80 % (nahe Limit)', test: (s) => s.utilization >= 0.8 },
                { value: 'free', label: 'unter 80 %', test: (s) => s.utilization < 0.8 },
              ],
            }}
            onPick={(s) => onPick({ site: s.site })}
            pickLabel="Einkauf prüfen" noun="Baustellen" />
        )}
      </ApiState>
    )
  },
  Function({ params }) {
    const api = useSites()
    return <PosCheck sites={api.data?.sites} initial={{ site: textParam(params, 'site'), amount: numParam(params, 'amount') }} />
  },
}

export default app
