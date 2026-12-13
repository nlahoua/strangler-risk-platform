import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, StackedBarList } from '../charts'
import { eur, eurCompact, int, pct, sec, word } from '../format'
import { STATUS, Tone } from '../theme'
import { ApiState, Badge, CalcPanel, Kpi, KpiRow, NumberInput, RangeInput, Section, Select } from '../ui'
import './p1-core.css'

/* JSON of the API /api/loan-origination (backend: LoanOriginationDtos) */
export type Result = 'APPROVE' | 'REVIEW' | 'DECLINE'
export interface Application { requestId: string; product: string; amount: number; rating: string; collateralRatio: number; result: Result; seconds: number; trail: string[] }
export interface Pipeline {
  kpis: { applications: number; stpRate: number; avgSeconds: number; reviewRate: number; volumeApproved: number }
  applications: Application[]
  byRating: { rating: string; approve: number; review: number; decline: number }[]
}
interface Decision { amount: number; rating: string; collateralRatio: number; ratingOk: boolean; collateralOk: boolean; result: Result; seconds: number; trail: string[] }

const API = '/api/loan-origination'
const PROMISE_S = 3
export const RESULT: Record<Result, { label: string; tone: Tone; color: string }> = {
  APPROVE: { label: 'Zusage', tone: 'ok', color: STATUS.good },
  REVIEW: { label: 'manuelle Prüfung', tone: 'warn', color: STATUS.warn },
  DECLINE: { label: 'Ablehnung', tone: 'bad', color: STATUS.crit },
}
const SERIES = (['APPROVE', 'REVIEW', 'DECLINE'] as Result[]).map((k) => ({ key: k, label: RESULT[k].label, color: RESULT[k].color }))
const label = (r: string) => RESULT[r as Result]?.label ?? r

/* ------------------------------------------------------------------ Charts */

function RatingChart({ d }: { d: Pipeline }) {
  const row = (r: string) => d.byRating.find((x) => x.rating === r)
  const c = row('C'), b = row('B')
  const parts: string[] = []
  if (c) { const n = c.approve + c.review + c.decline; parts.push(c.decline === n ? 'Rating C führt immer zur Ablehnung' : `Rating C führt in ${pct(c.decline / n)} der Fälle zur Ablehnung`) }
  if (b && b.review) parts.push(`bei Rating B gehen ${word(b.review)} von ${word(b.approve + b.review + b.decline)} Anträgen in die manuelle Prüfung`)
  return (
    <ChartCard title={parts.length ? `${parts.join(', ')}` : 'Entscheidungen je Ratingklasse'}
      subtitle="Anteil der Ergebnisse je Ratingklasse · Status mit Text in der Legende"
      table={{ head: ['Rating', 'Zusage', 'manuelle Prüfung', 'Ablehnung'], rows: d.byRating.map((r) => [`Rating ${r.rating}`, r.approve, r.review, r.decline]) }}>
      <StackedBarList mode="percent" series={SERIES} labelWidth="6.5rem"
        items={d.byRating.map((r) => ({ label: `Rating ${r.rating}`, sub: `${r.approve + r.review + r.decline} Anträge`, values: { APPROVE: r.approve, REVIEW: r.review, DECLINE: r.decline } }))}
        ariaLabel={`Entscheidungen je Ratingklasse: ${d.byRating.map((r) => `Rating ${r.rating}: ${r.approve} Zusagen, ${r.review} Prüfungen, ${r.decline} Ablehnungen`).join('; ')}`} />
    </ChartCard>
  )
}

function ProductChart({ d }: { d: Pipeline }) {
  const products = [...new Set(d.applications.map((a) => a.product))]
  const rows = products.map((p) => {
    const xs = d.applications.filter((a) => a.product === p)
    return { p, n: xs.length, APPROVE: xs.filter((a) => a.result === 'APPROVE').length, REVIEW: xs.filter((a) => a.result === 'REVIEW').length, DECLINE: xs.filter((a) => a.result === 'DECLINE').length }
  })
  const top = [...rows].sort((a, b) => b.REVIEW / b.n - a.REVIEW / a.n)[0]
  return (
    <ChartCard title={top && top.REVIEW ? `${top.p}-Anträge landen am häufigsten in der manuellen Prüfung (${word(top.REVIEW)} von ${word(top.n)})` : 'Entscheidungen je Produkt'}
      subtitle="Anzahl Entscheidungen je Produkt, gestapelt nach Ergebnis"
      source="Manuelle Prüfung = Rating zulässig, aber Besicherungsquote unter 50 %."
      table={{ head: ['Produkt', 'Zusage', 'manuelle Prüfung', 'Ablehnung'], rows: rows.map((r) => [r.p, r.APPROVE, r.REVIEW, r.DECLINE]) }}>
      <StackedBarList mode="absolute" series={SERIES} legend={false} labelWidth="6.5rem" format={int} totalFormat={(v) => `${int(v)} ${v === 1 ? 'Antrag' : 'Anträge'}`}
        items={rows.map((r) => ({ label: r.p, values: { APPROVE: r.APPROVE, REVIEW: r.REVIEW, DECLINE: r.DECLINE } }))}
        ariaLabel={`Entscheidungen je Produkt: ${rows.map((r) => `${r.p}: ${r.APPROVE} Zusagen, ${r.REVIEW} Prüfungen, ${r.DECLINE} Ablehnungen`).join('; ')}`} />
    </ChartCard>
  )
}

const TOP_BARS = 15

function TimingChart({ d }: { d: Pipeline }) {
  const sorted = [...d.applications].sort((a, b) => b.seconds - a.seconds)
  const over = sorted.filter((a) => a.seconds >= PROMISE_S)
  const slowest = sorted[0]
  // The simulation keeps creating applications: the chart shows the slowest ones, the table all of them
  const shown = sorted.slice(0, TOP_BARS)
  const title = over.length === 0
    ? `Alle ${word(sorted.length)} Entscheidungen bleiben unter 3 Sekunden – die längste dauert ${sec(slowest.seconds)} (${slowest.requestId}, ${label(slowest.result)})`
    : `${word(over.length, true)} von ${word(sorted.length)} Entscheidungen verfehlen das 3-Sekunden-Versprechen`
  return (
    <ChartCard title={title}
      subtitle={`Entscheidungszeit je Antrag in Sekunden${shown.length < sorted.length ? ` · die ${word(shown.length)} langsamsten, alle ${word(sorted.length)} in der Tabelle` : ''} · gestrichelt = Leistungsversprechen „Zusage in unter 3 Sekunden“`}
      source="Simulierte Laufzeit des Workflows; manuelle Prüfungen enthalten die Übergabe an die Sachbearbeitung."
      table={{
        head: ['Antrag', 'Produkt', 'Betrag', 'Rating', 'Besicherung', 'Ergebnis', 'Sekunden'],
        rows: sorted.map((a) => [a.requestId, a.product, eur(a.amount), a.rating, pct(a.collateralRatio), label(a.result), sec(a.seconds)]),
        align: ['left', 'left', 'right', 'left', 'right', 'left', 'right'],
      }}>
      <BarList format={sec} max={PROMISE_S * 1.1} reference={{ value: PROMISE_S, label: 'Versprechen 3 s' }} valueLabel="Entscheidungszeit" labelWidth="minmax(9rem, 40%)"
        items={shown.map((a) => ({
          label: `${a.requestId} · ${a.product}`, sub: `${eurCompact(a.amount)} · Rating ${a.rating} · ${label(a.result)}`, value: a.seconds,
          status: a.seconds >= PROMISE_S ? { tone: 'bad' as const, label: 'über 3 s' } : undefined,
        }))}
        ariaLabel={`Entscheidungszeit je Antrag: ${shown.map((a) => `${a.requestId} ${sec(a.seconds)}`).join(', ')}`} />
    </ChartCard>
  )
}

export function PipelineView({ d }: { d: Pipeline }) {
  return (
    <>
      <KpiRow>
        <Kpi value={int(d.kpis.applications)} label="Anträge in der Strecke" hint="Kredit, Leasing, Factoring" />
        <Kpi value={pct(d.kpis.stpRate)} label="vollautomatisch entschieden (STP)" hint="Zusage oder Ablehnung ohne Sachbearbeitung" />
        <Kpi value={sec(d.kpis.avgSeconds)} label="Ø Entscheidungszeit" hint="Versprechen: unter 3 Sekunden" />
        <Kpi value={eurCompact(d.kpis.volumeApproved)} label="zugesagtes Volumen" hint={`${pct(d.kpis.reviewRate)} der Anträge in manueller Prüfung`} />
      </KpiRow>
      <div className="grid-2">
        <TimingChart d={d} />
        <div className="p1-stack">
          <RatingChart d={d} />
          <ProductChart d={d} />
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ STP workflow */

/** Decision tree of the STP workflow; the path of the current decision is highlighted. */
function StpFlow({ r }: { r: Decision }) {
  const toCollateral = r.ratingOk
  const node = (on: boolean, title: string, detail: string, check?: boolean) => (
    <div className={`p1-node${on ? ' on' : ' off'}`}>
      <h4>{title}</h4>
      <p>{detail}</p>
      {on && check !== undefined && <p className="p1-check"><span className={`p1-tick ${check ? 'ok' : 'no'}`} aria-hidden="true">{check ? '✓' : '✕'}</span>{check ? 'bestanden' : 'nicht bestanden'}</p>}
    </div>
  )
  const outcome = (k: Result) => (
    <div className={`p1-outcome${r.result === k ? ` is-${RESULT[k].tone}` : ''}`}>
      <strong>{RESULT[k].label}</strong>
      {r.result === k && <span>Ergebnis dieser Entscheidung</span>}
    </div>
  )
  const arrow = (on: boolean, text: string, dir: 'down' | 'right') => (
    <div className={`p1-arr ${dir}${on ? ' on' : ''}`} aria-hidden="true"><span>{text}</span></div>
  )
  return (
    <div className="p1-tree" role="img"
      aria-label={`STP-Workflow: Rating ${r.rating} ${r.ratingOk ? 'zulässig' : 'nicht zulässig'}${r.ratingOk ? `, Besicherung ${pct(r.collateralRatio)} ${r.collateralOk ? 'ausreichend' : 'unter 50 %'}` : ''}, Ergebnis ${label(r.result)}`}>
      {node(true, 'Antrag', `${eur(r.amount)} · Rating ${r.rating} · Besicherung ${pct(r.collateralRatio)}`)}
      <span />
      <span />
      {arrow(true, '', 'down')}
      <span />
      <span />
      {node(true, 'Rating prüfen', 'zulässig: A oder B', r.ratingOk)}
      {arrow(!r.ratingOk, 'nein', 'right')}
      {outcome('DECLINE')}
      {arrow(toCollateral, 'ja', 'down')}
      <span />
      <span />
      {node(toCollateral, 'Besicherung prüfen', 'Mindestquote 50 %', toCollateral ? r.collateralOk : undefined)}
      {arrow(toCollateral && !r.collateralOk, 'nein', 'right')}
      {outcome('REVIEW')}
      {arrow(toCollateral && r.collateralOk, 'ja', 'down')}
      <span />
      <span />
      {outcome('APPROVE')}
      <span />
      <span />
    </div>
  )
}

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function StpCalculator({ initial }: { initial?: { amount?: number; rating?: string; collateral?: number } }) {
  const [amount, setAmount] = useState(initial?.amount !== undefined ? String(initial.amount) : '250000')
  const [rating, setRating] = useState(initial?.rating ?? 'B')
  const [collateral, setCollateral] = useState(initial?.collateral ?? 0.3)
  const build = () => `${API}/decide?${qs({ amount: amount.trim(), rating, collateral })}`
  const [path, setPath] = useState(build)
  const api = useApi<Decision>(path)
  return (
    <CalcPanel title="STP-Entscheidung mit revisionssicherem Pfad" api={api} onSubmit={() => setPath(build())}
      paramLabels={{ amount: 'Betrag', rating: 'Rating', collateral: 'Besicherungsquote' }}
      intro="Der Workflow prüft Rating und Besicherung und entscheidet ohne Sachbearbeitung – jeder Schritt wird protokolliert."
      inputs={<>
        <NumberInput label="Betrag" value={amount} onChange={setAmount} unit="€" min={0} step={10000} format={eur} />
        <Select label="Rating" value={rating} onChange={setRating} options={[
          { value: 'A', label: 'A · sehr gute Bonität' }, { value: 'B', label: 'B · gute Bonität' }, { value: 'C', label: 'C · schwache Bonität' },
        ]} />
        <RangeInput label="Besicherungsquote" value={collateral} onChange={setCollateral} min={0} max={1} step={0.05} format={pct} hint="Mindestquote für eine Zusage: 50 %" />
      </>}>
      {(r) => (
        <div className="p1-result">
          <div className="p1-result-head">
            <Badge tone={RESULT[r.result]?.tone ?? 'neutral'}>{label(r.result)}</Badge>
            <span className="p1-big">{sec(r.seconds)}</span>
            <span className="hint">Entscheidungszeit {r.seconds < PROMISE_S ? '(unter 3 Sekunden)' : '(über 3 Sekunden)'}</span>
          </div>
          <div className="p1-split">
            <StpFlow r={r} />
            <div>
              <h4 className="p1-subhead">Revisionssicherer Entscheidungspfad</h4>
              <ol className="p1-trail">{r.trail.map((t, i) => <li key={i}>{t.replace(/\((APPROVE|REVIEW|DECLINE)\)/, '').trim()}</li>)}</ol>
              <p className="hint">Jede Antwort der API enthält Eingaben, Prüfschritte und Ergebnis – die Grundlage für die Nachvollziehbarkeit nach MaRisk.</p>
            </div>
          </div>
        </div>
      )}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function LoanOriginationCockpit() {
  const api = useApi<Pipeline>(`${API}/pipeline`)
  return (
    <>
      <ApiState api={api} what="die Antragsstrecke">{(d) => <PipelineView d={d} />}</ApiState>
      <Section title="Live-Berechnung über die REST-API" intro="Der STP-Workflow als Entscheidungsbaum: Der Pfad der aktuellen Berechnung ist hervorgehoben, daneben steht das Protokoll, das die API mitliefert.">
        <StpCalculator />
      </Section>
    </>
  )
}
