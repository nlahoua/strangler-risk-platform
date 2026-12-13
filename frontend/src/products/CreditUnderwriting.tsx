import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, StackedBarList } from '../charts'
import { dec, eur, eurCompact, int, pct, word } from '../format'
import { ENTITY, SERIES } from '../theme'
import { ApiState, Badge, CalcPanel, Kpi, KpiRow, NumberInput, RangeInput, ResultRow, Section } from '../ui'
import './p1-core.css'

/* JSON of the API /api/credit-underwriting (backend: CreditUnderwritingDtos). premiumRate/avgPremium are percentages (0.8 = 0.8%). */
export interface Application {
  applicationId: string; buyer: string; requestedLimit: number; grantedLimit: number; buyerScore: number
  premiumRate: number; autoProcessed: boolean; cappedByScore: boolean; reason: string
}
export interface Underwriting {
  kpis: { applications: number; autoRate: number; grantedVolume: number; avgPremium: number }
  applications: Application[]
  byScoreBand: { band: string; auto: number; manual: number }[]
}
interface UnderwriteResult {
  requestedLimit: number; buyerScore: number; scoreCap: number; grantedLimit: number; premiumRate: number
  autoProcessed: boolean; cappedByScore: boolean; reason: string
}

const API = '/api/credit-underwriting'
const AUTHORITY = 250_000
const MIN_SCORE = 60
/** Formats a percentage (already in percent) in German: 1.5 → "1,5 %". */
export const rate = (v: number) => `${dec(v, 1)} %`
const MODE = [
  { key: 'auto', label: 'automatisch (dunkel)', color: SERIES[0] },
  { key: 'manual', label: 'manuell (Underwriter)', color: ENTITY.total },
]

function ScoreBandChart({ d }: { d: Underwriting }) {
  const low = d.byScoreBand.filter((b) => b.band.startsWith('<') || b.band.startsWith('40'))
  const high = d.byScoreBand.filter((b) => !low.includes(b))
  const autoLow = low.reduce((s, b) => s + b.auto, 0)
  const autoHigh = high.reduce((s, b) => s + b.auto, 0), nHigh = high.reduce((s, b) => s + b.auto + b.manual, 0)
  const title = autoLow === 0
    ? `Unter Score 60 wird kein Antrag dunkel verarbeitet – ab Score 60 laufen ${word(autoHigh)} von ${word(nHigh)} automatisch`
    : `Dunkelverarbeitung je Score-Band: ${pct(d.kpis.autoRate)} aller Anträge automatisch`
  return (
    <ChartCard title={title}
      subtitle="Limitanträge je Käufer-Score-Band, nach Bearbeitungsweg"
      source="Manuell trotz Score ≥ 60: Anträge über der Zeichnungsgrenze von 250.000 €."
      table={{ head: ['Score-Band', 'automatisch', 'manuell'], rows: d.byScoreBand.map((b) => [`Score ${b.band}`, b.auto, b.manual]) }}>
      <StackedBarList mode="absolute" series={MODE} format={int} totalFormat={(v) => `${int(v)} ${v === 1 ? 'Antrag' : 'Anträge'}`} labelWidth="6.5rem"
        items={d.byScoreBand.map((b) => ({ label: `Score ${b.band}`, values: { auto: b.auto, manual: b.manual } }))}
        ariaLabel={`Dunkelverarbeitung je Score-Band: ${d.byScoreBand.map((b) => `Score ${b.band}: ${b.auto} automatisch, ${b.manual} manuell`).join('; ')}`} />
    </ChartCard>
  )
}

const TOP_BARS = 15

function LimitChart({ d }: { d: Underwriting }) {
  const sorted = [...d.applications].sort((a, b) => b.requestedLimit - a.requestedLimit)
  const capped = sorted.filter((a) => a.cappedByScore)
  const cut = capped.reduce((s, a) => s + a.requestedLimit - a.grantedLimit, 0)
  // The simulation keeps creating applications: the chart shows the largest ones, the table all of them
  const shown = sorted.slice(0, TOP_BARS)
  const title = capped.length === 0 ? 'Alle Anträge werden in beantragter Höhe gezeichnet'
    : `${word(capped.length, true)} von ${word(sorted.length)} Anträgen werden auf die Score-Kappung gekürzt – zusammen ${eurCompact(cut)} weniger als beantragt`
  return (
    <ChartCard title={title}
      subtitle={`Gewährtes Limit je Käufer in €${shown.length < sorted.length ? ` · die ${word(shown.length)} größten Anträge, alle ${word(sorted.length)} in der Tabelle` : ''} · Marke = beantragtes Limit · Kappung = Käufer-Score × 5.000 €`}
      source="Bei manueller Bearbeitung ist das gewährte Limit der Vorschlag für den Underwriter. Synthetische Käufer."
      table={{
        head: ['Antrag', 'Käufer', 'Score', 'beantragt', 'gewährt', 'Prämiensatz', 'Bearbeitung'],
        rows: sorted.map((a) => [a.applicationId, a.buyer, a.buyerScore, eur(a.requestedLimit), eur(a.grantedLimit), rate(a.premiumRate), a.autoProcessed ? 'automatisch' : 'manuell']),
        align: ['left', 'left', 'right', 'right', 'right', 'right', 'left'],
      }}>
      <BarList format={eurCompact} valueLabel="gewährtes Limit" markerLabel="beantragtes Limit" labelWidth="minmax(9rem, 30%)"
        items={shown.map((a) => ({
          label: a.buyer, sub: `${a.applicationId} · Score ${a.buyerScore} · ${a.autoProcessed ? 'dunkel' : 'manuell'} · ${rate(a.premiumRate)}`,
          value: a.grantedLimit, marker: a.requestedLimit, markerDisplay: eur(a.requestedLimit),
          status: a.cappedByScore ? { tone: 'warn' as const, label: 'gekappt' } : undefined,
        }))}
        ariaLabel={`Beantragtes und gewährtes Limit: ${shown.map((a) => `${a.buyer} ${eurCompact(a.grantedLimit)} von ${eurCompact(a.requestedLimit)}`).join(', ')}`} />
    </ChartCard>
  )
}

function RulesCard() {
  return (
    <div className="card">
      <h3 className="chart-title">Underwriting-Regeln im Demonstrator</h3>
      <p className="chart-sub">So entscheidet die API, ob ein Antrag dunkel verarbeitet wird und welches Limit sie zeichnet.</p>
      <ol className="p1-rules">
        <li><strong>Score-Kappung</strong><span>Höchstlimit = Käufer-Score × 5.000 € (Score 72 → 360.000 €)</span></li>
        <li><strong>Zeichnungsgrenze</strong><span>Dunkelverarbeitung nur bis 250.000 € je Antrag</span></li>
        <li><strong>Mindest-Score</strong><span>Dunkelverarbeitung erst ab Score 60, darunter entscheidet der Underwriter</span></li>
        <li><strong>Prämiensatz</strong><span>0,8 % des Limits ab Score 80, sonst 1,5 %</span></li>
      </ol>
      <p className="hint">Vereinfachte Regeln zur Demonstration der Dunkelverarbeitung – keine Tarif- oder Zeichnungslogik eines Versicherers.</p>
    </div>
  )
}

export function UnderwritingView({ d }: { d: Underwriting }) {
  const manual = d.applications.filter((a) => !a.autoProcessed).length
  return (
    <>
      <KpiRow>
        <Kpi value={int(d.kpis.applications)} label="Limitanträge" hint={`${manual} davon beim Underwriter`} />
        <Kpi value={pct(d.kpis.autoRate)} label="Dunkelverarbeitungsquote" hint="ohne manuellen Eingriff entschieden" />
        <Kpi value={eurCompact(d.kpis.grantedVolume)} label="gezeichnetes Limitvolumen" hint="Summe der gewährten Limite" />
        <Kpi value={rate(d.kpis.avgPremium)} label="Ø Prämiensatz" hint="in Prozent des Limits" />
      </KpiRow>
      <LimitChart d={d} />
      <div className="grid-2">
        <ScoreBandChart d={d} />
        <RulesCard />
      </div>
    </>
  )
}

function Check({ ok, title, detail, no }: { ok: boolean; title: string; detail: string; no?: string }) {
  return (
    <li>
      <span className={`p1-tick ${ok ? 'ok' : 'no'}`} aria-hidden="true">{ok ? '✓' : '✕'}</span>
      <span><strong>{title}</strong> – {ok ? 'erfüllt' : no ?? 'nicht erfüllt'}<span className="detail">{detail}</span></span>
    </li>
  )
}

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function UnderwriteCalculator({ initial }: { initial?: { requestedLimit?: number; buyerScore?: number } }) {
  const [requested, setRequested] = useState(initial?.requestedLimit !== undefined ? String(initial.requestedLimit) : '400000')
  const [score, setScore] = useState(initial?.buyerScore ?? 72)
  const build = () => `${API}/underwrite?${qs({ requestedLimit: requested.trim(), buyerScore: score })}`
  const [path, setPath] = useState(build)
  const api = useApi<UnderwriteResult>(path)
  return (
    <CalcPanel title="Limitantrag zeichnen" api={api} onSubmit={() => setPath(build())}
      paramLabels={{ requestedLimit: 'Beantragtes Limit', buyerScore: 'Käufer-Score' }}
      intro="Die API kappt das Limit am Käufer-Score, setzt den Prämiensatz und entscheidet, ob der Antrag dunkel verarbeitet wird."
      inputs={<>
        <NumberInput label="Beantragtes Limit" value={requested} onChange={setRequested} unit="€" min={0} step={10000} format={eur} />
        <RangeInput label="Käufer-Score" value={score} onChange={setScore} min={0} max={100} hint="Score-Kappung: Score × 5.000 €" />
      </>}>
      {(r) => (
        <div className="p1-result">
          <div className="p1-result-head">
            <Badge tone={r.autoProcessed ? 'info' : 'neutral'}>{r.autoProcessed ? 'Dunkelverarbeitung' : 'manuelle Bearbeitung'}</Badge>
            <span className="p1-big">{eur(r.grantedLimit)}</span>
            <span className="hint">{r.autoProcessed ? 'gewährtes Limit' : 'Limitvorschlag für den Underwriter'}</span>
          </div>
          <ResultRow label="beantragtes Limit" value={eur(r.requestedLimit)} />
          <ResultRow label={`Score-Kappung (Score ${r.buyerScore} × 5.000 €)`} value={eur(r.scoreCap)} />
          <ResultRow label="Prämiensatz" value={`${rate(r.premiumRate)} · ${eur(r.grantedLimit * r.premiumRate / 100)}`} />
          <ResultRow label="gewährtes Limit" value={eur(r.grantedLimit)} strong />
          <ul className="p1-steps">
            <Check ok={r.buyerScore >= MIN_SCORE} title="Mindest-Score 60" detail={`Käufer-Score ${r.buyerScore}`} />
            <Check ok={r.requestedLimit <= AUTHORITY} title="Zeichnungsgrenze 250.000 €" detail={`beantragt ${eur(r.requestedLimit)}`} />
            <Check ok={!r.cappedByScore} title="Antrag innerhalb der Score-Kappung" no="gekappt" detail={r.cappedByScore ? `um ${eur(r.requestedLimit - r.grantedLimit)} auf ${eur(r.grantedLimit)} gekürzt` : `Kappung ${eur(r.scoreCap)}`} />
          </ul>
          {r.cappedByScore && <p className="p1-note">Das beantragte Limit liegt über dem, was der Käufer-Score trägt – gezeichnet werden {eur(r.grantedLimit)}.</p>}
          <p className="hint p1-reason">Begründung der API: {r.reason}</p>
        </div>
      )}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function CreditUnderwritingCockpit() {
  const api = useApi<Underwriting>(`${API}/underwriting`)
  return (
    <>
      <ApiState api={api} what="die Limitanträge">{(d) => <UnderwritingView d={d} />}</ApiState>
      <Section title="Live-Berechnung über die REST-API" intro="Jede Berechnung ist ein echter Aufruf des Spring-Boot-Backends; ungültige Eingaben beantwortet die API mit einer Meldung.">
        <UnderwriteCalculator />
      </Section>
    </>
  )
}
