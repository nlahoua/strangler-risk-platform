import { CATEGORIES, DOWNLOADS, Modul, Results, Status, WAVES, useResults, waveClass } from '../baseline'
import { BarList, ChartCard, LineChart, Meter, ScatterPoint, ScatterPlot } from '../charts'
import { Disclaimer, Loading, Stat, StatusBar, StatusLegend } from '../components'
import { productPath } from '../data/products'
import { dec, int, num, pct, pctLt1, times, word } from '../format'
import { ENTITY, STATUS, WAVE_COLORS } from '../theme'
import { Badge, Kpi } from '../ui'

const CLUSTER_LABEL: Record<string, string> = {
  Integration: 'Core Integration Hub · Integration', Kooperation: 'Multi-Insurer Desk · Kooperation',
  'KI-Plattform': 'Default Risk AI · KI-Plattform', SaaS: 'Statement Analytics · Partner Screening · SaaS',
}
/** Label of a cluster; for the Core Risk core with the product count from the data. */
const clusterLabel = (cluster: string, mods: Modul[]) => {
  if (CLUSTER_LABEL[cluster]) return CLUSTER_LABEL[cluster]
  const n = new Set(mods.filter((m) => m.cluster === cluster).map((m) => m.produkt_id)).size
  return `${cluster} (${n} ${n === 1 ? 'Produkt' : 'Produkte'})`
}

type Agg = Record<Status, number>
const add = (a: Agg, b: Agg) => { a.ROT += b.ROT; a.GELB += b.GELB; a['GRÜN'] += b['GRÜN'] }
const zero = (): Agg => ({ ROT: 0, GELB: 0, 'GRÜN': 0 })
const heat = (a: Agg) => {
  const n = a.ROT + a.GELB + a['GRÜN']
  const score = (2 * a.ROT + a.GELB) / n
  return { red: a.ROT / n, cls: score > 1.25 ? 'heat-r' : score > 0.5 ? 'heat-y' : 'heat-g', score }
}

function productRows(mods: Modul[]) {
  const map = new Map<string, { name: string; cluster: string; n: number; total: Agg; cats: Record<string, Agg> }>()
  mods.forEach((m) => {
    const p = map.get(m.produkt) ?? { name: m.produkt, cluster: m.cluster, n: 0, total: zero(), cats: Object.fromEntries(CATEGORIES.map((c) => [c, zero()])) }
    p.n += 1
    add(p.total, m)
    CATEGORIES.forEach((c) => add(p.cats[c], m.kategorien[c]))
    map.set(m.produkt, p)
  })
  return [...map.values()]
    .map((p) => ({ ...p, hd: (2 * p.total.ROT + p.total.GELB) / (2 * (p.total.ROT + p.total.GELB + p.total['GRÜN'])) }))
    .sort((a, b) => b.hd - a.hd)
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/* ------------------------------------------------------------------ 1 · Trend */

function TrendChart({ data }: { data: Results }) {
  const t = data.trend
  const lg = t.map((w) => w.legacy)
  const lo = Math.min(...lg), hi = Math.max(...lg)
  const first = t[0].kw, last = t[t.length - 1].kw
  return (
    <ChartCard id="trend"
      title={`Kein Selbstheilungseffekt: Im Legacy-Betrieb bleiben seit ${word(t.length)} Wochen ${pct(lo).replace(/\s%$/, '')}–${pct(hi)} der KPIs rot`}
      subtitle={`Anteil roter KPI-Messungen je Kalenderwoche, KW ${first}–${last}/2026 · Legacy ${data.meta.module_legacy} Module, Container ${data.meta.module_container} Module`}
      source="Quelle: Ist-Analyse-Arbeitsmappe, wöchentliche Messung aller 24 KPIs je Modul (synthetische Daten)"
      table={{
        head: ['Woche', 'Legacy', 'Gesamt', 'Container'],
        rows: t.map((w) => [`KW ${w.kw}`, pct(w.legacy), pct(w.gesamt), pctLt1(w.container)]),
      }}>
      <LineChart
        ariaLabel={`Liniendiagramm Rot-Anteil KW ${first} bis ${last}: Legacy zwischen ${pct(lo)} und ${pct(hi)}, Gesamt zuletzt ${pct(t[t.length - 1].gesamt)}, Container zuletzt ${pctLt1(t[t.length - 1].container)}`}
        x={t.map((w) => `KW ${w.kw}`)}
        series={[
          { key: 'legacy', label: 'Legacy', color: ENTITY.legacy, values: t.map((w) => w.legacy) },
          { key: 'gesamt', label: 'Gesamt', color: ENTITY.total, values: t.map((w) => w.gesamt) },
          { key: 'container', label: 'Container', color: ENTITY.container, values: t.map((w) => w.container) },
        ]}
        format={pctLt1} axisFormat={pct} yMax={0.5} height={250} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ 2 · Delivery capability */

const DELIVERY = ['T03', 'T04', 'T05', 'R04']
const BETTER_WORD: Record<string, string> = { T03: 'häufiger', T04: 'kürzer', T05: 'niedriger', R04: 'kürzer' }
const unitFmt = (unit: string) => (v: number) => (unit === '%' ? `${num(v, 1)} %` : unit === 'min' ? `${num(v, 1)} min` : num(v, 1))
const factorOf = (p: Results['plattform_vergleich'][number]) =>
  p.besser === 'Hoch' ? p.container / p.legacy : p.container > 0 ? p.legacy / p.container : Infinity
const meetsSoll = (p: { besser: string; soll: number }, v: number) => (p.besser === 'Hoch' ? v >= p.soll : v <= p.soll)

function DeliveryCard({ data }: { data: Results }) {
  const pv = Object.fromEntries(data.plattform_vergleich.map((p) => [p.kpi, p]))
  const panels = DELIVERY.map((k) => pv[k]).filter(Boolean)
  const rest = data.plattform_vergleich.filter((p) => !DELIVERY.includes(p.kpi))
  return (
    <ChartCard id="lieferfaehigkeit"
      title={`Container-Betrieb liefert ${times(factorOf(pv.T03))} häufiger aus – bei ${times(factorOf(pv.T05))} niedrigerer Change Failure Rate`}
      subtitle="DORA-Kennzahlen: Median je Plattform zum Stichtag · eigene Skala je Feld · gestrichelt = Sollwert aus dem KPI-Katalog"
      source="Quelle: Ist-Analyse, Plattformvergleich (Median der Module je Betriebsmodell); synthetische Messdaten"
      legend={[{ label: 'Legacy (Monolith, Middleware, VM-Hosting)', color: ENTITY.legacy }, { label: 'Container (Kubernetes)', color: ENTITY.container }]}
      table={{
        head: ['KPI', 'Einheit', 'Legacy', 'Container', 'Soll'],
        rows: data.plattform_vergleich.map((p) => [`${p.kpi} ${p.metrik}`, p.einheit, num(p.legacy, 1), num(p.container, 1), num(p.soll, 1)]),
      }}>
      <div className="multiples">
        {panels.map((p) => {
          const f = unitFmt(p.einheit)
          return (
            <div className="multiple" key={p.kpi}>
              <h4>{p.metrik}</h4>
              <p className="unit">{p.kpi} · {p.einheit === 'Deploys/Woche' ? 'je Woche' : p.einheit} · {p.besser === 'Hoch' ? 'höher ist besser' : 'niedriger ist besser'}</p>
              <p className="factor">{times(factorOf(p))} <small>{BETTER_WORD[p.kpi] ?? (p.besser === 'Hoch' ? 'höher' : 'niedriger')} im Container-Betrieb</small></p>
              <BarList
                ariaLabel={`${p.metrik}: Legacy ${f(p.legacy)}, Container ${f(p.container)}, Soll ${f(p.soll)}`}
                items={[
                  { label: 'Legacy', value: p.legacy, color: ENTITY.legacy },
                  { label: 'Container', value: p.container, color: ENTITY.container },
                ]}
                format={f} reference={{ value: p.soll, label: `Soll ${f(p.soll)}` }} labelWidth="5.5rem" valueLabel={p.metrik} />
            </div>
          )
        })}
      </div>
      <div className="table-wrap" style={{ marginTop: '1rem' }}>
        <table>
          <caption>Weitere Kennzahlen im Plattformvergleich (Median)</caption>
          <thead><tr><th>Kennzahl</th><th className="num">Legacy</th><th className="num">Container</th><th className="num">Soll</th></tr></thead>
          <tbody>
            {rest.map((p) => {
              const f = (v: number) => (p.einheit === '%' ? `${num(v, 1)} %` : p.einheit === 'Anzahl' ? num(v, 1) : `${num(v, 1)} ${p.einheit}`)
              const cell = (v: number) => (
                <td className="num">
                  {f(v)}{' '}
                  <Badge tone={meetsSoll(p, v) ? 'ok' : 'bad'}>{meetsSoll(p, v) ? 'erfüllt' : 'verfehlt'}</Badge>
                </td>
              )
              return (
                <tr key={p.kpi}>
                  <td>{p.metrik}<br /><small className="muted">{p.kpi} · {p.besser === 'Hoch' ? 'höher ist besser' : 'niedriger ist besser'}</small></td>
                  {cell(p.legacy)}{cell(p.container)}
                  <td className="num nowrap">{p.besser === 'Hoch' ? '≥' : '≤'} {f(p.soll)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ 3 · Portfolio matrix */

const LANES = ['Hoch', 'Mittel', 'Niedrig']

function PortfolioMatrix({ data }: { data: Results }) {
  const legacy = data.module.filter((m) => m.legacy)
  const med = median(legacy.map((m) => m.handlungsdruck))
  const pilots = data.module.filter((m) => m.welle === WAVES[0])
  const nextNonHigh = Math.max(0, ...legacy.filter((m) => m.kritikalitaet !== 'Hoch' && m.welle !== WAVES[0]).map((m) => m.handlungsdruck))
  const pilotFrom = pilots.length ? (Math.min(...pilots.map((m) => m.handlungsdruck)) + nextNonHigh) / 2 : 1
  const wave2 = data.module.filter((m) => m.welle === WAVES[1])
  const points: ScatterPoint[] = data.module.map((m) => {
    const wi = Math.max(0, WAVES.indexOf(m.welle))
    return {
      id: m.id, x: m.handlungsdruck, lane: m.kritikalitaet, color: WAVE_COLORS[wi], hollow: wi === 3,
      title: m.name, href: productPath(m.produkt_id),
      rows: [
        { label: 'Handlungsdruck', value: pct(m.handlungsdruck) },
        { label: 'Produkt', value: m.produkt },
        { label: 'Kritikalität', value: m.kritikalitaet },
        { label: 'Betrieb', value: m.betrieb },
        { label: 'Migrationspfad', value: m.welle, color: WAVE_COLORS[wi], mark: 'dot' },
      ],
    }
  })
  return (
    <ChartCard id="portfolio"
      title={`Die Wellen folgen zwei Achsen: Welle 2 bündelt die ${word(wave2.length)} kritischen Legacy-Module über dem Median von ${pct(med)}`}
      subtitle="Ein Punkt je Modul · x = Handlungsdruck (2 × Rot + Gelb) / (2 × 24 KPIs) · Spur = Geschäftskritikalität · Farbe = Migrationswelle · Klick öffnet das Produkt-Cockpit"
      source="Regel aus der Auswertung: Welle 1 = die zwei dringendsten Legacy-Module ohne hohe Kritikalität (Pilot mit begrenztem Risiko); Welle 2 = hohe Kritikalität und Handlungsdruck ≥ Median der Legacy-Module; Welle 3 = übrige Legacy-Module; Stabilisieren = bereits containerisiert (Ring)."
      table={{
        head: ['Modul', 'Produkt', 'Kritikalität', 'Handlungsdruck', 'Welle'],
        rows: [...data.module].sort((a, b) => b.handlungsdruck - a.handlungsdruck).map((m) => [m.name, m.produkt, m.kritikalitaet, pct(m.handlungsdruck), m.welle]),
        align: ['left', 'left', 'left', 'right', 'left'],
      }}>
      <ScatterPlot
        ariaLabel={`Portfolio-Matrix mit ${data.module.length} Modulen nach Handlungsdruck und Kritikalität; Welle 2: ${wave2.map((m) => m.name).join(', ')}; Pilot: ${pilots.map((m) => m.name).join(', ')}`}
        points={points} lanes={LANES} xDomain={[-0.02, 1]} xFormat={pct} xLabel="Handlungsdruck"
        references={[{ axis: 'x', value: med, label: `Median Legacy ${pct(med)}` }]}
        zones={[
          { x0: med, x1: 1, lane: 'Hoch', label: 'Welle 2 · Kritischer Kern' },
          { x0: pilotFrom, x1: 1, lane: 'Mittel', label: 'Welle 1 · Pilot' },
        ]}
        legend={WAVES.map((w, i) => ({ label: w, color: WAVE_COLORS[i], shape: i === 3 ? 'ring' as const : 'dot' as const }))} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ 4 · KPI ranking */

function KpiRanking({ data }: { data: Results }) {
  const top = data.kpi_rangliste.slice(0, 8)
  const byCat = new Map<string, number>()
  top.forEach((k) => byCat.set(k.kategorie, (byCat.get(k.kategorie) ?? 0) + 1))
  const [cat, count] = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]
  const avg = data.gesamt.anteile.ROT
  return (
    <ChartCard
      title={`${word(count, true)} der acht KPIs mit dem höchsten Rot-Anteil gehören zu „${cat}"`}
      subtitle={`Anteil der ${data.meta.module} Module mit roter Ampel je KPI zum Stichtag · gestrichelt = Durchschnitt über alle KPIs`}
      source="Quelle: Ist-Analyse, KPI-Rangliste; Schwellen laut KPI-Katalog der Arbeitsmappe"
      table={{
        head: ['KPI', 'Dimension', 'Rot', 'Gelb', 'Grün', 'Rot-Anteil'],
        rows: data.kpi_rangliste.map((k) => [`${k.kpi} ${k.metrik}`, k.kategorie, k.ROT, k.GELB, k['GRÜN'], pct(k.rot_anteil)]),
        align: ['left', 'left', 'right', 'right', 'right', 'right'],
      }}>
      <BarList
        ariaLabel={`Die acht KPIs mit dem höchsten Rot-Anteil: ${top.map((k) => `${k.metrik} ${pct(k.rot_anteil)}`).join(', ')}`}
        items={top.map((k) => ({
          label: k.metrik, sub: `${k.kpi} · ${k.kategorie}`, value: k.rot_anteil,
          display: `${pct(k.rot_anteil)} rot`, color: STATUS.crit,
        }))}
        format={pct} max={1} valueLabel="Rot-Anteil der Module"
        reference={{ value: avg, label: `Ø ${pct(avg)}` }} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ 6 · Security */

function SecurityRow({ data }: { data: Results }) {
  const s = data.security
  return (
    <section className="card">
      <h2>Security: {pct(s.cves_legacy / s.cves_gesamt)} der kritischen Schwachstellen liegen in Legacy-Modulen</h2>
      <p className="hint" style={{ marginTop: '-.4rem' }}>Summen über alle {data.meta.module} Module zum Stichtag KW {data.meta.stichtag_kw} (Snyk, Renovate, SonarQube, GitGuardian laut KPI-Katalog)</p>
      <div className="stats" style={{ margin: '.75rem 0 0' }}>
        <Kpi value={int(s.cves_gesamt)} label="kritische CVEs (Critical + High)"
          hint={`${int(s.cves_legacy)} davon in Legacy-Modulen, ${int(s.cves_container)} im Container-Betrieb · ${int(s.module_mit_cves)} Module betroffen`} />
        <Kpi value={int(s.veraltete_dependencies)} label="veraltete Dependencies" hint={`Ø ${int(s.veraltete_dependencies / data.meta.module)} je Modul`} />
        <Kpi value={int(s.sast_blocker)} label="SAST-Findings der Stufe Blocker" hint="Statische Code-Analyse" />
        <Kpi value={int(s.module_mit_secrets)} label="Module mit Secrets im Code" hint={`von ${data.meta.module} Modulen · Soll: 0`} />
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ Page */

export default function Baseline() {
  const { data, error } = useResults()
  if (!data) return <Loading error={error} />
  const last = data.trend[data.trend.length - 1]
  const cats = [...data.kategorien].sort((a, b) => b.anteile.ROT - a.anteile.ROT)
  const legacyTop = data.module.filter((m) => m.legacy).slice(0, 12)
  const byId = Object.fromEntries(data.module.map((m) => [m.id, m]))

  return (
    <article className="page">
      <p className="kicker">Ist-Analyse · Stichtag KW {data.meta.stichtag_kw}/2026</p>
      <h1>Baseline: Wo das Portfolio heute steht</h1>
      <Disclaimer text={data.meta.hinweis} />

      <section className="stats">
        <Stat value={num(data.meta.messpunkte)} label={`Messpunkte (${data.meta.module} Module × ${data.meta.kpis} KPIs × ${data.meta.wochen.length} Wochen)`} />
        <Stat value={pct(data.gesamt.anteile.ROT)} label="der KPIs zum Stichtag rot" />
        <Stat value={pct(last.legacy)} label={`rot im Legacy-Betrieb (${data.meta.module_legacy} Module)`} />
        <Stat value={pctLt1(last.container)} label={`rot im Container-Betrieb (${data.meta.module_container} Module)`} />
      </section>

      <div className="grid-2">
        <section className="card">
          <h2>Ampel-Verteilung je Dimension</h2>
          <StatusLegend />
          <StatusBar label="Gesamt" anteile={data.gesamt.anteile} />
          {cats.map((c) => <StatusBar key={c.kategorie} label={c.kategorie} anteile={c.anteile} />)}
        </section>
        <section className="card">
          <h2>Ampel-Verteilung je Plattform</h2>
          <StatusLegend />
          {data.cluster.map((c) => (
            <StatusBar key={c.cluster} label={clusterLabel(c.cluster, data.module)} sub={`${c.module} Module`} anteile={c.anteile} />
          ))}
        </section>
      </div>

      <div className="grid-2">
        <TrendChart data={data} />
        <KpiRanking data={data} />
      </div>

      <DeliveryCard data={data} />

      <SecurityRow data={data} />

      <section className="card">
        <h2>Heatmap: Produkt × Dimension</h2>
        <p className="hint">Zahl = Anteil roter KPIs · Farbe = Ø Ampelbewertung (Grün 0, Gelb 1, Rot 2): grün ≤ 0,5 · gelb ≤ 1,25 · rot &gt; 1,25</p>
        <div className="scroll-x">
          <table className="heatmap">
            <thead><tr><th>Produkt</th><th>Cluster</th><th className="num">Module</th>{CATEGORIES.map((c) => <th key={c} className="c">{c}</th>)}<th className="num">Handlungsdruck</th></tr></thead>
            <tbody>
              {productRows(data.module).map((p) => (
                <tr key={p.name}>
                  <th scope="row">{p.name}</th>
                  <td className="muted">{p.cluster}</td>
                  <td className="num">{p.n}</td>
                  {CATEGORIES.map((c) => { const h = heat(p.cats[c]); return <td key={c} className={`c ${h.cls}`} title={`Ø Bewertung ${dec(h.score, 1)}`}>{pct(h.red)}</td> })}
                  <td className="num strong">{pct(p.hd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <PortfolioMatrix data={data} />

      <section className="card">
        <h2>Top-Migrationskandidaten (Legacy-Module)</h2>
        <p className="hint">Handlungsdruck-Index = (2 × Rot + Gelb) / (2 × 24 KPIs). Welle = Kombination aus Handlungsdruck und Geschäftskritikalität.</p>
        <div className="scroll-x">
          <table>
            <thead><tr><th className="num">Rang</th><th>Modul</th><th>Produkt</th><th>Kritikalität</th><th className="num">Rot</th><th className="num">Gelb</th><th className="num">Grün</th><th>Handlungsdruck</th><th>Welle</th></tr></thead>
            <tbody>
              {legacyTop.map((m, i) => (
                <tr key={m.id}>
                  <td className="num">{i + 1}</td>
                  <td><strong>{m.name}</strong><br /><small className="muted">{m.id} · {m.stack_ist}</small></td>
                  <td>{m.produkt}</td>
                  <td>{m.kritikalitaet}</td>
                  <td className="num">{m.ROT}</td><td className="num">{m.GELB}</td><td className="num">{m['GRÜN']}</td>
                  <td style={{ minWidth: '9rem' }}><Meter value={m.handlungsdruck} label={`Handlungsdruck ${m.name}`} size="sm" thresholds={[{ value: 0.33 }, { value: 0.66 }]} /></td>
                  <td><span className={waveClass(m.welle)}>{m.welle}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="waves">
        {WAVES.map((w) => (
          <div key={w} className="card">
            <span className={waveClass(w)}>{w}</span>
            <p className="wave-count">{data.wellen[w].length} Module</p>
            <ul>{data.wellen[w].slice(0, 6).map((id) => <li key={id}>{byId[id].name} <small className="muted">· {byId[id].produkt}</small></li>)}</ul>
            {data.wellen[w].length > 6 && <p className="hint">… und {data.wellen[w].length - 6} weitere</p>}
          </div>
        ))}
      </section>

      <section className="card" style={{ marginTop: '1.25rem' }}>
        <h2>Zielbild: Legacy auf Container-Niveau senkt den Rot-Anteil von {pct(data.benchmark.ist.ROT)} auf {pctLt1(data.benchmark.ziel_container_niveau.ROT)}</h2>
        <p className="hint" style={{ marginTop: '-.4rem' }}>Ampel-Verteilung aller KPI-Messungen · Ziel = {data.benchmark.beschreibung}</p>
        <StatusLegend />
        <StatusBar label={`Ist · KW ${data.meta.stichtag_kw}`} sub={`${data.meta.module} Module`} anteile={data.benchmark.ist} />
        <StatusBar label="Ziel · Container-Niveau" sub="nach Migration der Legacy-Module" anteile={data.benchmark.ziel_container_niveau} />
        <p className="hint" style={{ margin: '.75rem 0 0' }}>
          Lesart: Würden die {data.meta.module_legacy} Legacy-Module das heutige Median-Niveau von Statement Analytics, Partner Screening und Default Risk AI erreichen, wären
          {' '}{pct(data.benchmark.ziel_container_niveau['GRÜN'])} der Messungen grün statt {pct(data.benchmark.ist['GRÜN'])}. Das Ziel ist damit kein
          Wunschwert, sondern im eigenen Portfolio bereits erreicht.
        </p>
      </section>

      <p className="hint">
        Quelle: <a href={DOWNLOADS.xlsx}>Ist-Analyse-Arbeitsmappe (Excel)</a>, ausgewertet am {new Date(data.meta.erzeugt_am).toLocaleDateString('de-DE')}.
      </p>
    </article>
  )
}
