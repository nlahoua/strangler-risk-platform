import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, ColumnChart, Meter } from '../charts'
import { dec, eur, eurCompact, int, num, pct, word } from '../format'
import { ApiState, Badge, CalcPanel, Kpi, KpiRow, NumberInput, ResultRow, Section, Select } from '../ui'
import './p1-core.css'

/* JSON of the API /api/surety-bonds (backend: SuretyBondsDtos). feeRate is a percentage p.a. (1.5 = 1.5%). */
export interface Facility { principal: string; facility: number; used: number; free: number; utilization: number; feeRate: number }
/** An active or requested surety bond (the app's work list). */
export interface SuretyItem {
  id: string; principal: string; type: string; amount: number; termMonths: number; stage: string; status: string
  document: string | null; start: string; maturityQuarter: string; leadTimeMinutes: number | null
}
export interface Portfolio {
  kpis: { active: number; volume: number; facilityUtilization: number; avgMinutesDigital: number }
  sureties: SuretyItem[]
  stages: { stage: string; count: number; amount: number }[]
  facilities: Facility[]
  maturities: { quarter: string; amount: number }[]
}
interface Issue {
  id: string; principal: string; amount: number; termMonths: number; status: string; document: string | null
  withinFacility: boolean; fee: number; feeRate: number; facility: number; usedBefore: number; freeBefore: number
  steps: { step: string; detail: string; ok: boolean }[]
}

const API = '/api/surety-bonds'
const rate = (v: number) => `${dec(v, 1)} % p. a.`
export const STAGE_TEXT: Record<string, string> = {
  Antrag: 'erfasst, Unterlagen digital eingereicht',
  Prüfung: 'Bonität und freier Avalrahmen',
  Policierung: 'Vertrag und Avalprovision; belegt den Rahmen',
  Urkunde: 'digital signiert – die Bürgschaft läuft',
}

/* ------------------------------------------------------------------ Lifecycle */

function Lifecycle({ d }: { d: Portfolio }) {
  const open = d.stages.filter((s) => s.stage !== 'Urkunde')
  const nOpen = open.reduce((s, x) => s + x.count, 0), aOpen = open.reduce((s, x) => s + x.amount, 0)
  const done = d.stages.find((s) => s.stage === 'Urkunde')
  return (
    <section className="card p1-cq" aria-labelledby="p1-lifecycle">
      <h3 className="chart-title" id="p1-lifecycle">
        {word(nOpen, true)} Bürgschaften über {eurCompact(aOpen)} sind noch im Prozess – {done ? `${done.count} laufen bereits als digitale Urkunde` : 'noch keine Urkunde ausgestellt'}
      </h3>
      <p className="chart-sub">Lebenszyklus einer Bürgschaft: Anzahl und Volumen je Stufe · digital in Minuten statt per Post (Ø {num(d.kpis.avgMinutesDigital, 1)} Minuten Antrag → Urkunde)</p>
      <div className="p1-flow p1-flow-4" role="img"
        aria-label={`Lebenszyklus: ${d.stages.map((s) => `${s.stage} ${s.count} Bürgschaften, ${eurCompact(s.amount)}`).join(' → ')}`}>
        {d.stages.map((s, i) => (
          <div className="p1-flow-cell" key={s.stage}>
            <div className={`p1-node${s.stage === 'Urkunde' ? ' on' : ''}`}>
              <h4>{i + 1} · {s.stage}</h4>
              <div className="p1-node-value">{s.count}</div>
              <p><strong>{eurCompact(s.amount)}</strong></p>
              <p>{STAGE_TEXT[s.stage] ?? ''}</p>
            </div>
            {i < d.stages.length - 1 && <span className="p1-arrow" aria-hidden="true">→</span>}
          </div>
        ))}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ Charts */

function FacilityChart({ d }: { d: Portfolio }) {
  const sorted = [...d.facilities].sort((a, b) => b.utilization - a.utilization)
  const tight = sorted[0]
  return (
    <ChartCard
      title={`Am knappsten ist der Avalrahmen von ${tight.principal}: ${pct(tight.utilization)} belegt, nur noch ${eurCompact(tight.free)} frei`}
      subtitle="Belegter Avalrahmen je Auftraggeber in € (Stufen Policierung und Urkunde) · Marke = Avalrahmen · Statusfarbe ab 75 %"
      source="Avalrahmen und Provisionssätze sind synthetisch."
      table={{
        head: ['Auftraggeber', 'Avalrahmen', 'belegt', 'frei', 'Auslastung', 'Avalprovision'],
        rows: sorted.map((f) => [f.principal, eur(f.facility), eur(f.used), eur(f.free), pct(f.utilization), rate(f.feeRate)]),
        align: ['left', 'right', 'right', 'right', 'right', 'right'],
      }}>
      <BarList format={eurCompact} valueLabel="belegt" markerLabel="Avalrahmen" labelWidth="minmax(9rem, 38%)"
        items={sorted.map((f) => ({
          label: f.principal, sub: `${pct(f.utilization)} belegt · frei ${eurCompact(f.free)}`,
          value: f.used, marker: f.facility, markerDisplay: eur(f.facility),
          status: f.utilization >= 1 ? { tone: 'bad' as const, label: 'ausgeschöpft' } : f.utilization >= 0.75 ? { tone: 'warn' as const, label: 'knapp' } : undefined,
        }))}
        ariaLabel={`Avalrahmen-Auslastung: ${sorted.map((f) => `${f.principal} ${pct(f.utilization)}`).join(', ')}`} />
    </ChartCard>
  )
}

function MaturityChart({ d }: { d: Portfolio }) {
  const total = d.maturities.reduce((s, m) => s + m.amount, 0)
  const peak = [...d.maturities].sort((a, b) => b.amount - a.amount)[0]
  return (
    <ChartCard
      title={`Fälligkeitsspitze im ${peak.quarter}: ${eurCompact(peak.amount)} laufen aus – ${pct(total ? peak.amount / total : 0)} des Volumens`}
      subtitle="Volumen der laufenden Bürgschaften nach Quartal der Fälligkeit in €"
      source="Fällig werdende Bürgschaften geben Avalrahmen frei – wichtig für die Planung neuer Ausstellungen."
      table={{ head: ['Quartal', 'fällig'], rows: d.maturities.map((m) => [m.quarter, eur(m.amount)]) }}>
      <ColumnChart height={280} format={eurCompact} categories={d.maturities.map((m) => m.quarter)}
        series={[{ key: 'amount', label: 'fälliges Volumen', values: d.maturities.map((m) => m.amount) }]}
        ariaLabel={`Fälligkeitsprofil: ${d.maturities.map((m) => `${m.quarter} ${eurCompact(m.amount)}`).join(', ')}`} />
    </ChartCard>
  )
}

export function PortfolioView({ d }: { d: Portfolio }) {
  return (
    <>
      <KpiRow>
        <Kpi value={int(d.kpis.active)} label="laufende Bürgschaften" hint="Stufe Urkunde" />
        <Kpi value={eurCompact(d.kpis.volume)} label="Bürgschaftsvolumen" hint="der laufenden Bürgschaften" />
        <Kpi value={pct(d.kpis.facilityUtilization)} label="Auslastung der Avalrahmen" hint={`über ${d.facilities.length} Auftraggeber`} />
        <Kpi value={`${num(d.kpis.avgMinutesDigital, 1)} Min.`} label="Ø digitale Durchlaufzeit" hint="vom Antrag bis zur signierten Urkunde" />
      </KpiRow>
      <Lifecycle d={d} />
      <div className="grid-2">
        <FacilityChart d={d} />
        <MaturityChart d={d} />
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Calculator */

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function IssueCalculator({ facilities, initial }: {
  facilities: Facility[] | undefined; initial?: { principal?: string; amount?: number; termMonths?: number }
}) {
  const [principal, setPrincipal] = useState(initial?.principal ?? 'Musterbau GmbH')
  const [amount, setAmount] = useState(initial?.amount !== undefined ? String(initial.amount) : '250000')
  const [term, setTerm] = useState(initial?.termMonths !== undefined ? String(initial.termMonths) : '24')
  const build = () => `${API}/issue?${qs({ principal, amount: amount.trim(), termMonths: term.trim() })}`
  const [path, setPath] = useState(build)
  const api = useApi<Issue>(path)
  const known = facilities?.map((f) => ({ value: f.principal, label: `${f.principal} · frei ${eurCompact(f.free)}` }))
    ?? [{ value: 'Musterbau GmbH', label: 'Musterbau GmbH' }]
  // A taken-over principal stays selectable, even before the list has loaded
  const options = known.some((o) => o.value === principal) ? known : [...known, { value: principal, label: principal }]
  return (
    <CalcPanel title="Bürgschaft ausstellen" api={api} onSubmit={() => setPath(build())}
      paramLabels={{ principal: 'Auftraggeber', amount: 'Bürgschaftsbetrag', termMonths: 'Laufzeit' }}
      intro="Die API durchläuft den Lebenszyklus und stellt die digitale Urkunde aus – oder lehnt ab, wenn der Avalrahmen nicht reicht. Der Bestand bleibt unverändert (Simulation)."
      inputs={<>
        <Select label="Auftraggeber" value={principal} onChange={setPrincipal} options={options} />
        <NumberInput label="Bürgschaftsbetrag" value={amount} onChange={setAmount} unit="€" min={1} step={10000} format={eur} />
        <NumberInput label="Laufzeit" value={term} onChange={setTerm} unit="Monate" min={1} step={1} />
      </>}>
      {(r) => {
        const after = r.withinFacility ? r.usedBefore + r.amount : r.usedBefore
        return (
          <div className="p1-result">
            <div className="p1-result-head">
              <Badge tone={r.withinFacility ? 'ok' : 'bad'}>{r.status}</Badge>
              <span className="p1-big">{r.withinFacility ? eur(r.fee) : eur(r.amount)}</span>
              <span className="hint">{r.withinFacility ? `Avalprovision für ${r.termMonths} Monate (${rate(r.feeRate)})` : `übersteigt den freien Avalrahmen von ${eur(r.freeBefore)}`}</span>
            </div>
            <ol className="p1-steps">
              {r.steps.map((s) => (
                <li key={s.step}>
                  <span className={`p1-tick ${s.ok ? 'ok' : 'no'}`} aria-hidden="true">{s.ok ? '✓' : '✕'}</span>
                  <span><strong>{s.step}</strong> – {s.ok ? 'erledigt' : 'nicht erfolgt'}<span className="detail">{s.detail}</span></span>
                </li>
              ))}
            </ol>
            <ResultRow label="Avalrahmen" value={eur(r.facility)} />
            <ResultRow label="belegt vor der Ausstellung" value={eur(r.usedBefore)} />
            <ResultRow label="Bürgschaftsbetrag" value={eur(r.amount)} strong />
            <p className="hint" style={{ margin: '.75rem 0 .3rem' }}>Auslastung des Avalrahmens {r.withinFacility ? 'nach der Ausstellung' : '(Bürgschaft nicht gebucht)'}</p>
            <Meter value={r.facility ? after / r.facility : 0} label={`Avalrahmen ${r.principal}`}
              tone={after / r.facility >= 1 ? 'bad' : after / r.facility >= 0.75 ? 'warn' : undefined} thresholds={[{ value: 0.75, label: '75 %' }]} />
            {r.document && <p className="p1-reason"><strong>Digitale Urkunde:</strong> {r.document}</p>}
            {!r.withinFacility && <p className="p1-note">Belegt {eur(r.usedBefore)} + Betrag {eur(r.amount)} = {eur(r.usedBefore + r.amount)} – das übersteigt den Avalrahmen von {eur(r.facility)}.</p>}
          </div>
        )
      }}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function SuretyBondsCockpit() {
  const api = useApi<Portfolio>(`${API}/portfolio`)
  return (
    <>
      <ApiState api={api} what="den Bürgschaftsbestand">{(d) => <PortfolioView d={d} />}</ApiState>
      <Section title="Live-Berechnung über die REST-API" intro="Jede Ausstellung ist ein echter Aufruf des Spring-Boot-Backends; ungültige Eingaben und unbekannte Auftraggeber beantwortet die API mit einer Meldung.">
        <IssueCalculator facilities={api.data?.facilities} />
      </Section>
    </>
  )
}
