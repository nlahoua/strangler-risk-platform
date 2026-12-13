import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, ColumnChart, Meter } from '../charts'
import { eur, int, ms, pct, pct1, word } from '../format'
import { STATUS } from '../theme'
import { ApiState, Badge, CalcPanel, Kpi, KpiRow, NumberInput, ResultRow, Section, Select } from '../ui'
import './p1-core.css'

/* JSON of the API /api/pos-credit (backend: PosCreditDtos) */
export interface Site { site: string; customer: string; limit: number; used: number; available: number; utilization: number }
export interface Sites {
  kpis: { requestsToday: number; approvalRate: number; avgResponseMs: number; sitesNearLimit: number }
  sites: Site[]
  hourly: { hour: number; approved: number; declined: number }[]
}
interface Check {
  site: string; customer: string; amount: number; limit: number; used: number; available: number
  approved: boolean; result: string; remainingAfter: number
}

const API = '/api/pos-credit'
const hh = (h: number) => String(h).padStart(2, '0')
export const statusOf = (u: number) => (u >= 1 ? { tone: 'bad' as const, label: 'ausgeschöpft' } : u >= 0.8 ? { tone: 'warn' as const, label: 'nahe Limit' } : undefined)

function SitesChart({ d }: { d: Sites }) {
  const sorted = [...d.sites].sort((a, b) => b.utilization - a.utilization)
  const near = sorted.filter((s) => s.utilization >= 0.8)
  const tightest = [...near].sort((a, b) => a.available - b.available)[0]
  const title = near.length === 0 ? 'Alle Baustellen haben ausreichend freies Limit'
    : `${word(near.length, true)} von ${word(d.sites.length)} Baustellen sind zu mindestens 80 % ausgelastet – auf „${tightest.site}" sind nur noch ${eur(tightest.available)} frei`
  return (
    <ChartCard title={title}
      subtitle="Belegtes Baustellenlimit in € (offene Posten und heute freigegebene Einkäufe) · Marke = Baustellenlimit · Statusfarbe ab 80 %"
      source="Stand nach dem simulierten Geschäftstag; synthetische Baustellen und Kunden."
      table={{
        head: ['Baustelle', 'Kunde', 'Limit', 'Belegt', 'Frei', 'Auslastung'],
        rows: sorted.map((s) => [s.site, s.customer, eur(s.limit), eur(s.used), eur(s.available), pct1(s.utilization)]),
        align: ['left', 'left', 'right', 'right', 'right', 'right'],
      }}>
      <BarList format={eur} valueLabel="Belegt" markerLabel="Baustellenlimit" labelWidth="minmax(9rem, 32%)"
        items={sorted.map((s) => ({
          label: s.site, sub: `${s.customer} · ${pct1(s.utilization)} belegt · frei ${eur(s.available)}`, value: s.used,
          marker: s.limit, markerDisplay: eur(s.limit), status: statusOf(s.utilization),
        }))}
        ariaLabel={`Auslastung der Baustellenlimite: ${sorted.map((s) => `${s.site} ${pct1(s.utilization)}`).join(', ')}`} />
    </ChartCard>
  )
}

function HourlyChart({ d }: { d: Sites }) {
  const totals = d.hourly.map((h) => h.approved + h.declined)
  const peak = d.hourly[totals.indexOf(Math.max(...totals))]
  const declined = d.hourly.reduce((s, h) => s + h.declined, 0)
  const afternoon = d.hourly.filter((h) => h.hour >= 12).reduce((s, h) => s + h.declined, 0)
  const title = `Spitzenlast um ${peak.hour} Uhr mit ${peak.approved + peak.declined} Anfragen${declined && afternoon / declined > 0.5
    ? ` – ${word(afternoon)} der ${word(declined)} Ablehnungen fallen ab 12 Uhr, wenn Baustellenlimite knapp werden` : ''}`
  return (
    <ChartCard title={title}
      subtitle="POS-Anfragen je Stunde des Geschäftstags, gestapelt nach Ergebnis"
      source="Die Stunde 07 umfasst Anfragen von 07:00 bis 07:59 Uhr."
      table={{ head: ['Stunde', 'freigegeben', 'abgelehnt'], rows: d.hourly.map((h) => [`${hh(h.hour)}:00–${hh(h.hour)}:59`, h.approved, h.declined]) }}>
      <ColumnChart stacked height={250} unit="Anfragen je Stunde" categories={d.hourly.map((h) => hh(h.hour))}
        series={[
          { key: 'approved', label: 'freigegeben', color: STATUS.good, values: d.hourly.map((h) => h.approved) },
          { key: 'declined', label: 'abgelehnt', color: STATUS.crit, values: d.hourly.map((h) => h.declined) },
        ]}
        ariaLabel={`POS-Anfragen je Stunde: ${d.hourly.map((h) => `${hh(h.hour)} Uhr ${h.approved} freigegeben, ${h.declined} abgelehnt`).join('; ')}`} />
    </ChartCard>
  )
}

export function SitesView({ d }: { d: Sites }) {
  return (
    <>
      <KpiRow>
        <Kpi value={int(d.kpis.requestsToday)} label="POS-Anfragen heute" hint="Warenausgabe, 07–17 Uhr" />
        <Kpi value={pct(d.kpis.approvalRate)} label="sofort freigegeben" hint={`${int(Math.round(d.kpis.requestsToday * (1 - d.kpis.approvalRate)))} Anfragen abgelehnt`} />
        <Kpi value={ms(d.kpis.avgResponseMs)} label="Ø Antwortzeit der Bonitätsprüfung" hint="Entscheidung, bevor die Ware das Lager verlässt" />
        <Kpi value={`${d.kpis.sitesNearLimit} von ${d.sites.length}`} label="Baustellen nahe am Limit" hint="Auslastung ab 80 %" />
      </KpiRow>
      <SitesChart d={d} />
      <HourlyChart d={d} />
    </>
  )
}

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function PosCheck({ sites, initial }: { sites: Site[] | undefined; initial?: { site?: string; amount?: number } }) {
  const [site, setSite] = useState(initial?.site ?? 'Baustelle Nord')
  const [amount, setAmount] = useState(initial?.amount !== undefined ? String(initial.amount) : '4500')
  const build = () => `${API}/check?${qs({ site, amount: amount.trim() })}`
  const [path, setPath] = useState(build)
  const api = useApi<Check>(path)
  const known = sites?.map((s) => ({ value: s.site, label: `${s.site} · ${s.customer}` }))
    ?? [{ value: 'Baustelle Nord', label: 'Baustelle Nord' }, { value: 'Baustelle Süd', label: 'Baustelle Süd' }]
  // A taken-over construction site stays selectable, even before the list has loaded
  const options = known.some((o) => o.value === site) ? known : [...known, { value: site, label: site }]
  return (
    <CalcPanel title="Prüfung an der Warenausgabe" api={api} onSubmit={() => setPath(build())}
      paramLabels={{ site: 'Baustelle', amount: 'Warenkorb' }}
      intro="Der Warenkorb wird gegen das freie Limit der Baustelle geprüft – so, wie es das Kassensystem über die POS-Schnittstelle tut."
      inputs={<>
        <Select label="Baustelle" value={site} onChange={setSite} options={options} />
        <NumberInput label="Warenkorb" value={amount} onChange={setAmount} unit="€" min={1} step={100} format={(v) => eur(v, 2)} hint="größer als 0, höchstens 1 Mio. €" />
      </>}>
      {(r) => {
        const after = r.approved ? r.used + r.amount : r.used
        return (
          <div className="p1-result">
            <div className="p1-result-head">
              <Badge tone={r.approved ? 'ok' : 'bad'}>{r.approved ? 'freigegeben' : 'abgelehnt'}</Badge>
              <span className="p1-big">{eur(r.remainingAfter, 2)}</span>
              <span className="hint">{r.approved ? 'Restlimit nach dem Einkauf' : 'freies Limit (unverändert)'}</span>
            </div>
            <ResultRow label="Baustelle · Kunde" value={`${r.site} · ${r.customer}`} />
            <ResultRow label="Baustellenlimit" value={eur(r.limit, 2)} />
            <ResultRow label="bereits belegt" value={eur(r.used, 2)} />
            <ResultRow label="frei vor dem Einkauf" value={eur(r.available, 2)} />
            <ResultRow label="Warenkorb" value={eur(r.amount, 2)} strong />
            <p className="hint" style={{ margin: '.75rem 0 .3rem' }}>Auslastung des Baustellenlimits {r.approved ? 'nach dem Einkauf' : '(Einkauf nicht gebucht)'}</p>
            <Meter value={r.limit ? after / r.limit : 0} label={`Auslastung ${r.site}`} tone={after / r.limit >= 1 ? 'bad' : after / r.limit >= 0.8 ? 'warn' : undefined}
              thresholds={[{ value: 0.8, label: '80 %' }]} />
            <p className="hint p1-reason">Ergebnis der API: {r.result}{r.approved ? '' : ` – der Warenkorb übersteigt das freie Limit um ${eur(r.amount - r.available, 2)}`}.</p>
          </div>
        )
      }}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function PosCreditCockpit() {
  const api = useApi<Sites>(`${API}/sites`)
  return (
    <>
      <ApiState api={api} what="die Baustellenlimite">{(d) => <SitesView d={d} />}</ApiState>
      <Section title="Live-Berechnung über die REST-API" intro="Jede Prüfung ist ein echter Aufruf des Spring-Boot-Backends; die Antwortzeit wird im Browser gemessen.">
        <PosCheck sites={api.data?.sites} />
      </Section>
    </>
  )
}
