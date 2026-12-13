import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, BarItem, ChartCard, ColumnChart, ScatterPlot, Waterfall } from '../charts'
import { dec, eur, eurCompact, int, pct, word } from '../format'
import { BLUE_RAMP, ENTITY, STATUS } from '../theme'
import { ApiState, Badge, CalcPanel, Kpi, KpiRow, NumberInput, RangeInput, ResultRow, Section } from '../ui'
import './p1-core.css'

/* JSON of the API /api/trade-credit (backend: TradeCreditDtos) */
export interface Debtor {
  customer: string; industry: string; revenue: number; score: number; daysOverdue: number
  exposure: number; limit: number; utilization: number | null; approved: boolean
}
export interface Portfolio {
  kpis: { debtors: number; totalExposure: number; totalLimit: number; utilization: number; overdueShare: number; blocked: number }
  debtors: Debtor[]
  aging: { bucket: string; amount: number }[]
}
interface Evaluation {
  revenue: number; score: number; daysOverdue: number; base: number; scoreFactor: number; paymentFactor: number
  calculatedLimit: number; limit: number; approved: boolean; reason: string
}

const API = '/api/trade-credit'
const names = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs[xs.length - 1]}`)

/* ------------------------------------------------------------------ Portfolio */

function UtilizationChart({ d }: { d: Portfolio }) {
  const approved = d.debtors.filter((x) => x.approved).sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0))
  const blocked = d.debtors.filter((x) => !x.approved)
  const over = approved.filter((x) => (x.utilization ?? 0) > 1)
  const near = approved.filter((x) => (x.utilization ?? 0) >= 0.8 && (x.utilization ?? 0) <= 1)
  const items: BarItem[] = [
    ...approved.map((x) => {
      const u = x.utilization ?? 0
      return {
        label: x.customer, sub: `${x.industry} · ${pct(u)} ausgelastet`, value: x.exposure, display: eurCompact(x.exposure),
        marker: x.limit, markerDisplay: eur(x.limit),
        status: u > 1 ? { tone: 'bad' as const, label: 'über Limit' } : u >= 0.8 ? { tone: 'warn' as const, label: 'nahe Limit' } : undefined,
      }
    }),
    ...blocked.map((x) => ({
      label: x.customer, sub: `${x.industry} · kein Limit`, value: x.exposure, display: eurCompact(x.exposure),
      status: { tone: 'bad' as const, label: 'gesperrt' },
    })),
  ]
  const title = over.length === 0 ? 'Alle freigegebenen Debitoren bewegen sich innerhalb ihres Limits'
    : `${word(over.length, true)} ${over.length === 1 ? 'Debitor liegt' : 'Debitoren liegen'} über ${over.length === 1 ? 'seinem' : 'ihrem'} Limit: ${names(over.map((x) => `${x.customer} (${pct(x.utilization ?? 0)})`))}`
  return (
    <ChartCard title={title}
      subtitle={`Offene Forderungen je Debitor in € · Marke = Kreditlimit · Statusfarbe ab 80 % Auslastung (${near.length} nahe am Limit) · gesperrte Debitoren ohne Limit`}
      source="Sortiert nach Auslastung (Forderungen / Limit); gesperrte Debitoren am Ende. Synthetische Debitoren."
      table={{
        head: ['Debitor', 'Branche', 'Forderungen', 'Kreditlimit', 'Auslastung', 'Status'],
        rows: [...approved, ...blocked].map((x) => [x.customer, x.industry, eur(x.exposure), eur(x.limit), x.utilization === null ? '–' : pct(x.utilization), x.approved ? 'freigegeben' : 'gesperrt']),
        align: ['left', 'left', 'right', 'right', 'right', 'left'],
      }}>
      <BarList items={items} format={eurCompact} valueLabel="Offene Forderungen" markerLabel="Kreditlimit" labelWidth="minmax(9rem, 30%)"
        ariaLabel={`Limitauslastung je Debitor: ${items.map((i) => `${i.label} ${i.display}${i.status ? ` (${i.status.label})` : ''}`).join(', ')}`} />
    </ChartCard>
  )
}

function AgingChart({ d }: { d: Portfolio }) {
  const last = d.aging[d.aging.length - 1]
  return (
    <ChartCard
      title={`${pct(d.kpis.overdueShare)} der Forderungen sind überfällig – ${eurCompact(last.amount)} seit mehr als 90 Tagen`}
      subtitle="Offene Forderungen nach Fälligkeitsband in € · je älter, desto dunkler"
      source={`Summe aller Bänder = offene Forderungen (${eurCompact(d.kpis.totalExposure)})`}
      table={{ head: ['Fälligkeit', 'Forderungen', 'Anteil'], rows: d.aging.map((a) => [a.bucket, eur(a.amount), pct(a.amount / d.kpis.totalExposure)]) }}>
      <ColumnChart categories={d.aging.map((a) => a.bucket)} format={eurCompact} height={300}
        series={[{ key: 'amount', label: 'Offene Forderungen', values: d.aging.map((a) => a.amount), colors: d.aging.map((_, i) => BLUE_RAMP[Math.min(i, BLUE_RAMP.length - 1)]) }]}
        ariaLabel={`Altersstruktur der Forderungen: ${d.aging.map((a) => `${a.bucket} ${eurCompact(a.amount)}`).join(', ')}`} />
    </ChartCard>
  )
}

function RiskMatrix({ d }: { d: Portfolio }) {
  const blocked = d.debtors.filter((x) => !x.approved)
  const byScore = blocked.filter((x) => x.score < 50)
  const byDays = blocked.filter((x) => x.daysOverdue >= 90)
  const subject = blocked.length === 2 ? 'Beide gesperrten Debitoren liegen' : blocked.length === 1 ? 'Der gesperrte Debitor liegt' : `${word(blocked.length, true)} gesperrte Debitoren liegen`
  const title = blocked.length === 0 ? 'Kein Debitor ist gesperrt'
    : byScore.length === blocked.length
      ? `${subject} unter der Score-Grenze 50${byDays.length ? ` – ${byDays.length === 1 ? 'einer' : word(byDays.length)} davon zusätzlich über 90 Tage im Verzug` : ''}`
      : `${word(blocked.length, true)} Debitoren sind gesperrt: ${byScore.length} wegen Bonität, ${byDays.length} wegen Zahlungsverzug`
  // Score axis from 30; if a score drops below it in the simulation, the axis starts earlier - with room for the bubble
  const xLo = Math.min(30, Math.floor((Math.min(...d.debtors.map((x) => x.score)) - 5) / 10) * 10)
  return (
    <ChartCard title={title}
      subtitle="Ein Kreis je Debitor · x = Auskunftei-Score · y = überfällige Tage · Kreisfläche = offene Forderungen"
      source="Freigaberegel der Faustformel: Score ≥ 50 und weniger als 90 Tage überfällig."
      table={{
        head: ['Debitor', 'Score', 'Überfällig (Tage)', 'Forderungen', 'Status'],
        rows: d.debtors.map((x) => [x.customer, x.score, x.daysOverdue, eur(x.exposure), x.approved ? 'freigegeben' : 'gesperrt']),
        align: ['left', 'right', 'right', 'right', 'left'],
      }}>
      <ScatterPlot height={300} xDomain={[xLo, 100]} xLabel="Auskunftei-Score" yLabel="Überfällige Tage" xFormat={String} yFormat={String} sizeRange={[5, 18]}
        references={[{ axis: 'x', value: 50, label: 'Score-Grenze 50' }, { axis: 'y', value: 90, label: '90 Tage' }]}
        legend={[{ label: 'freigegeben', color: ENTITY.container, shape: 'dot' }, { label: 'gesperrt', color: STATUS.crit, shape: 'dot' }]}
        points={d.debtors.map((x) => ({
          id: x.customer, x: x.score, y: x.daysOverdue, size: x.exposure, color: x.approved ? ENTITY.container : STATUS.crit,
          label: x.approved ? undefined : x.customer.split(' ')[0], labelPos: 'right' as const, title: x.customer,
          rows: [
            { label: 'Auskunftei-Score', value: String(x.score) },
            { label: 'überfällige Tage', value: String(x.daysOverdue) },
            { label: 'offene Forderungen', value: eur(x.exposure) },
            { label: 'Kreditlimit', value: x.approved ? eur(x.limit) : 'gesperrt' },
          ],
        }))}
        ariaLabel={`Risikomatrix: ${d.debtors.map((x) => `${x.customer} Score ${x.score}, ${x.daysOverdue} Tage`).join('; ')}`} />
    </ChartCard>
  )
}

export function PortfolioView({ d }: { d: Portfolio }) {
  const over = d.debtors.filter((x) => (x.utilization ?? 0) > 1).length
  return (
    <>
      <KpiRow>
        <Kpi value={int(d.kpis.debtors)} label="Debitoren im Portfolio" hint={`davon ${d.kpis.blocked} gesperrt`} />
        <Kpi value={eurCompact(d.kpis.totalExposure)} label="offene Forderungen" hint={`bei ${eurCompact(d.kpis.totalLimit)} gewährten Limiten`} />
        <Kpi value={pct(d.kpis.utilization)} label="Limitauslastung des Portfolios" hint={`${over} ${over === 1 ? 'Debitor' : 'Debitoren'} über Limit`} />
        <Kpi value={pct(d.kpis.overdueShare)} label="der Forderungen überfällig" hint="mindestens einen Tag nach Fälligkeit" />
      </KpiRow>
      <UtilizationChart d={d} />
      <div className="grid-2">
        <AgingChart d={d} />
        <RiskMatrix d={d} />
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Calculator */

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function LimitCalculator({ initial }: { initial?: { revenue?: number; score?: number; daysOverdue?: number } }) {
  const [revenue, setRevenue] = useState(initial?.revenue !== undefined ? String(initial.revenue) : '5000000')
  const [score, setScore] = useState(initial?.score ?? 92)
  const [days, setDays] = useState(initial?.daysOverdue !== undefined ? String(initial.daysOverdue) : '0')
  const build = () => `${API}/evaluate?${qs({ revenue: revenue.trim(), score, daysOverdue: days.trim() })}`
  const [path, setPath] = useState(build)
  const api = useApi<Evaluation>(path)
  return (
    <CalcPanel title="Kreditlimit in Echtzeit" api={api} onSubmit={() => setPath(build())}
      paramLabels={{ revenue: 'Jahresumsatz', score: 'Auskunftei-Score', daysOverdue: 'Überfällige Tage' }}
      intro="Die API leitet aus Umsatz, Bonität und Zahlungserfahrung ein Limit ab und entscheidet über die Freigabe."
      inputs={<>
        <NumberInput label="Jahresumsatz" value={revenue} onChange={setRevenue} unit="€" min={0} step={100000} format={eur} hint="0 bis 10 Mrd. €" />
        <RangeInput label="Auskunftei-Score" value={score} onChange={setScore} min={0} max={100} hint="Freigabe ab Score 50" />
        <NumberInput label="Überfällige Tage" value={days} onChange={setDays} unit="Tage" min={0} max={365} hint="0 bis 365; ab 90 Tagen keine Freigabe" />
      </>}>
      {(r) => {
        const afterScore = r.base * r.scoreFactor
        return (
          <div className="p1-result">
            <div className="p1-result-head">
              <Badge tone={r.approved ? 'ok' : 'bad'}>{r.approved ? 'freigegeben' : 'abgelehnt'}</Badge>
              <span className="p1-big">{eur(r.limit)}</span>
              <span className="hint">{r.approved ? 'gewährtes Kreditlimit' : `gewährtes Limit (rechnerisch ${eur(r.calculatedLimit)})`}</span>
            </div>
            <Waterfall format={eurCompact}
              ariaLabel={`Herleitung: 10 % vom Umsatz ${eur(r.base)}, nach Bonität ${eur(afterScore)}, nach Zahlungsverhalten ${eur(r.calculatedLimit)}`}
              steps={[
                { label: '10 % vom Jahresumsatz', sub: eur(r.revenue), value: r.base, kind: 'start' },
                { label: 'nach Bonität', sub: `Faktor ${dec(r.scoreFactor, 2)} (Score ${r.score})`, value: afterScore - r.base, kind: 'delta' },
                { label: 'nach Zahlungsverhalten', sub: `Faktor ${dec(r.paymentFactor, 2)} (${r.daysOverdue} Tage)`, value: r.calculatedLimit - afterScore, kind: 'delta' },
                { label: r.approved ? 'Kreditlimit' : 'rechnerisches Limit', value: r.calculatedLimit, kind: 'total' },
              ]} />
            {!r.approved && <ResultRow label="Gewährtes Limit nach Freigaberegel" value={eur(r.limit)} strong />}
            <p className="hint p1-reason">Begründung der API: {r.reason}</p>
            <p className="hint">Faustformel zur Demonstration (Limit = 10 % des Umsatzes × Score/100 × Zahlungsfaktor) – keine Produktionslogik.</p>
          </div>
        )
      }}
    </CalcPanel>
  )
}

/* ------------------------------------------------------------------ Page */

/** Content of the cockpit in the dashboard (without the page frame). */
export function TradeCreditCockpit() {
  const api = useApi<Portfolio>(`${API}/portfolio`)
  return (
    <>
      <ApiState api={api} what="die Debitorenübersicht">{(d) => <PortfolioView d={d} />}</ApiState>
      <Section title="Live-Berechnung über die REST-API" intro="Jede Berechnung ist ein echter Aufruf des Spring-Boot-Backends; ungültige Eingaben beantwortet die API mit einer Meldung.">
        <LimitCalculator />
      </Section>
    </>
  )
}
