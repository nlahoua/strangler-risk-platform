import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, ColumnChart } from '../charts'
import { dec, eur, eurCompact, int, pct, pct1, word } from '../format'
import { STATUS } from '../theme'
import { ApiState, Badge, CalcPanel, Column, DataTable, Kpi, KpiRow, NumberInput, ResultRow, Section } from '../ui'
import { BigResult, CodeBadge, RATING, joinDe, shortName, withFieldLabels } from './p2-shared'

/* JSON structures from backend/.../statement-analytics/StatementAnalyticsDtos.java */
export interface Balance { equity: number; totalAssets: number; ebit: number; interest: number; currentAssets: number; currentLiab: number }
export interface Company {
  company: string; industry: string; equityRatio: number; liquidity3rdDegree: number | null; interestCoverage: number | null
  rating: string; balance: Balance; processingMinutes: number
}
export interface Portfolio {
  kpis: { analyses: number; avgMinutes: number; shareA: number; shareC: number }
  companies: Company[]
  peer: { equityRatio: number; liquidity3rdDegree: number; interestCoverage: number }
  ratingDistribution: { rating: string; count: number }[]
}
interface Threshold { rating: string; minEquityRatio: number; minLiquidity3rdDegree: number }
interface Analysis {
  balance: Balance; equityRatio: number; liquidity3rdDegree: number | null; interestCoverage: number | null
  rating: string; ratingReason: string; limitingRatios: string[]; thresholds: Threshold[]
}

export const liq = (v: number | null) => (v === null ? 'nicht definiert' : dec(v, 2))
export const cov = (v: number | null) => (v === null ? 'nicht definiert' : `${dec(v, 1)}×`)
const RATING_COLOR: Record<string, string> = { A: STATUS.good, B: STATUS.warn, C: STATUS.crit }

/* ------------------------------------------------------------------ Charts */

function PeerChart({ p }: { p: Portfolio }) {
  const below = p.companies.filter((c) => c.equityRatio < p.peer.equityRatio
    && (c.liquidity3rdDegree ?? Infinity) < p.peer.liquidity3rdDegree
    && (c.interestCoverage ?? Infinity) < p.peer.interestCoverage)
  const n = p.companies.length
  const title = below.length
    ? `${word(below.length, true)} der ${word(n)} Unternehmen liegen bei allen drei Kennzahlen unter dem Peer-Median`
    : 'Kein Unternehmen liegt bei allen drei Kennzahlen unter dem Peer-Median'
  const panels = [
    { key: 'ek', title: 'Eigenkapitalquote', unit: `Eigenkapital / Bilanzsumme · Peer-Median ${pct1(p.peer.equityRatio)}`,
      value: (c: Company) => c.equityRatio, fmt: pct1, peer: p.peer.equityRatio },
    { key: 'l3', title: 'Liquidität 3. Grades', unit: `Umlaufvermögen / kurzfristige Verbindlichkeiten · Peer-Median ${dec(p.peer.liquidity3rdDegree, 2)}`,
      value: (c: Company) => c.liquidity3rdDegree ?? 0, fmt: (v: number) => dec(v, 2), peer: p.peer.liquidity3rdDegree },
    { key: 'zd', title: 'Zinsdeckung', unit: `EBIT / Zinsaufwand · Peer-Median ${dec(p.peer.interestCoverage, 1)}×`,
      value: (c: Company) => c.interestCoverage ?? 0, fmt: (v: number) => `${dec(v, 1)}×`, peer: p.peer.interestCoverage },
  ]
  return (
    <ChartCard
      title={title}
      subtitle={below.length ? `Unter dem Median in allen drei Kennzahlen: ${joinDe(below.map((c) => shortName(c.company)))} · Marke = Median der ${word(n)} Portfolio-Unternehmen` : `Marke = Median der ${word(n)} Portfolio-Unternehmen`}
      source="Quelle: Mock-REST-API /api/statement-analytics/portfolio (synthetische Jahresabschlüsse); negative Zinsdeckung = negatives EBIT"
      table={{
        head: ['Unternehmen', 'Eigenkapitalquote', 'Liquidität 3. Grades', 'Zinsdeckung', 'Rating'],
        rows: [...p.companies.map((c) => [c.company, pct1(c.equityRatio), liq(c.liquidity3rdDegree), cov(c.interestCoverage), c.rating]),
          ['Peer-Median', pct1(p.peer.equityRatio), dec(p.peer.liquidity3rdDegree, 2), `${dec(p.peer.interestCoverage, 1)}×`, '']],
      }}>
      <div className="p2-multiples">
        {panels.map((pa) => (
          <div className="p2-multiple" key={pa.key}>
            <h4>{pa.title}</h4>
            <p className="unit">{pa.unit}</p>
            <BarList
              ariaLabel={`${pa.title} je Unternehmen, Peer-Median ${pa.fmt(pa.peer)}: ${p.companies.map((c) => `${c.company} ${pa.fmt(pa.value(c))}`).join(', ')}`}
              items={p.companies.map((c) => ({ label: shortName(c.company), value: pa.value(c), marker: pa.peer, markerDisplay: pa.fmt(pa.peer) }))}
              format={pa.fmt} valueLabel={pa.title} markerLabel="Peer-Median" labelWidth="minmax(6.5rem, 42%)" />
          </div>
        ))}
      </div>
    </ChartCard>
  )
}

function RatingChart({ p }: { p: Portfolio }) {
  const n = p.companies.length
  const sorted = [...p.ratingDistribution].sort((a, b) => b.count - a.count)
  const top = sorted[0]
  const rest = p.ratingDistribution.filter((r) => r.rating !== top.rating)
  const head = top.count * 2 === n ? 'Die Hälfte der Unternehmen' : `${word(top.count, true)} von ${word(n)} Unternehmen`
  const tail = rest.length === 2 && rest[0].count === rest[1].count
    ? `je ${word(rest[0].count)} in ${rest[0].rating} und ${rest[1].rating}`
    : rest.map((r) => `${word(r.count)} in ${r.rating}`).join(', ')
  return (
    <ChartCard
      title={`${head} ${top.count * 2 === n || top.count === 1 ? 'liegt' : 'liegen'} in Rating ${top.rating}, ${tail}`}
      subtitle="Anzahl Unternehmen je Ratingklasse · A: EK-Quote ≥ 30 % und Liquidität 3. Grades ≥ 1,5 · B: ≥ 15 % und ≥ 1,0 · sonst C"
      source="Ratingklassen des Demonstrators (vereinfachte Schwellen, keine Produktionslogik)"
      table={{ head: ['Rating', 'Unternehmen', 'Anteil'], rows: p.ratingDistribution.map((r) => [`Rating ${r.rating}`, int(r.count), pct(r.count / n)]) }}>
      <ColumnChart
        ariaLabel={`Rating-Verteilung: ${p.ratingDistribution.map((r) => `Rating ${r.rating} ${r.count} Unternehmen`).join(', ')}`}
        categories={p.ratingDistribution.map((r) => `Rating ${r.rating}`)}
        series={[{ key: 'n', label: 'Unternehmen', values: p.ratingDistribution.map((r) => r.count), colors: p.ratingDistribution.map((r) => RATING_COLOR[r.rating]) }]}
        format={int} unit="Unternehmen" height={230} yMax={Math.max(...p.ratingDistribution.map((r) => r.count)) + 1} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Calculator */

type Form = Record<keyof Balance, string>
const FIELDS: { key: keyof Balance; label: string }[] = [
  { key: 'equity', label: 'Eigenkapital' }, { key: 'totalAssets', label: 'Bilanzsumme' },
  { key: 'ebit', label: 'EBIT (Betriebsergebnis)' }, { key: 'interest', label: 'Zinsaufwand' },
  { key: 'currentAssets', label: 'Umlaufvermögen' }, { key: 'currentLiab', label: 'Kurzfristige Verbindlichkeiten' },
]
const FIELD_LABELS = Object.fromEntries(FIELDS.map((f) => [f.key, f.label]))
const toForm = (b: Balance): Form => Object.fromEntries(FIELDS.map((f) => [f.key, String(b[f.key])])) as Form
/** Default: annual financial statement of Musterbau GmbH from the portfolio (satisfies the balance sheet logic of the API). */
const DEFAULT_BALANCE: Balance = { equity: 2_100_000, totalAssets: 9_800_000, ebit: 780_000, interest: 210_000, currentAssets: 6_400_000, currentLiab: 4_900_000 }
const analyzePath = (f: Form) => `/api/statement-analytics/analyze?${qs(f)}`

function AnalyzeResult({ a }: { a: Analysis }) {
  const misses = new Set(a.limitingRatios)
  return (
    <div>
      <BigResult value={a.rating} label="Rating nach den Schwellen des Demonstrators" badge={<CodeBadge map={RATING} code={a.rating} />} />
      <ResultRow label="Eigenkapitalquote" value={pct1(a.equityRatio)} />
      <ResultRow label="Liquidität 3. Grades" value={liq(a.liquidity3rdDegree)} />
      <ResultRow label="Zinsdeckung (nicht ratingrelevant)" value={cov(a.interestCoverage)} />
      <p className="p2-explain"><strong>Begründung:</strong> {a.ratingReason}.</p>
      <table className="p2-thresholds">
        <caption className="hint" style={{ textAlign: 'left', captionSide: 'top' }}>Welche Schwelle entschieden hat</caption>
        <thead><tr><th scope="col">Klasse</th><th scope="col">EK-Quote mindestens</th><th scope="col">Liquidität 3. Grades mindestens</th></tr></thead>
        <tbody>
          {a.thresholds.map((t) => {
            const nextBetter = (a.rating === 'B' && t.rating === 'A') || (a.rating === 'C' && t.rating === 'B')
            return (
              <tr key={t.rating} className={t.rating === a.rating ? 'is-hit' : undefined}>
                <th scope="row">{t.rating}{t.rating === a.rating ? ' (erreicht)' : ''}</th>
                <td className={nextBetter && misses.has('equityRatio') ? 'miss' : undefined}>{pct(t.minEquityRatio)}{nextBetter && misses.has('equityRatio') ? ' – verfehlt' : ''}</td>
                <td className={nextBetter && misses.has('liquidity3rdDegree') ? 'miss' : undefined}>{dec(t.minLiquidity3rdDegree, 1)}{nextBetter && misses.has('liquidity3rdDegree') ? ' – verfehlt' : ''}</td>
              </tr>
            )
          })}
          <tr className={a.rating === 'C' ? 'is-hit' : undefined}><th scope="row">C{a.rating === 'C' ? ' (erreicht)' : ''}</th><td colSpan={2}>alle übrigen</td></tr>
        </tbody>
      </table>
    </div>
  )
}

/* ------------------------------------------------------------------ Page */

/** Metrics and ratio comparison - overview in cockpit and app. */
export function StatementAnalyticsOverview({ p }: { p: Portfolio }) {
  return (
    <>
      <KpiRow label="Kennzahlen der Bilanzanalyse">
        <Kpi value={int(p.kpis.analyses)} label="analysierte Jahresabschlüsse" hint="HGB, Geschäftsjahre 2025/2026 (synthetisch)" />
        <Kpi value={`${dec(p.kpis.avgMinutes, 1)} Min.`} label="Ø Durchlaufzeit PDF → Kennzahlen" hint="KI-gestützte Auswertung statt Stunden manueller Erfassung" />
        <Kpi value={pct(p.kpis.shareA)} label="Anteil Rating A" badge={<Badge tone="ok">Rating A</Badge>} />
        <Kpi value={pct(p.kpis.shareC)} label="Anteil Rating C" badge={<Badge tone="bad">Rating C</Badge>} />
      </KpiRow>
      <Section title="Kennzahlen im Vergleich">
        <PeerChart p={p} />
        <div className="grid-2">
          <RatingChart p={p} />
          <div className="card">
            <h3 className="chart-title">So liest Statement Analytics einen Jahresabschluss</h3>
            <ol className="flow p2-flow-v">
              <li><strong>PDF-Import</strong><span>Texterkennung (OCR) der Bilanz und GuV</span></li>
              <li><strong>Positionen erkennen</strong><span>KI ordnet Eigenkapital, Umlaufvermögen, EBIT usw. zu</span></li>
              <li><strong>Kennzahlen</strong><span>EK-Quote, Liquidität 3. Grades, Zinsdeckung</span></li>
              <li><strong>Rating und Peer-Vergleich</strong><span>Klasse A–C und Median der Vergleichsgruppe</span></li>
            </ol>
            <p className="hint">Im Demonstrator liegen die Bilanzwerte bereits strukturiert vor; Schritt 1 und 2 sind beschrieben, nicht simuliert.</p>
          </div>
        </div>
      </Section>
    </>
  )
}

/** Columns of the annual financial statements - in the cockpit and in the app's work list (without action column). */
export const companyColumns: Column<Company>[] = [
  { key: 'u', header: 'Unternehmen', width: '12rem', render: (c) => <><strong>{c.company}</strong><br /><small className="muted">{c.industry}</small></> },
  { key: 'bs', header: 'Bilanzsumme', num: true, render: (c) => eurCompact(c.balance.totalAssets) },
  { key: 'ek', header: 'EK-Quote', num: true, render: (c) => pct1(c.equityRatio) },
  { key: 'l3', header: 'Liquidität 3. Grades', num: true, render: (c) => liq(c.liquidity3rdDegree) },
  { key: 'zd', header: 'Zinsdeckung', num: true, render: (c) => cov(c.interestCoverage) },
  { key: 'r', header: 'Rating', render: (c) => <CodeBadge map={RATING} code={c.rating} /> },
  { key: 'm', header: 'Auswertung', num: true, render: (c) => `${int(c.processingMinutes)} Min.` },
]

/** Live calculator; initial pre-fills the balance sheet values (take-over from the list) and computes immediately. */
export function StatementAnalyticsCalc({ initial }: { initial?: Partial<Balance> }) {
  const start = toForm({ ...DEFAULT_BALANCE, ...Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v !== undefined)) })
  const [form, setForm] = useState<Form>(start)
  const [path, setPath] = useState(() => analyzePath(start))
  const calc = withFieldLabels(useApi<Analysis>(path), FIELD_LABELS)
  return (
    <CalcPanel<Analysis>
      title="Bilanz analysieren"
      intro="Sechs Bilanzwerte genügen für die drei Kennzahlen und das Rating. Die API prüft auch die Bilanzlogik, z. B. dass das Eigenkapital die Bilanzsumme nicht übersteigt."
      api={calc}
      onSubmit={() => setPath(analyzePath(form))}
      inputs={FIELDS.map((f) => (
        <NumberInput key={f.key} label={f.label} value={form[f.key]} unit="€" step={10000} format={eur}
          onChange={(v) => setForm((x) => ({ ...x, [f.key]: v }))} />
      ))}>
      {(a) => <AnalyzeResult a={a} />}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function StatementAnalyticsCockpit() {
  const api = useApi<Portfolio>('/api/statement-analytics/portfolio')
  // Taking over a row: a new key resets the calculator with the balance sheet values and computes immediately
  const [pick, setPick] = useState<{ n: number; balance?: Balance }>({ n: 0 })
  const take = (c: Company) => {
    setPick((x) => ({ n: x.n + 1, balance: c.balance }))
    document.getElementById('bilanz-rechner')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const columns: Column<Company>[] = [
    ...companyColumns,
    { key: 'go', header: '', label: 'Rechner', render: (c) => <button type="button" className="btn small p2-row-btn" onClick={() => take(c)}>In den Rechner</button> },
  ]
  return (
    <>
      <ApiState api={api} what="die analysierten Jahresabschlüsse">
        {(p) => (
          <>
            <StatementAnalyticsOverview p={p} />
            <Section title="Analysierte Jahresabschlüsse" intro="Jede Zeile lässt sich in den Rechner übernehmen und dort verändern.">
              <div className="card">
                <DataTable columns={columns} rows={p.companies} rowKey={(c) => c.company} />
              </div>
            </Section>
          </>
        )}
      </ApiState>
      <Section title="Live-Berechnung über die REST-API" id="bilanz-rechner">
        <StatementAnalyticsCalc key={pick.n} initial={pick.balance} />
      </Section>
    </>
  )
}
