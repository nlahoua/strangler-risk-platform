import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  KpiVerlauf, Modul, PlanStatus, Rauschband, STATUS_LABEL, Status, Statuswechsel, WAVES, Wechselgruppe, useResults,
} from '../baseline'
import { Loading } from '../components'
import { ChartCard, LineChart, Meter } from '../charts'
import { Badge, Disclaimer, Kpi, KpiRow, Section } from '../ui'
import { dec, int, pct, pct1 } from '../format'
import { ENTITY, PRESSURE_COLOR, SERIES, WAVE_COLORS, pressureBand } from '../theme'
import { productPath } from '../data/products'
import './s-strategy.css'

/**
 * KPI trends: how the baseline moves week by week - per dimension, per wave, per KPI and per module.
 *
 * Two rules keep the statements robust:
 * 1. Noise band: a change only counts as a finding once it leaves the mean ± 2 standard deviations of the
 *    baseline. Otherwise it is measurement noise.
 * 2. Confirmed changes: a traffic-light change only counts once it also holds in the following week.
 */

const TONE: Record<Status, 'bad' | 'warn' | 'ok'> = { ROT: 'bad', GELB: 'warn', 'GRÜN': 'ok' }
const CATS = ['Performance', 'Security', 'Zuverlässigkeit', 'Code-Qualität', 'Test & DevOps']
const MIGRATION_WAVES = WAVES.filter((w) => w !== 'Stabilisieren')
const kwLabel = (w: number) => `KW ${w}`
const lastOf = <T,>(a: T[] | undefined): T | undefined => (a && a.length ? a[a.length - 1] : undefined)
const BAND_BG: Record<string, string> = { hoch: 'var(--red-t)', mittel: 'var(--amb-t)', gering: 'var(--grn-t)' }
const PLAN_TONE: Record<PlanStatus, 'ok' | 'bad'> = { 'im Plan': 'ok', 'hinter Plan': 'bad', 'vor Plan': 'ok' }

/** Percentage points, compact with sign: 0.052 → "+5,2 Pp."; below 0.05 pp → "±0". */
const ppSigned = (v: number, d = 1) => (Math.abs(v) < 0.0005 ? '±0' : `${v > 0 ? '+' : '−'}${dec(Math.abs(v) * 100, d)} Pp.`)
/** Is the latest value outside the noise band? */
const outside = (serie: number[], b: Rauschband) => {
  const v = lastOf(serie)
  return v !== undefined && (v < b.unten || v > b.oben)
}

/** Actual value as precise as measured (at most two decimals): 99.44 → "99,44", 4 → "4", 20.3 → "20,3". */
const exakt = (v: number) => dec(v, Math.min(2, (String(v).split('.')[1] ?? '').length))

/** Decimal places by range: large numbers as integers, small differences in fine steps (availability 99.59%). */
const decimalsFor = (spread: number, hi: number) => (spread >= 10 || hi >= 1000 ? 0 : spread >= 1 ? 1 : 2)

/**
 * Axis window per KPI. For a small spread at a high level (availability 99.6-100%) the axis zooms in,
 * otherwise it starts at 0 - an axis starting at 0 would swallow such differences.
 */
function fenster(k: KpiVerlauf) {
  const vals = [...k.legacy, ...k.container].filter((v): v is number => v !== null).concat(k.soll)
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const spread = hi - lo
  // Count metrics (CVEs, secrets, findings) stay integers - "Soll ≤ 0,00" would be factually wrong.
  const ganzzahlig = vals.every((v) => Number.isInteger(v))
  const stellen = (s: number, h: number) => (ganzzahlig ? 0 : decimalsFor(s, h))
  if (spread === 0) return { yMin: 0, yMax: Math.max(1, hi * 2), stellen: stellen(0, hi), ganzzahlig }
  if (lo > 0 && spread < lo * 0.25) {
    return { yMin: lo - spread * 0.5, yMax: hi + spread * 0.5, stellen: stellen(spread, hi), ganzzahlig }
  }
  return { yMin: 0, yMax: hi * 1.08, stellen: stellen(hi, hi), ganzzahlig }
}

function KpiMini({ k, weeks, module }: { k: KpiVerlauf; weeks: string[]; module: number }) {
  const { yMin, yMax, stellen, ganzzahlig } = fenster(k)
  const unit = k.einheit === '%' ? ' %' : k.einheit === 'Anzahl' || k.einheit === 'Wert' ? '' : ` ${k.einheit}`
  const fmt = (v: number) => `${dec(v, stellen)}${unit}`
  const d = (lastOf(k.rot) ?? 0) - k.rot[0]
  const signifikant = outside(k.rot, k.rauschen)
  const verfehlt = lastOf(k.verfehlt) ?? 0
  return (
    <figure className={`card s-kpi-mini${signifikant ? ' is-signifikant' : ''}`}>
      <figcaption>
        <p className="s-card-title" style={{ marginBottom: 0 }}>{k.kpi} · {k.metrik}</p>
        <p className="hint" style={{ margin: '.1rem 0 .3rem' }}>
          Median in {k.einheit} · {k.besser === 'Hoch' ? 'höher' : 'niedriger'} ist besser · Soll {k.besser === 'Hoch' ? '≥' : '≤'} {fmt(k.soll)}
        </p>
      </figcaption>
      <LineChart x={weeks} height={130} legend={false} endLabels={false} markers="none" format={fmt} yMin={yMin} yMax={yMax} integerTicks={ganzzahlig}
        ariaLabel={`${k.metrik}: Median Legacy und Container je Woche, Soll ${fmt(k.soll)}`}
        threshold={{ value: k.soll, label: 'Soll' }}
        series={[
          { key: 'legacy', label: 'Legacy', color: ENTITY.legacy, values: k.legacy },
          { key: 'container', label: 'Container', color: ENTITY.container, values: k.container },
        ]} />
      <p className="hint" style={{ margin: '.3rem 0 0' }}>
        Soll verfehlt: {int(verfehlt)} von {int(module)} Modulen
        {verfehlt > 0 && verfehlt <= module / 5 ? ' – im Median nicht sichtbar' : ''}
        <br />Rot-Anteil {pct(k.rot[0])} → {pct(lastOf(k.rot) ?? 0)} ({ppSigned(d)})
        {signifikant ? <> · <strong className="s-sig">außerhalb des Rauschbands</strong></> : ' · im Rauschband'}
      </p>
    </figure>
  )
}

function ChangeTable({ rows, byId, kpi }: { rows: Statuswechsel[]; byId: Record<string, Modul>; kpi: Record<string, KpiVerlauf> }) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 8)
  const wert = (r: Statuswechsel) => {
    const k = kpi[r.kpi]
    if (!k) return exakt(r.wert)
    const unit = k.einheit === '%' ? '\u00a0%' : ['Anzahl', 'Wert', 'Score'].includes(k.einheit) ? '' : `\u00a0${k.einheit}`
    return `${exakt(r.wert)}${unit}`
  }
  if (!rows.length) return <p className="hint" style={{ margin: 0 }}>Keine bestätigten Wechsel.</p>
  return (
    <>
      <div className="scroll-x">
        <table className="s-change">
          <thead><tr><th scope="col">Modul</th><th scope="col">KPI</th><th scope="col">Wechsel · Ist-Wert</th></tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={`${r.modul}-${r.kpi}`}>
                <th scope="row" style={{ fontWeight: 400 }}>
                  <Link to={productPath(byId[r.modul]?.produkt_id ?? '')}>{byId[r.modul]?.name ?? r.modul}</Link>
                  <br /><small className="muted">{byId[r.modul]?.produkt}</small>
                </th>
                <td>{r.kpi} · {kpi[r.kpi]?.metrik ?? ''}</td>
                <td className="s-change-status">
                  <Badge tone={TONE[r.von]}>{STATUS_LABEL[r.von]}</Badge> → <Badge tone={TONE[r.nach]}>{STATUS_LABEL[r.nach]}</Badge>
                  <br /><small className="s-change-wert">Ist {wert(r)}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 8 && (
        <button type="button" className="link-btn" style={{ marginTop: '.5rem' }} onClick={() => setAll(!all)}>
          {all ? 'Weniger anzeigen' : `Alle ${rows.length} anzeigen`}
        </button>
      )}
    </>
  )
}

export default function KpiTrends() {
  const { data, error } = useResults()
  const [cat, setCat] = useState<string | null>(null)
  if (!data) return <Loading error={error} />

  const v = data.verlauf
  const weeks = v.wochen.map(kwLabel)
  const n = v.wochen.length
  const ersteKw = v.wochen[0], letzteKw = lastOf(v.wochen) ?? 0
  const rb = v.rauschen.gesamt
  const jetzt = lastOf(v.gesamt) ?? 0
  const byId = Object.fromEntries(data.module.map((m) => [m.id, m]))
  const kpiById = Object.fromEntries(v.kpis.map((k) => [k.kpi, k]))

  const catOutside = CATS.filter((c) => outside(v.kategorien[c] ?? [], v.rauschen.kategorien[c]))
  const kpiOutside = v.kpis.filter((k) => outside(k.rot, k.rauschen))
  const ch = v.aenderungen
  const best = ch.bestaetigt
  const vorl: Wechselgruppe = ch.vorlaeufig
  const bestTotal = best.schlechter.length + best.besser.length
  const vorlTotal = vorl.schlechter.length + vorl.besser.length
  const modRows = [...v.module].sort((a, b) => (lastOf(b.druck) ?? 0) - (lastOf(a.druck) ?? 0))
  const kpis = v.kpis.filter((k) => !cat || k.kategorie === cat)
  const stand = data.roadmap.zielpfad.stand
  const exitRows = MIGRATION_WAVES.map((w) => {
    const e = v.wellen_exit[w]
    return {
      welle: w, module: data.wellen[w]?.length ?? 0,
      gelb: lastOf(e?.mind_gelb ?? []) ?? 0, devops: lastOf(e?.devops_gruen ?? []) ?? 0,
      plan: stand.wellen[w],
    }
  })
  // Raw changes of the same pair of weeks as the confirmed ones - otherwise the text would compare two different weeks
  const rohBestPaar = ch.flattern.je_woche[v.wochen.indexOf(best.kw) - 1] ?? 0

  const titel = catOutside.length === 0
    ? `Die Baseline ist stabil: Keine Dimension verlässt in ${n} Wochen ihr Rauschband`
    : catOutside.length === 1
      ? `Nur ${catOutside[0]} verlässt das Rauschband – die übrige Baseline ist stabil`
      : `${catOutside.length} von ${CATS.length} Dimensionen verlassen ihr Rauschband`

  return (
    <article className="page">
      <p className="kicker">Ist-Analyse · Verlauf KW {ersteKw}–{letzteKw}/2026</p>
      <h1>{titel}</h1>
      <p className="lead">
        Wöchentlich gemessen, sichtbar gemacht: Dieselben Sichten zeigen ab Migrationsstart, ob eine Welle wirkt – gemessen gegen den{' '}
        <Link to="/roadmap">Zielpfad der Roadmap</Link>. Damit das trägt, gilt eine Veränderung erst als Befund, wenn sie das
        Rauschband der Baseline verlässt, und ein Ampelwechsel erst, wenn er in der Folgewoche hält.
      </p>
      <Disclaimer text={data.meta.hinweis} />

      <KpiRow label="Verlauf in Zahlen">
        <Kpi value={pct(jetzt)} label={`rote KPI-Messungen in KW ${letzteKw}`}
          hint={`Rauschband der Baseline: ${pct1(rb.unten)} bis ${pct1(rb.oben)}`} />
        <Kpi value={`± ${dec(2 * rb.sd * 100, 1)} Pp.`} label="Rauschband (2 Standardabweichungen)"
          hint={`Mittelwert ${pct1(rb.mittel)} über ${n} Wochen`} />
        <Kpi value={`${kpiOutside.length} / ${v.kpis.length}`} label="KPIs außerhalb ihres Rauschbands"
          badge={kpiOutside.length ? <Badge tone="warn">{kpiOutside.map((k) => k.kpi).join(', ')}</Badge> : <Badge tone="ok">keiner</Badge>} />
        <Kpi value={`${best.schlechter.length} / ${best.besser.length}`} label="bestätigte Wechsel: schlechter / besser"
          hint={`KW ${best.von_kw} → ${best.kw}, bestätigt durch KW ${best.bestaetigt_durch}`} />
      </KpiRow>

      <div className="grid-2">
        <ChartCard
          title={catOutside.length
            ? `${catOutside.join(' und ')}: einzige Dimension${catOutside.length > 1 ? 'en' : ''} außerhalb des Rauschbands`
            : 'Keine Dimension verlässt ihr Rauschband'}
          subtitle={`Rot-Anteil je Dimension und Woche, alle ${data.meta.module} Module`}
          source={`Eine Dimension gilt als auffällig, wenn ihr aktueller Wert außerhalb von Mittelwert ± 2 Standardabweichungen der Baseline (KW ${v.basis_wochen[0]}–${lastOf(v.basis_wochen)}) liegt; die Fläche zeigt das Band der auffälligen Dimension.`}
          table={{
            head: ['Dimension', ...weeks, 'Rauschband'],
            rows: CATS.map((c) => [c, ...(v.kategorien[c] ?? []).map(pct),
              `${pct1(v.rauschen.kategorien[c].unten)}–${pct1(v.rauschen.kategorien[c].oben)}`]),
          }}>
          <LineChart x={weeks} format={pct} yMin={0} height={240} markers="end" ariaLabel={`Rot-Anteil je Dimension über ${n} Wochen`}
            series={CATS.map((c, i) => ({ key: c, label: c, color: SERIES[i], values: v.kategorien[c] ?? [] }))}
            bands={catOutside.map((c) => ({
              key: `band-${c}`, label: `Rauschband ${c}`, color: SERIES[CATS.indexOf(c)],
              lower: weeks.map(() => v.rauschen.kategorien[c].unten), upper: weeks.map(() => v.rauschen.kategorien[c].oben),
            }))} />
        </ChartCard>
        <ChartCard
          title={`Der Pilot startet beim höchsten Rot-Anteil (${pct(lastOf(v.wellen[MIGRATION_WAVES[0]]) ?? 0)}) – dort muss die Migration zuerst wirken`}
          subtitle="Rot-Anteil je Migrationswelle und Woche"
          source="Ab Migrationsstart zeigt diese Sicht, wann eine Welle ihr Exit-Kriterium erreicht."
          table={{ head: ['Welle', ...weeks], rows: WAVES.map((w) => [w, ...(v.wellen[w] ?? []).map(pct)]) }}>
          <LineChart x={weeks} format={pct} yMin={0} height={240} markers="end" ariaLabel={`Rot-Anteil je Migrationswelle über ${n} Wochen`}
            series={WAVES.map((w, i) => ({ key: w, label: w, color: WAVE_COLORS[i], values: v.wellen[w] ?? [] }))} />
        </ChartCard>
      </div>

      <Section title="Fortschritt gegen das Exit-Kriterium"
        intro={`${data.roadmap.exit_kriterium} In der Baseline ist es noch nirgends erfüllt – die Migration hat nicht begonnen. Die Spalte Zielpfad vergleicht die jüngste Messung mit dem Planwert des Projektmonats (Toleranz ± 2 Standardabweichungen der Baseline).`}>
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th scope="col">Welle</th><th scope="col" className="num">Module</th>
                <th scope="col">Alle KPIs mindestens Gelb</th><th scope="col">Test &amp; DevOps grün</th><th scope="col">Exit-Kriterium</th>
                <th scope="col">Zielpfad (Monat {stand.monat})</th>
              </tr>
            </thead>
            <tbody>
              {exitRows.map((r) => {
                const erfuellt = r.gelb >= 1 && r.devops >= 1
                return (
                  <tr key={r.welle}>
                    <th scope="row">{r.welle}</th>
                    <td className="num">{int(r.module)}</td>
                    <td><Meter value={r.gelb} label={`${r.welle}: Anteil Messungen mindestens Gelb`} size="sm" tone={r.gelb >= 1 ? 'ok' : 'warn'} /></td>
                    <td><Meter value={r.devops} label={`${r.welle}: Anteil Test & DevOps grün`} size="sm" tone={r.devops >= 1 ? 'ok' : 'warn'} /></td>
                    <td><Badge tone={erfuellt ? 'ok' : 'neutral'}>{erfuellt ? 'erfüllt' : 'offen'}</Badge></td>
                    <td>
                      {r.plan ? <><Badge tone={PLAN_TONE[r.plan.status]}>{r.plan.status}</Badge><br />
                        <small className="muted">Ist {pct1(r.plan.ist)} · Plan {pct1(r.plan.plan)}</small></> : '–'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          Anteil der Messungen zum Stichtag KW {letzteKw}, je Welle über alle ihre Module. Zeitplan und Zielwerte:{' '}
          <Link to="/roadmap">Roadmap &amp; Budget</Link>.
        </p>
      </Section>

      <Section title="Verlauf je KPI"
        intro="Median der Ist-Werte je Woche, getrennt nach Legacy- und Container-Betrieb; gestrichelt das Soll aus dem KPI-Katalog. Hervorgehoben sind KPIs außerhalb ihres Rauschbands.">
        <div className="s-filters" role="group" aria-label="Nach Dimension filtern">
          <span className="s-filters-label">Dimension</span>
          <button type="button" className="s-chip" aria-pressed={cat === null} onClick={() => setCat(null)}>Alle</button>
          {CATS.map((c) => <button key={c} type="button" className="s-chip" aria-pressed={cat === c} onClick={() => setCat(cat === c ? null : c)}>{c}</button>)}
          <span className="s-keyline" style={{ marginLeft: 'auto' }}>
            <i className="s-swatch" style={{ background: ENTITY.legacy }} /> Legacy
            <i className="s-swatch" style={{ background: ENTITY.container, marginLeft: '.6rem' }} /> Container
          </span>
        </div>
        <div className="s-kpi-grid">
          {kpis.map((k) => <KpiMini key={k.kpi} k={k} weeks={weeks} module={data.meta.module} />)}
        </div>
      </Section>

      <Section title="Handlungsdruck je Modul und Woche"
        intro={`Handlungsdruck = (2 × Rot + Gelb) / (2 × ${data.meta.kpis} KPIs); Farbe wie auf der Titelfolie: hoch über 66 %, mittel ab 33 %, sonst gering.`}>
        <div className="scroll-x">
          <table className="s-heat">
            <thead>
              <tr><th scope="col">Modul</th>{weeks.map((w) => <th key={w} scope="col" className="num">{w}</th>)}<th scope="col" className="num">Δ</th></tr>
            </thead>
            <tbody>
              {modRows.map((m) => {
                const mod = byId[m.id]
                const d = (lastOf(m.druck) ?? 0) - (m.druck[0] ?? 0)
                return (
                  <tr key={m.id}>
                    <th scope="row"><Link to={productPath(mod.produkt_id)}>{mod.name}</Link><br /><small className="muted">{mod.produkt}</small></th>
                    {m.druck.map((p, i) => (
                      <td key={i} className="num" style={{ background: BAND_BG[pressureBand(p)] }}
                        title={`${mod.name}, ${weeks[i]}: ${pct(p)} (${pressureBand(p)})`}>{pct(p)}</td>
                    ))}
                    <td className="num" style={{ color: Math.abs(d) < 0.005 ? 'var(--muted)' : 'var(--ink)' }}>{ppSigned(d, 0)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="hint">
          <i className="s-swatch" style={{ background: PRESSURE_COLOR.hoch }} /> hoch · <i className="s-swatch" style={{ background: PRESSURE_COLOR.mittel }} /> mittel ·{' '}
          <i className="s-swatch" style={{ background: PRESSURE_COLOR.gering }} /> gering · Δ = Veränderung seit KW {ersteKw}
        </p>
      </Section>

      <Section title={`Bestätigte Statuswechsel KW ${best.von_kw} → KW ${best.kw}`}
        intro={`Nur Wechsel, die auch in KW ${best.bestaetigt_durch} noch hielten – die Liste für die wöchentliche Runde mit den Produktverantwortlichen.`}>
        <div className="grid-2">
          <div className="card">
            <p className="s-card-title">{best.schlechter.length} bestätigt verschlechtert</p>
            <ChangeTable rows={best.schlechter} byId={byId} kpi={kpiById} />
          </div>
          <div className="card">
            <p className="s-card-title">{best.besser.length} bestätigt verbessert</p>
            <ChangeTable rows={best.besser} byId={byId} kpi={kpiById} />
          </div>
        </div>
        <div className="card s-flap">
          <p className="s-card-title">Warum nur bestätigte Wechsel zählen</p>
          <p style={{ margin: 0, color: 'var(--ink-2)' }}>
            Von {int(ch.flattern.wechsel)} Ampelwechseln der Baseline springen {int(ch.flattern.zurueck)} ({pct(ch.flattern.anteil)}) in der
            Folgewoche zurück – sie sind Messrauschen, kein Fortschritt. {int(ch.stabile_reihen)} der {int(ch.reihen)} Messreihen wechseln in{' '}
            {n} Wochen überhaupt nie. Von KW {best.von_kw} → {best.kw} wechselten roh gezählt {int(rohBestPaar)} Ampeln; bestätigt durch{' '}
            KW {best.bestaetigt_durch} bleiben davon {bestTotal}. Die {vorlTotal} Wechsel von KW {ch.von_kw} → {ch.kw} ({vorl.schlechter.length} schlechter,{' '}
            {vorl.besser.length} besser) sind noch vorläufig.
          </p>
          <p className="hint" style={{ margin: '.5rem 0 0' }}>
            Die Wechsel der jüngsten Woche (KW {ch.von_kw} → {ch.kw}) lassen sich erst mit der Messung der nächsten Woche bestätigen.
            In einer stabilen Baseline halten sich Verbesserungen und Verschlechterungen die Waage; nach dem Start einer Welle sollte die
            Waage für deren Module deutlich Richtung „verbessert“ kippen.
          </p>
        </div>
      </Section>
    </article>
  )
}
