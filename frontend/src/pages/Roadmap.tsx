import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ENTSCHEIDUNG_TITEL, ERGEBNIS_90_TAGE, GENAUER_DURCH, NEUNZIG_TAGE, NICHT_ENTHALTEN, entscheidungen,
} from '../data/roadmap'
import { Budget, PlanStatus, Results, Roadmap as RoadmapData, RoadmapZeile, useResults } from '../baseline'
import { Badge, Disclaimer, Kpi, KpiRow, Section } from '../ui'
import { Loading } from '../components'
import { ChartCard, LineChart, StackedBarList, niceTicks, textWidth, useWidth } from '../charts'
import { ENTITY, HAIR, INK, INK_2, NAVY, SERIES, STATUS, WAVE_COLORS, onFill } from '../theme'
import { dec, eurCompact, int, pct, pct1, pctLt1, range, word } from '../format'
import './s-strategy.css'

/* ------------------------------------------------------------------ Gantt */

/** One row in the Gantt chart: rows and times come from analysis/roadmap_model.py (via baseline_results.json). */
type GanttZeile = RoadmapZeile & { farbe: string }

function gruppen(rm: RoadmapData): { gruppe: string; zeilen: GanttZeile[] }[] {
  return [
    { gruppe: 'Phasen', zeilen: rm.phasen.map((z) => ({ ...z, farbe: NAVY })) },
    { gruppe: 'Migrationswellen', zeilen: rm.wellen.map((z, i) => ({ ...z, farbe: WAVE_COLORS[i] })) },
    { gruppe: 'Querschnitt', zeilen: rm.querschnitt.map((z) => ({ ...z, farbe: WAVE_COLORS[3] })) },
  ]
}

const monthShort = (jahr: number, m: number) => new Date(jahr, m - 1, 1).toLocaleDateString('de-DE', { month: 'short' })
const year = (jahr: number, m: number) => new Date(jahr, m - 1, 1).getFullYear()

/** "Feb.–Juni 2027 (M2–M6)" or, across the turn of the year, "Dez. 2027 – Feb. 2028 (M12–M14)". */
function zeitraum(jahr: number, z: RoadmapZeile): string {
  const m = z.von === z.bis ? `M${z.von}` : `M${z.von}–M${z.bis}`
  if (z.von === z.bis) return `${monthShort(jahr, z.von)} ${year(jahr, z.von)} (${m})`
  if (year(jahr, z.von) === year(jahr, z.bis)) return `${monthShort(jahr, z.von)}–${monthShort(jahr, z.bis)} ${year(jahr, z.bis)} (${m})`
  return `${monthShort(jahr, z.von)} ${year(jahr, z.von)} – ${monthShort(jahr, z.bis)} ${year(jahr, z.bis)} (${m})`
}

/** Amount in millions with a fixed decimal place: 870000 → "0,87". */
const mio = (v: number, d: number) => (v / 1e6).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })

function Gantt({ rm }: { rm: RoadmapData }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [tip, setTip] = useState<{ z: GanttZeile; x: number; y: number; above: boolean } | null>(null)
  const MONATE = rm.monate, START_JAHR = rm.start_jahr
  const W = Math.max(w, 760)
  const left = W < 900 ? 182 : 214
  const right = 10
  const mw = (W - left - right) / MONATE
  const HEAD = 44, GROUP_H = 26, ROW_H = 30, GAP = 8
  const x = (m: number) => left + (m - 1) * mw

  type Item = { kind: 'group'; label: string; y: number } | { kind: 'bar'; z: GanttZeile; y: number }
  const items: Item[] = []
  let y = HEAD + 4
  gruppen(rm).forEach((g, gi) => {
    if (gi > 0) y += GAP
    items.push({ kind: 'group', label: g.gruppe, y })
    y += GROUP_H
    g.zeilen.forEach((z) => { items.push({ kind: 'bar', z, y }); y += ROW_H })
  })
  const H = y + 6

  return (
    <div className="s-gantt" ref={ref} onPointerLeave={() => setTip(null)}>
      {w > 0 && (
        <svg width={W} height={H} role="img"
          aria-label={`Roadmap über ${MONATE} Monate ab Januar ${START_JAHR}: ${rm.phasen.length} Phasen, ${rm.wellen.length} Migrationswellen und der Java-Pfad. Details in der Tabelle unter der Grafik.`}>
          {[0, 1].map((k) => (
            <text key={k} x={x(1 + k * 12) + 6 * mw} y={14} textAnchor="middle" fontSize={12} fontWeight={700} fill={INK}>{START_JAHR + k}</text>
          ))}
          {Array.from({ length: MONATE / 3 }, (_, q) => (
            <text key={q} x={x(q * 3 + 1) + 1.5 * mw} y={35} textAnchor="middle" fontSize={11} fill={INK_2}>Q{(q % 4) + 1}</text>
          ))}
          {Array.from({ length: MONATE / 3 + 1 }, (_, q) => (
            <line key={q} x1={x(q * 3 + 1)} x2={x(q * 3 + 1)} y1={q % 4 === 0 ? 2 : 22} y2={H - 4}
              stroke={q % 4 === 0 ? '#c9c8c1' : HAIR} strokeWidth={1} />
          ))}
          <line x1={left} x2={W - right} y1={HEAD} y2={HEAD} stroke="#c9c8c1" />
          {items.map((it) => {
            if (it.kind === 'group') {
              return <text key={it.label} x={0} y={it.y + 17} fontSize={11} fontWeight={700} letterSpacing=".08em" fill="#2a78d6">{it.label.toUpperCase()}</text>
            }
            const z = it.z
            const bx = x(z.von), bw = (z.bis - z.von + 1) * mw, by = it.y + 8, bh = 14
            const ms = z.meilenstein
            const dx = x(z.bis + 1)
            const fitsRight = ms ? dx + 12 + textWidth(ms, 11.5, true) <= W - 2 : true
            return (
              <g key={z.id} className="s-bar"
                onPointerEnter={() => setTip({ z, x: bx + bw / 2, y: by, above: by > H / 2 })}>
                <rect x={0} y={it.y} width={W} height={ROW_H} fill="transparent" />
                <text x={0} y={it.y + 19} fontSize={12.5} fill={INK}>{z.label}</text>
                <rect className="s-bar-rect" x={bx} y={by} width={bw} height={bh} fill={z.farbe} />
                {ms && (
                  <>
                    <path d={`M ${dx} ${by - 3} L ${dx + 7} ${by + 7} L ${dx} ${by + 17} L ${dx - 7} ${by + 7} Z`} fill={NAVY} stroke="#fff" strokeWidth={1.5} />
                    <text x={fitsRight ? dx + 11 : dx - 11} y={by + 11} textAnchor={fitsRight ? 'start' : 'end'} fontSize={11.5} fontWeight={700}
                      fill={fitsRight ? NAVY : onFill(z.farbe)}>{ms}</text>
                  </>
                )}
              </g>
            )
          })}
        </svg>
      )}
      {tip && (
        <div className="tip" style={{
          left: Math.max(0, Math.min(tip.x - 150, W - 300)),
          top: tip.above ? tip.y - 8 : tip.y + 24,
          transform: tip.above ? 'translateY(-100%)' : undefined,
        }}>
          <div className="tip-title">{tip.z.label}</div>
          <div className="tip-row"><strong>{zeitraum(START_JAHR, tip.z)}</strong></div>
          <div className="tip-note">{tip.z.inhalt}</div>
          {tip.z.kriterium && <div className="tip-note">Erfolgskriterium: {tip.z.kriterium}</div>}
          {tip.z.meilenstein && <div className="tip-note">Meilenstein: {tip.z.meilenstein}</div>}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ Target path */

/**
 * Target path of the red share: eight measured baseline weeks, then the plan over the project months.
 * Plan and milestones come from the analysis (analysis/analyze_baseline.py), not from the frontend.
 */
function ZielpfadCard({ data }: { data: Results }) {
  const rm = data.roadmap
  const z = rm.zielpfad
  const base = z.ist_baseline
  // Shared axis: baseline weeks (without the last one, which is month 0) + project months
  const vorlauf = base.wochen.slice(0, -1)
  const x = [...vorlauf.map((w) => `KW ${w}`), ...z.monate.map((m) => (m === 0 ? 'Start' : `M${m}`))]
  const ist = [...base.rot.slice(0, -1), ...z.monate.map((m) => (m === 0 ? base.rot[base.rot.length - 1] : null))]
  const plan = [...vorlauf.map(() => null), ...z.plan]
  const ms = z.meilensteine
  const letzter = z.plan[z.plan.length - 1]
  const st = z.stand
  // Tolerance corridor: plan ± 2 standard deviations of the baseline - inside it the measurement counts as "im Plan" (on plan)
  const tol = z.toleranz
  const korridor = (sign: number) => plan.map((v) => (v === null ? null : Math.max(0, v + sign * tol)))
  // Which waves are already running at the first milestone without being finished? (explains why the plan is below)
  const laufend = rm.wellen.filter((w) => w.von <= ms[0].monat && w.bis > ms[0].monat)

  return (
    <ChartCard
      title={`Zielpfad: Der Rot-Anteil sinkt von ${pct(base.rot[base.rot.length - 1])} auf ${pctLt1(ms[0].rot_plan)} in Monat ${ms[0].monat}, ${pctLt1(ms[1].rot_plan)} in Monat ${ms[1].monat} und ${letzter < 0.01 ? 'unter 1 %' : pct(letzter)} bis Monat ${rm.monate}`}
      subtitle={`Anteil roter KPI-Messungen über alle ${data.meta.module} Module · links die ${base.wochen.length} gemessenen Baseline-Wochen, rechts der Plan je Projektmonat`}
      legend={[
        { label: 'Ist (gemessen)', color: ENTITY.container, shape: 'line' },
        { label: 'Zielpfad (Plan)', color: ENTITY.total, shape: 'dash' },
        { label: `Toleranz ± ${dec(tol * 100, 1)} Pp. (2 Standardabweichungen)`, color: `color-mix(in srgb, ${ENTITY.total} 22%, transparent)`, shape: 'rect' },
        { label: 'Meilenstein', color: STATUS.warn, shape: 'tick' },
      ]}
      source={<>{z.annahme} Ab Start wird die Ist-Linie wöchentlich fortgeschrieben und gegen den Plan gemessen; Verlauf der
        Baseline: <Link to="/kpi-verlauf">KPI-Verlauf</Link>.</>}
      table={{
        head: ['Zeitpunkt', 'Ist', 'Plan'],
        rows: x.map((label, i) => [label, ist[i] === null ? '–' : pct(ist[i] as number), plan[i] === null ? '–' : pct(plan[i] as number)]),
      }}>
      <LineChart x={x} ariaLabel={`Zielpfad des Rot-Anteils: ${base.wochen.length} Baseline-Wochen und Plan über ${rm.monate} Monate`}
        format={pct} height={250} yMin={0} markers="none" endLabels={false} legend={false}
        references={ms.map((m) => ({ x: `M${m.monat}`, label: m.label, short: `M${m.monat}` }))}
        bands={[{ key: 'toleranz', label: `Toleranz ± ${dec(tol * 100, 1)} Pp.`, color: ENTITY.total, lower: korridor(-1), upper: korridor(1) }]}
        series={[
          { key: 'ist', label: 'Ist (gemessen)', color: ENTITY.container, values: ist },
          { key: 'plan', label: 'Zielpfad (Plan)', color: ENTITY.total, values: plan, dashed: true },
        ]} />
      <p className="s-plan-stand">
        <Badge tone={PLAN_TONE[st.gesamt.status]}>{st.gesamt.status}</Badge>{' '}
        Stand KW {st.kw}: Ist {pct1(st.gesamt.ist)} gegen Plan {pct1(st.gesamt.plan)} in Monat {st.monat}
        {st.phase === 'Baseline' ? ' (Baseline, Migration noch nicht gestartet)' : ''} · Abweichung {ppSigned(st.gesamt.abweichung)},
        Toleranz ± {dec(st.gesamt.toleranz * 100, 1)} Pp.
      </p>
      <ul className="s-ms-list">
        {ms.map((m) => (
          <li key={m.monat}>
            <strong>Monat {m.monat}</strong> · {m.label}: Plan {pctLt1(m.rot_plan)}
            <small> (nur diese Wellen fertig: {pctLt1(m.rot_wellen_fertig)})</small>
          </li>
        ))}
      </ul>
      <p className="hint" style={{ margin: '.4rem 0 0' }}>
        {laufend.length > 0 && <>Lesart: In Monat {ms[0].monat} läuft {laufend.map((w) => w.welle).join(' und ')} bereits an – deshalb liegt der
          Plan unter dem Wert, den {ms[0].welle.split(' · ')[0]} allein erreicht. </>}
        {st.regel}
      </p>
    </ChartCard>
  )
}

const PLAN_TONE: Record<PlanStatus, 'ok' | 'bad'> = { 'im Plan': 'ok', 'hinter Plan': 'bad', 'vor Plan': 'ok' }
/** Percentage points with sign: 0.012 → "+1,2 Pp.", 0 → "±0 Pp." */
const ppSigned = (v: number) => (Math.abs(v) < 0.0005 ? '±0 Pp.' : `${v > 0 ? '+' : '−'}${dec(Math.abs(v) * 100, 1)} Pp.`)

/* ------------------------------------------------------------------ Budget */

function RangeBars({ phasen }: { phasen: Budget['phasen'] }) {
  const maxPt = Math.max(...phasen.map((p) => p.pt_max))
  const ticks = niceTicks(0, maxPt, 3)
  const max = ticks[ticks.length - 1]
  const at = (v: number) => `${(v / max) * 100}%`
  return (
    <div className="s-range" role="img"
      aria-label={`Aufwand je Phase in Personentagen: ${phasen.map((p) => `${p.phase} ${range(p.pt_min, p.pt_max)}`).join(', ')}.`}>
      {phasen.map((p) => (
        <div key={p.phase} className="s-range-row"
          title={`${p.phase}: ${range(p.pt_min, p.pt_max)} PT, ${range(p.eur_min / 1000, p.eur_max / 1000)} T€, ${pct(p.anteil)} des Aufwands`}>
          <div className="s-range-label">{p.phase}</div>
          <div className="s-range-track">
            {ticks.map((t) => <i key={t} className="s-range-grid" style={{ left: at(t) }} aria-hidden="true" />)}
            <div className="s-range-min" style={{ width: at(p.pt_min) }} />
            <div className="s-range-span" style={{ left: at(p.pt_min), width: at(p.pt_max - p.pt_min) }} />
          </div>
          <div className="s-range-val"><strong>{range(p.pt_min, p.pt_max)} PT</strong><span>{range(p.eur_min / 1000, p.eur_max / 1000)} T€</span></div>
        </div>
      ))}
      <div className="s-range-axis" aria-hidden="true">
        <div />
        <div>{ticks.map((t) => <span key={t} style={{ left: at(t) }}>{int(t)}</span>)}</div>
        <div />
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ Page */

export default function Roadmap() {
  const { data, error } = useResults()
  if (!data) return <Loading error={error} />

  // Budget from analysis/budget_model.py - the same figures as the presentation
  const b = data.budget
  const s = b.summen
  const LAUFZEIT_JAHRE = b.laufzeit_jahre
  const top = [...b.phasen].sort((x, y) => y.anteil - x.anteil)[0]
  const lauf = (k: Budget['kostenbloecke'][number]) => (k.pro_jahr ? LAUFZEIT_JAHRE : 1)
  const kernShare = [s.kern.eur_max / s.gesamt.max, s.kern.eur_min / s.gesamt.min]

  const series = [
    { key: 'kern', label: 'Kern-Migration (Personal)', color: SERIES[0] },
    ...b.kostenbloecke.map((k, i) => ({ key: `k${i}`, label: `${k.block.split(' (')[0]}${k.pro_jahr ? ` (${LAUFZEIT_JAHRE} Jahre)` : ''}`, color: SERIES[i + 1] })),
  ]
  const stackValues = (lo: boolean): Record<string, number> => {
    const v: Record<string, number> = { kern: lo ? s.kern.eur_min : s.kern.eur_max }
    b.kostenbloecke.forEach((k, i) => { v[`k${i}`] = (lo ? k.min : k.max) * lauf(k) })
    return v
  }
  const stackItems = [{ label: 'Untergrenze', values: stackValues(true) }, { label: 'Obergrenze', values: stackValues(false) }]
  const rm = data.roadmap
  const MONATE = rm.monate, START_JAHR = rm.start_jahr
  const zeilen = gruppen(rm).flatMap((g) => g.zeilen)
  const [w1, w2] = rm.wellen
  const java = rm.querschnitt[0]

  return (
    <article className="page">
      <p className="kicker">Technologie-Steuerung · Roadmap &amp; Budget</p>
      <h1>In {MONATE} Monaten vom Monolithen zur containerisierten Plattform – die Kern-Migration erfordert {range(s.kern.pt_min, s.kern.pt_max)} Personentage</h1>
      <p className="lead">
        Phasen, Migrationswellen und der Java-Pfad (Projektmonat 1 = Januar {START_JAHR}, Annahme), das Budget als Bandbreite,
        die ersten 90 Tage und die drei Entscheidungen, die den Start ermöglichen. Die Zahlen sind dieselben wie in der{' '}
        <Link to="/praesentation">Management-Präsentation</Link>.
      </p>
      <Disclaimer text="Diskussionsvorschlag auf Basis öffentlich bekannter Informationen; Grobschätzung als Bandbreite, keine Angebotskalkulation" />

      <KpiRow label="Eckdaten">
        <Kpi value={`${MONATE} Monate`} label={`Laufzeit Q1 ${START_JAHR} – Q4 ${START_JAHR + 1}`} />
        <Kpi value={`${range(s.kern.pt_min, s.kern.pt_max)} PT`} label="Aufwand der Kern-Migration" />
        <Kpi value={`${mio(s.kern.eur_min, 2)}–${mio(s.kern.eur_max, 2)} Mio. €`} label="interne Kosten der Kern-Migration" />
        <Kpi value={`≈ ${mio(s.gesamt.min, 1)}–${mio(s.gesamt.max, 1)} Mio. €`} label={`Gesamtbild über ${MONATE} Monate inkl. Infrastruktur, Lizenzen, Schulung, Compliance`} />
      </KpiRow>

      <ChartCard
        title={`Pilot produktiv nach ${word(w1.bis)}, kritischer Kern migriert nach ${w2.bis}, Java 21 auf allen Modulen nach ${java.bis} Monaten`}
        subtitle={`Projektmonate M1–M${MONATE} (M1 = Januar ${START_JAHR}, Annahme); ◆ = Meilenstein, Balken überfahren für Inhalt und Erfolgskriterium`}
        legend={[
          { label: 'Phase', color: NAVY },
          ...rm.wellen.map((w, i) => ({ label: w.label, color: WAVE_COLORS[i] })),
          { label: 'Querschnitt', color: WAVE_COLORS[3] },
        ]}
        source={<>{rm.exit_kriterium} Quelle: docs/migration, Präsentation Folien 11–12.</>}
        table={{
          head: ['Zeile', 'Zeitraum', 'Inhalt', 'Erfolgskriterium / Meilenstein'],
          rows: zeilen.map((z) => [z.label, zeitraum(START_JAHR, z), z.inhalt, z.kriterium ?? z.meilenstein ?? '–']),
          align: ['left', 'left', 'left', 'left'],
        }}>
        <Gantt rm={rm} />
        <p className="hint s-scroll-hint">Grafik seitlich verschieben, um alle {MONATE} Monate zu sehen.</p>
      </ChartCard>

      <ZielpfadCard data={data} />

      <Section title="Budget" id="budget" intro="Grobschätzung je Phase als Bandbreite; Personalaufwand und zusätzliche Kostenblöcke getrennt ausgewiesen.">
        <div className="grid-2">
          <ChartCard
            title={`${top.phase.replace(/^P\d /, 'Die Phase „')}“ bindet ${pct(top.anteil)} des Aufwands`}
            subtitle="Aufwand der Kern-Migration je Phase in Personentagen (PT), interne Kosten in T€"
            legend={[{ label: 'Untergrenze', color: '#2a78d6' }, { label: 'Bandbreite bis Obergrenze', color: '#86b6ef' }]}
            source={`Annahmen: ca. ${b.verrechnungssatz_eur_h} €/h interner Verrechnungssatz, ${b.team} Personen Kernteam, ca. ${b.pt_je_jahr} produktive PT je Person und Jahr.`}
            table={{
              head: ['Phase', 'PT min', 'PT max', 'T€ min', 'T€ max', 'Anteil'],
              rows: b.phasen.map((p) => [p.phase, int(p.pt_min), int(p.pt_max), int(p.eur_min / 1000), int(p.eur_max / 1000), pct(p.anteil)]),
            }}>
            <RangeBars phasen={b.phasen} />
          </ChartCard>
          <div className="card">
            <h3 className="chart-title">Zusätzliche Kostenblöcke</h3>
            <p className="chart-sub">Nicht in den Personentagen enthalten; laufende Kosten über {LAUFZEIT_JAHRE} Jahre gerechnet</p>
            <div className="scroll-x">
              <table>
                <thead><tr><th scope="col">Kostenblock</th><th scope="col" className="num">Bandbreite</th><th scope="col" className="num">{MONATE} Monate</th></tr></thead>
                <tbody>
                  {b.kostenbloecke.map((k) => (
                    <tr key={k.block}>
                      <th scope="row" style={{ fontWeight: 400 }}>{k.block}</th>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{range(k.min / 1000, k.max / 1000)}{' '}T€{k.pro_jahr ? ' p. a.' : ''}</td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{range(k.min * lauf(k) / 1000, k.max * lauf(k) / 1000)}{' '}T€</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="s-total" style={{ marginTop: '1rem' }}>
              <dt>Kern-Migration (interne Kosten)</dt>
              <dd>{mio(s.kern.eur_min, 2)}–{mio(s.kern.eur_max, 2)} Mio. €<small>{range(s.kern.pt_min, s.kern.pt_max)} Personentage</small></dd>
              <dt>Gesamtbild über {MONATE} Monate</dt>
              <dd>≈ {mio(s.gesamt.min, 1)}–{mio(s.gesamt.max, 1)} Mio. €<small>Summe der Bandbreiten: {mio(s.gesamt.min, 2)}–{mio(s.gesamt.max, 2)} Mio. €</small></dd>
            </dl>
            <p className="s-note">{NICHT_ENTHALTEN}</p>
          </div>
        </div>

        <ChartCard
          title={`Die Kern-Migration macht ${Math.round(Math.min(...kernShare) * 100)}–${pct(Math.max(...kernShare))} des Gesamtbilds aus; den Rest tragen vor allem Infrastruktur und Lizenzen`}
          subtitle={`Zusammensetzung des Gesamtbilds über ${MONATE} Monate in Euro, Unter- und Obergrenze der Bandbreiten`}
          source="Quelle: Grobschätzung (docs/estimation); indikativ, ohne Risikopuffer und Parallelbetrieb."
          table={{
            head: ['Bestandteil', 'Untergrenze', 'Obergrenze'],
            rows: series.map((se) => [se.label, eurCompact(stackItems[0].values[se.key]), eurCompact(stackItems[1].values[se.key])]),
          }}>
          <StackedBarList series={series} items={stackItems} mode="absolute" format={eurCompact} totalFormat={eurCompact}
            ariaLabel={`Gesamtbild: Untergrenze ${eurCompact(s.gesamt.min)}, Obergrenze ${eurCompact(s.gesamt.max)}`} />
        </ChartCard>

        <div className="grid-2">
          <div className="card">
            <p className="s-card-title">Annahmen</p>
            <table>
              <tbody>
                {b.annahmen.map((a) => <tr key={a.label}><th scope="row" style={{ fontWeight: 400 }}>{a.label}</th><td className="num">{a.wert}</td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="card">
            <p className="s-card-title">Genauer wird die Schätzung durch</p>
            <ul className="s-muted-list">{GENAUER_DURCH.map((g) => <li key={g}>{g}</li>)}</ul>
            <p className="s-note">Die Code- und Abhängigkeitsanalyse ist ein Ergebnis der ersten 30 Tage.</p>
          </div>
        </div>
      </Section>

      <Section title="Die ersten 90 Tage" intro="Verstehen, einen ersten messbaren Beitrag leisten, Struktur schaffen – im 90-Tage-Rhythmus.">
        <div className="s-chevrons">
          {NEUNZIG_TAGE.map((p, i) => (
            <div key={p.tage}>
              <div className={`s-chev${i === 0 ? ' is-first' : ''}`}><small>{p.tage}</small>{p.titel}</div>
              <div className="s-chev-body"><ul>{p.punkte.map((t) => <li key={t}>{t}</li>)}</ul></div>
            </div>
          ))}
        </div>
      </Section>

      <section className="s-decide" aria-labelledby="entscheidungen">
        <p className="kicker" style={{ color: '#86b6ef' }}>Entscheidungsbedarf</p>
        <h2 id="entscheidungen" data-nav="Entscheidungen">{ENTSCHEIDUNG_TITEL}</h2>
        <div className="s-decide-cards">
          {entscheidungen(s.pilot).map((e, i) => (
            <div key={e.titel} className="s-decide-card">
              <span className="s-decide-num" aria-hidden="true">{i + 1}</span>
              <h3>{e.titel}</h3>
              <p>{e.text}</p>
            </div>
          ))}
        </div>
        <p className="s-decide-result"><strong>Ergebnis nach 90 Tagen:</strong> {ERGEBNIS_90_TAGE}</p>
        <p className="s-decide-result" style={{ fontSize: '.9rem' }}>
          Grundlagen: <Link to="/ist-analyse">Ist-Analyse und Wellenlogik</Link> · <Link to="/zielarchitektur">Leitprinzipien und ADRs</Link> ·{' '}
          <Link to="/technologie-radar">Technologie-Radar</Link>
        </p>
      </section>
    </article>
  )
}
