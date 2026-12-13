import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, StackedBarList, StackSeries } from '../charts'
import { dec, eur, eurCompact, int, pct, pct1, word } from '../format'
import { ENTITY, SERIES, Tone } from '../theme'
import { ApiState, Badge, CalcPanel, Kpi, KpiRow, NumberInput, ResultRow, Section } from '../ui'
import { BigResult, joinDe, shortName, withFieldLabels } from './p2-shared'

/* JSON structures from backend/.../syndicate-desk/SyndicateDeskDtos.java */
interface Share { insurer: string; share: number }
export interface Insurer { insurer: string; capacity: number; allocated: number; free: number; utilization: number }
export interface Customer { customer: string; requiredLimit: number; covered: number; uncovered: number; shares: Share[] }
export interface Portfolio { kpis: { customers: number; requiredLimit: number; covered: number; coverageRatio: number }; insurers: Insurer[]; customers: Customer[] }
export interface AllocationResult {
  totalLimit: number; covered: number; uncovered: number; maxSharePerInsurer: number
  shares: { insurer: string; share: number; capacityLeft: number }[]
}

/** Amount in millions of € with two decimal places ("12,55 Mio. €"); smaller amounts in compact form. */
export const mio = (v: number) => (Math.abs(v) >= 1e6 ? `${dec(v / 1e6, 2)} Mio. €` : eurCompact(v))
const UNCOVERED = 'ungedeckt'

function capacityStatus(i: Insurer): { tone: Tone; label: string } {
  if (i.free <= 0.005 || i.utilization >= 0.9999) return { tone: 'bad', label: 'ausgeschöpft' }
  if (i.utilization >= 0.8) return { tone: 'warn', label: `${pct(i.utilization)} ausgelastet` }
  return { tone: 'ok', label: 'Kapazität frei' }
}

/* ------------------------------------------------------------------ Charts */

function AllocationChart({ p }: { p: Portfolio }) {
  const series: StackSeries[] = [
    ...p.insurers.map((i, k) => ({ key: i.insurer, label: i.insurer, color: SERIES[k] })),
    { key: UNCOVERED, label: 'ungedeckt', color: ENTITY.total },
  ]
  const gaps = p.customers.filter((c) => c.uncovered > 0.005)
  let title = 'Alle Kunden sind vollständig gedeckt'
  if (gaps.length === 1) {
    const g = gaps[0]
    title = `Nur ${shortName(g.customer)} bleibt teilweise ungedeckt: ${eur(g.uncovered)} (${pct(g.uncovered / g.requiredLimit)} des Bedarfs)`
  } else if (gaps.length > 1) title = `${word(gaps.length, true)} Kunden bleiben teilweise ungedeckt, zusammen ${mio(gaps.reduce((a, g) => a + g.uncovered, 0))}`
  return (
    <ChartCard
      title={title}
      subtitle="Benötigtes Limit je Kunde in €, aufgeteilt nach Warenkreditversicherer · verteilt in der Reihenfolge der Anträge gegen die jeweils freie Kapazität"
      source="Synthetisches Programm; die Versicherer sind öffentlich bekannte Partner, Kapazitäten und Anteile sind frei erfunden"
      table={{
        head: ['Kunde', ...p.insurers.map((i) => i.insurer), 'ungedeckt', 'Bedarf'],
        rows: p.customers.map((c) => [c.customer, ...p.insurers.map((i) => eur(c.shares.find((s) => s.insurer === i.insurer)?.share ?? 0)), eur(c.uncovered), eur(c.requiredLimit)]),
      }}>
      <StackedBarList
        series={series} mode="absolute" format={eurCompact} totalFormat={eurCompact}
        ariaLabel={`Limitverteilung je Kunde: ${p.customers.map((c) => `${c.customer} ${eurCompact(c.requiredLimit)}, davon ungedeckt ${eurCompact(c.uncovered)}`).join('; ')}`}
        items={p.customers.map((c) => ({
          label: c.customer,
          values: { ...Object.fromEntries(c.shares.map((s) => [s.insurer, s.share])), [UNCOVERED]: c.uncovered },
        }))} />
    </ChartCard>
  )
}

function CapacityChart({ p }: { p: Portfolio }) {
  const full = p.insurers.filter((i) => capacityStatus(i).label === 'ausgeschöpft')
  const open = p.insurers.filter((i) => i.free > 0.005)
  let title = 'Alle Versicherer haben noch freie Kapazität'
  if (full.length && open.length) {
    title = `${joinDe(full.map((i) => i.insurer))} ${full.length === 1 ? 'ist' : 'sind'} ausgeschöpft; frei ist nur noch ${open.length === 1 ? `Kapazität bei ${open[0].insurer} (${mio(open[0].free)})` : `Kapazität bei ${joinDe(open.map((i) => i.insurer))}`}`
  } else if (full.length) title = 'Alle Versicherer sind ausgeschöpft'
  return (
    <ChartCard
      title={title}
      subtitle="Verteiltes Limit je Versicherer in € · Marke = Zeichnungskapazität im Programm"
      source="Je Antrag zeichnet ein Versicherer höchstens 50 % – deshalb trägt der größte Versicherer nicht alles allein"
      table={{
        head: ['Versicherer', 'Kapazität', 'verteilt', 'frei', 'Auslastung'],
        rows: p.insurers.map((i) => [i.insurer, eur(i.capacity), eur(i.allocated), eur(i.free), pct1(i.utilization)]),
      }}>
      <BarList
        ariaLabel={`Kapazitätsauslastung: ${p.insurers.map((i) => `${i.insurer} ${eurCompact(i.allocated)} von ${eurCompact(i.capacity)} (${capacityStatus(i).label})`).join(', ')}`}
        items={p.insurers.map((i) => ({
          label: i.insurer, sub: `Kapazität ${mio(i.capacity)}`, value: i.allocated, display: mio(i.allocated),
          marker: i.capacity, markerDisplay: mio(i.capacity), status: capacityStatus(i),
        }))}
        format={eurCompact} valueLabel="verteilt" markerLabel="Kapazität" />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Calculator */

const allocatePath = (v: string) => `/api/syndicate-desk/allocate?${qs({ totalLimit: v })}`

function AllocationResultView({ r, p }: { r: AllocationResult; p?: Portfolio }) {
  const tone: Tone = r.uncovered > 0.005 ? (r.covered > 0 ? 'warn' : 'bad') : 'ok'
  return (
    <div>
      <BigResult value={pct(r.totalLimit ? r.covered / r.totalLimit : 0)} label={`des Antrags über ${eur(r.totalLimit)} gedeckt`}
        badge={<Badge tone={tone}>{r.uncovered > 0.005 ? `${eur(r.uncovered)} ungedeckt` : 'vollständig gedeckt'}</Badge>} />
      {r.shares.map((s) => {
        const before = p?.insurers.find((i) => i.insurer === s.insurer)?.free
        return (
          <ResultRow key={s.insurer} label={<>{s.insurer} <small className="muted">· frei vorher {before !== undefined ? mio(before) : '–'}, danach {mio(s.capacityLeft)}</small></>}
            value={eur(s.share)} />
        )
      })}
      <ResultRow label="ungedeckter Rest" value={eur(r.uncovered)} />
      <ResultRow strong label="gedeckt" value={eur(r.covered)} />
      <p className="hint p2-note">
        Regel: Verteilung proportional zur freien Kapazität der Versicherer, je Versicherer höchstens {pct(r.maxSharePerInsurer)} des Antrags und nie über
        seine freie Kapazität; was niemand mehr zeichnen kann, bleibt ungedeckt.
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ Page */

/** Metrics and allocation to the insurers - overview in cockpit and app. */
export function SyndicateDeskOverview({ p }: { p: Portfolio }) {
  return (
    <>
      <KpiRow label="Kennzahlen des Versicherungsprogramms">
        <Kpi value={int(p.kpis.customers)} label="Kunden im Programm" hint={`${word(p.insurers.length)} Warenkreditversicherer über einen Makler gesteuert`} />
        <Kpi value={mio(p.kpis.requiredLimit)} label="benötigtes Gesamtlimit" />
        <Kpi value={mio(p.kpis.covered)} label="durch Versicherer gedeckt" hint={`ungedeckt: ${eur(p.kpis.requiredLimit - p.kpis.covered)}`} />
        <Kpi value={pct1(p.kpis.coverageRatio)} label="Deckungsquote"
          badge={<Badge tone={p.kpis.coverageRatio >= 0.9999 ? 'ok' : 'warn'}>{p.kpis.coverageRatio >= 0.9999 ? 'voll gedeckt' : 'Deckungslücke'}</Badge>} />
      </KpiRow>
      <Section title="Verteilung auf die Versicherer">
        <AllocationChart p={p} />
        <CapacityChart p={p} />
      </Section>
    </>
  )
}

/** Live calculator; initial pre-fills the limit (take-over from the app's work list) and computes immediately. */
export function SyndicateDeskCalc({ p, initial }: { p?: Portfolio; initial?: { totalLimit?: number } }) {
  const start = initial?.totalLimit !== undefined ? String(initial.totalLimit) : '1000000'
  const [limit, setLimit] = useState(start)
  const [path, setPath] = useState(() => allocatePath(start))
  const calc = withFieldLabels(useApi<AllocationResult>(path), { totalLimit: 'Gesamtlimit' })
  return (
    <CalcPanel<AllocationResult>
      title="Zusätzliches Limit verteilen"
      intro="Ein neuer Limitantrag wird gegen die Kapazität verteilt, die nach den Kunden des Programms noch frei ist."
      api={calc}
      onSubmit={() => setPath(allocatePath(limit))}
      inputs={<NumberInput label="Gesamtlimit des Antrags" value={limit} onChange={setLimit} min={0} step={50000} unit="€" format={eur} />}>
      {(r) => <AllocationResultView r={r} p={p} />}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function SyndicateDeskCockpit() {
  const api = useApi<Portfolio>('/api/syndicate-desk/portfolio')
  return (
    <>
      <ApiState api={api} what="die Limitverteilung des Programms">{(p) => <SyndicateDeskOverview p={p} />}</ApiState>
      <Section title="Live-Berechnung über die REST-API">
        <SyndicateDeskCalc p={api.data} />
      </Section>
    </>
  )
}
