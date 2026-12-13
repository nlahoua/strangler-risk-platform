import { CSSProperties, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DOWNLOADS, Modul, Results, WAVES, modulesOf, pressureOf, useJson, useResults } from '../baseline'
import { Meter, Sparkline, TipContent, Tooltip } from '../charts'
import { Disclaimer, Loading } from '../components'
import { useCompliance } from '../compliance'
import { PRODUCTS, productPath } from '../data/products'
import { ProcessGroup, ServiceMapState, median, summarize, useServiceMap } from '../serviceMap'
import { dateTime, duration, int, ms, pct, pctLt1, times } from '../format'
import { PRESSURE_COLOR, PressureBand, WAVE_COLORS, pressureBand } from '../theme'
import { CountUp } from '../shell/CountUp'
import { Icon } from '../shell/Icon'
import { IconName, pageByPath } from '../shell/nav'
import { useShell } from '../shell/sections'
import './overview.css'

/**
 * Overview as an executive cockpit: key message with the live state of the platform, four key figures, the story of
 * the demonstrator in five steps (findings → steering → operations → compliance → decision) and live operations.
 * Content and figures as before - from baseline_results.json, compliance.json, network.json and the live API.
 */

/* ------------------------------------------------------------------ Module tiles (like the title slide) */

const BANDS: { band: PressureBand; label: string }[] = [
  { band: 'hoch', label: 'hoch (> 66 %)' },
  { band: 'mittel', label: 'mittel (33–66 %)' },
  { band: 'gering', label: 'gering (< 33 %)' },
]

function ModuleTileMap({ modules }: { modules: Modul[] }) {
  const mods = [...modules].sort((a, b) => a.id.localeCompare(b.id))
  const cardRef = useRef<HTMLDivElement>(null)
  const tileRefs = useRef<(HTMLAnchorElement | null)[]>([])
  const [active, setActive] = useState<number | null>(null)

  let tip: { x: number; y: number; content: TipContent } | null = null
  const el = active !== null ? tileRefs.current[active] : null
  if (active !== null && el && cardRef.current) {
    const m = mods[active]
    const a = el.getBoundingClientRect(), b = cardRef.current.getBoundingClientRect()
    const band = pressureBand(m.handlungsdruck)
    const wi = Math.max(0, WAVES.indexOf(m.welle))
    tip = {
      x: a.left - b.left + a.width / 2, y: a.top - b.top,
      content: {
        title: m.name,
        rows: [
          { label: `Handlungsdruck ${band}`, value: pct(m.handlungsdruck), color: PRESSURE_COLOR[band], mark: 'rect' },
          { label: 'Produkt', value: m.produkt },
          { label: 'Migrationspfad', value: m.welle, color: WAVE_COLORS[wi], mark: 'dot' },
        ],
        note: 'Klick öffnet das Produkt-Cockpit',
      },
    }
  }

  return (
    <div className="tilemap-card" ref={cardRef}>
      <div className="tilemap" onPointerLeave={() => setActive(null)}>
        {mods.map((m, i) => {
          const band = pressureBand(m.handlungsdruck)
          return (
            <Link key={m.id} to={productPath(m.produkt_id)} ref={(a) => { tileRefs.current[i] = a }}
              className={active === i ? 'is-active' : undefined}
              style={{ background: PRESSURE_COLOR[band], '--i': i } as CSSProperties}
              aria-label={`${m.name} (${m.produkt}): Handlungsdruck ${pct(m.handlungsdruck)}, ${band}`}
              onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)} />
          )
        })}
      </div>
      <p className="tilemap-title">{mods.length} Module · Handlungsdruck zum Stichtag</p>
      <ul className="tilemap-legend">
        {BANDS.map((b) => <li key={b.band}><i style={{ background: PRESSURE_COLOR[b.band] }} aria-hidden="true" />{b.label}</li>)}
      </ul>
      {tip && <Tooltip {...tip} />}
    </div>
  )
}

/* ------------------------------------------------------------------ Head: key message + live state */

interface NetworkMap { containers: unknown[]; networks: { overlay: boolean }[] }

function Hero({ data, map }: { data: Results; map: ServiceMapState }) {
  const { presenting, setPresenting } = useShell()
  const { data: net } = useJson<NetworkMap>('/data/network.json')
  const s = summarize(map.probes)
  const state: 'wait' | 'up' | 'part' | 'down' = map.updatedAt === null ? 'wait'
    : s.reachable === s.total && s.total > 0 ? 'up' : s.reachable > 0 ? 'part' : 'down'
  const next = pageByPath('/ist-analyse')

  return (
    <section className="ov-hero" aria-labelledby="ov-title">
      <div className="ov-hero-main">
        <p className="ov-kicker">Enterprise Risk Platform — Cloud-Native Strangler Transformation · Stichtag KW {data.meta.stichtag_kw}/2026</p>
        <h1 id="ov-title">Von der Ist-Analyse zur containerisierten Zielarchitektur</h1>
        <p className="ov-lead">
          Ein lauffähiger Demonstrator dafür, wie die technologische Weiterentwicklung eines gewachsenen
          Softwareportfolios messbar gesteuert wird: {data.meta.produkte} Produkte, {data.meta.module} Module,{' '}
          {data.meta.kpis} KPIs, wöchentliche Baseline, priorisierter Migrationspfad und Entscheidungsvorlage für die
          Geschäftsführung.
        </p>
        <div className="ov-cta">
          {presenting && next ? (
            <Link className="ov-btn primary" to={next.path}>Weiter: {next.label}<Icon name="right" size={17} /></Link>
          ) : (
            <button type="button" className="ov-btn primary" onClick={() => setPresenting(true)}>
              <Icon name="play" size={16} />Demo starten
            </button>
          )}
          <Link className="ov-btn" to="/praesentation"><Icon name="slides" size={17} />Management-Präsentation</Link>
          <a className="ov-btn ghost" href={DOWNLOADS.pptx} download><Icon name="download" size={16} />PowerPoint</a>
          <a className="ov-btn ghost" href={DOWNLOADS.pdf} target="_blank" rel="noreferrer"><Icon name="download" size={16} />PDF</a>
        </div>
        <Disclaimer text={`${data.meta.hinweis}. Sie demonstrieren Methodik und Steuerungslogik`} />
      </div>
      <ModuleTileMap modules={data.module} />

      <dl className="ov-live" aria-label="Plattform live">
        <div className={`ov-live-state is-${state}`}>
          <dt><i className="live-dot is-pulse" aria-hidden="true" />{state === 'up' || state === 'part' ? 'Live' : 'Plattform'}</dt>
          <dd>
            {state === 'wait' ? 'Verbindung wird geprüft …'
              : state === 'down' ? 'Backend nicht erreichbar – Dashboard läuft weiter'
                : `${s.reachable} von ${s.total} Produkten erreichbar`}
          </dd>
        </div>
        <div>
          <dt>Docker-Stack</dt>
          <dd>{net ? `${net.containers.length} Container · ${net.networks.filter((n) => !n.overlay).length} Netze` : '–'}</dd>
        </div>
        <div>
          <dt>Antwortzeit der API</dt>
          <dd>{state === 'up' || state === 'part' ? (s.medianMs !== null ? ms(s.medianMs) : '–') : '–'}</dd>
        </div>
        <div>
          <dt>Im eigenen Container</dt>
          <dd>{state === 'up' || state === 'part' ? `${s.inContainers} von ${s.reachable} Produkten` : '–'}</dd>
        </div>
      </dl>
    </section>
  )
}

/* ------------------------------------------------------------------ Key figures */

function Kpis({ data }: { data: Results }) {
  const pv = Object.fromEntries(data.plattform_vergleich.map((p) => [p.kpi, p]))
  const last = data.trend[data.trend.length - 1]
  const kern = data.budget.summen.kern
  // Every tile leads to the chart its number comes from
  const items: { value: string; label: string; tone: string; to: string; link: string }[] = [
    { value: pct(data.gesamt.anteile.ROT), label: `der ${data.meta.module * data.meta.kpis} KPI-Messungen zum Stichtag KW ${data.meta.stichtag_kw} sind rot`, tone: 'crit', to: '/ist-analyse', link: 'Ist-Analyse' },
    { value: `${pct(last.legacy)} vs. ${pctLt1(last.container)}`, label: 'rote KPIs im Legacy- bzw. Container-Betrieb', tone: 'split', to: '/ist-analyse#trend', link: 'Trend Legacy vs. Container' },
    { value: times(pv.T03.container / pv.T03.legacy), label: 'höhere Deploy-Frequenz der containerisierten Produkte', tone: 'good', to: '/ist-analyse#lieferfaehigkeit', link: 'Lieferfähigkeit' },
    { value: `${int(kern.pt_min)}–${int(kern.pt_max)} PT`, label: `Aufwand der Kern-Migration über ${data.roadmap.monate} Monate (Grobschätzung)`, tone: 'navy', to: '/roadmap#budget', link: 'Budget' },
  ]
  return (
    <section className="ov-kpis" aria-label="Kennzahlen zum Stichtag">
      {items.map((k) => (
        <Link key={k.label} to={k.to} className={`ov-kpi tone-${k.tone}`}>
          <span className="ov-kpi-value"><CountUp value={k.value} /></span>
          <span className="ov-kpi-label">{k.label}</span>
          <span className="ov-kpi-link">{k.link}<Icon name="right" size={14} /></span>
        </Link>
      ))}
    </section>
  )
}

/* ------------------------------------------------------------------ Story in five steps */

interface Step { path: string; text: string; icon?: IconName }

const ACTS: { title: string; frage: string; steps: Step[] }[] = [
  {
    title: 'Befund', frage: 'Wo steht das Portfolio heute?',
    steps: [
      { path: '/ist-analyse', text: 'Ampeln je Dimension und Plattform, Lieferfähigkeit Legacy vs. Container, Portfolio-Matrix und Migrationswellen – aus der Excel-Arbeitsmappe.' },
      { path: '/kpi-verlauf', text: 'Trends mit Rauschband, Fortschritt gegen Exit-Kriterium und Zielpfad, bestätigte Statuswechsel.' },
    ],
  },
  {
    title: 'Steuerung', frage: 'Wohin – in welcher Reihenfolge, mit welchem Budget?',
    steps: [
      { path: '/technologie-radar', text: 'Was eingesetzt, erprobt, beobachtet oder zurückgefahren wird – mit Begründung.' },
      { path: '/zielarchitektur', text: 'Ist- und Zielbild, Leitprinzipien und Architecture Decision Records.' },
      { path: '/roadmap', text: 'Phasen und Wellen, Java 17 → 21, Aufwandsrahmen und die ersten 90 Tage.' },
    ],
  },
  {
    title: 'Betrieb', frage: 'Läuft das Zielbild bereits?',
    steps: [
      { path: '/betrieb', text: 'Monolith und Produkt-Container live, Strangler-Gateway, eine Datenbank je Produkt.' },
      { path: '/netzwerk', text: 'Container, Netze und Verbindungen des Docker-Stacks – mit Live-Zustand und KI-Auditor.' },
    ],
  },
  {
    title: 'Compliance', frage: 'Welche Pflichten gelten – und wie weit sind wir?',
    steps: [
      { path: '/regulatorik-radar', text: 'Welche Regelwerke für die Container gelten – nach Geltung und Betroffenheit.' },
      { path: '/regulatorik-umsetzung', text: 'Umsetzungsgrad, Fristen, priorisierte Lücken und Audit-Feststellungen.' },
    ],
  },
]

function Story({ data, map }: { data: Results; map: ServiceMapState }) {
  const { data: comp } = useCompliance()
  const s = summarize(map.probes)
  const ist = comp?.szenarien[0]
  const facts = [
    `${data.meta.module} Module · ${data.meta.kpis} KPIs · ${data.meta.wochen.length} Wochen Baseline`,
    `${data.roadmap.monate} Monate · ${WAVES.length - 1} Migrationswellen + Stabilisieren`,
    map.updatedAt === null ? 'Live-Zustand wird geprüft …'
      : s.reachable ? `${s.inContainers} von ${s.total} Produkten im eigenen Container` : 'Backend derzeit nicht erreichbar',
    comp && ist ? `Umsetzungsgrad ${pct(ist.kpis.L01.wert ?? 0)} · ${int(ist.kpis.L03.wert ?? 0)} Pflichten überfällig · ${ist.ringe.gilt} von ${comp.regelwerke.length} Regelwerken gelten` : 'Regulatorik wird geladen …',
  ]

  return (
    <section className="ov-story" aria-labelledby="ov-story-title">
      <div className="ov-section-head">
        <h2 id="ov-story-title" data-nav="Story">Der Demonstrator in fünf Schritten</h2>
        <p>Vom Befund über Steuerung, Betrieb und Compliance zur Entscheidung – jede Seite beantwortet eine Leitfrage.</p>
      </div>
      <ol className="ov-acts">
        {ACTS.map((a, i) => (
          <li key={a.title} className="ov-act">
            <p className="ov-act-kicker"><span className="ov-act-nr">{i + 1}</span>{a.title}</p>
            <h3>{a.frage}</h3>
            <ul className="ov-steps">
              {a.steps.map((st) => {
                const p = pageByPath(st.path)
                if (!p) return null
                return (
                  <li key={st.path}>
                    <Link to={st.path} className="ov-step">
                      <Icon name={p.icon} size={18} />
                      <span><strong>{p.label}</strong><small>{st.text}</small></span>
                      <Icon name="right" size={15} className="ov-step-go" />
                    </Link>
                  </li>
                )
              })}
            </ul>
            <p className="ov-act-fact">{facts[i]}</p>
          </li>
        ))}
      </ol>
      <ProductStrip data={data} />
      <div className="ov-decision">
        <p className="ov-act-kicker"><span className="ov-act-nr">5</span>Entscheidung</p>
        <div className="ov-decision-body">
          <div>
            <h3>Entscheidungsvorlage für die Geschäftsführung</h3>
            <p>Befunde, Priorisierung, Roadmap, Budget und Entscheidungsbedarf – dazu die Technische Perspektive für die technische Leitung.</p>
          </div>
          <div className="ov-decision-actions">
            <Link className="btn primary" to="/praesentation">Präsentation ansehen</Link>
            <Link className="btn" to="/praesentation?deck=technik">Technische Perspektive</Link>
            <a className="btn" href={DOWNLOADS.pptx} download>PowerPoint</a>
            <a className="btn" href={DOWNLOADS.pdf} target="_blank" rel="noreferrer">PDF</a>
          </div>
        </div>
      </div>
    </section>
  )
}

/** Ten product cockpits at a glance: dot = the product's pressure to act from the as-is analysis. */
function ProductStrip({ data }: { data: Results }) {
  return (
    <div className="ov-products">
      <p className="ov-products-title"><Icon name="box" size={16} />Produkt-Cockpits<small>Punkt = Handlungsdruck aus der Ist-Analyse</small></p>
      <ul>
        {PRODUCTS.map((p) => {
          const v = pressureOf(modulesOf(data, p.id))
          const band = pressureBand(v)
          return (
            <li key={p.slug}>
              <Link to={`/${p.slug}`} title={`${p.name}: Handlungsdruck ${pct(v)} (${band})`}>
                <i style={{ background: PRESSURE_COLOR[band] }} aria-hidden="true" />
                {p.name}<span className="sr-only">, Handlungsdruck {band}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ------------------------------------------------------------------ Platform live */

/** Short version of the service map: which deployment mode is running right now, how fast does the API answer? */
function PlatformCard({ map }: { map: ServiceMapState }) {
  const s = summarize(map.probes)
  const state: 'wait' | 'up' | 'down' = map.updatedAt === null ? 'wait' : s.reachable ? 'up' : 'down'
  const okHist = map.history.filter((v): v is number => v !== null)
  const med = median(okHist)
  const oldest = s.processes.reduce<ProcessGroup | null>((a, g) => (!a || g.info.uptimeSeconds > a.info.uptimeSeconds ? g : a), null)
  const form = s.inContainers === 0 ? 'Monolith' : s.inMonolith === 0 ? 'Container je Produkt' : 'Übergang'

  return (
    <section className="card ov-platform" aria-labelledby="plattform-titel">
      <div className="platform-head">
        <h2 id="plattform-titel">Plattform im Betrieb (live)</h2>
        <span className="status-line" role="status">
          <i className={`status-dot ${state}`} aria-hidden="true" />
          {state === 'wait' ? 'Verbindung wird geprüft …' : `${s.reachable} von ${s.total} Produkten erreichbar`}
        </span>
      </div>
      <div className="platform">
        {state === 'up' && oldest ? (
          <dl className="facts">
            <div><dt>Betriebsform</dt><dd>{form}<br /><small>{s.processes.length} {s.processes.length === 1 ? 'Prozess' : 'Prozesse'} für {s.reachable} Produkte</small></dd></div>
            <div><dt>Laufzeitumgebung</dt><dd>Java {oldest.info.javaVersion}<br /><small>Spring Boot {oldest.info.springBoot}</small></dd></div>
            <div><dt>Betriebszeit</dt><dd>{duration(oldest.info.uptimeSeconds)}<br /><small>seit {dateTime(oldest.info.startedAt)}</small></dd></div>
            <div><dt>Herausgelöst</dt><dd>{s.inContainers} von {s.reachable}<br /><small>Produkte im eigenen Container</small></dd></div>
            <div style={{ gridColumn: '1 / -1' }}>
              <dt>Heap-Speicher aller Prozesse</dt>
              <dd>{int(s.heapUsedMb)} MB <small>von {int(s.heapMaxMb)} MB</small></dd>
              <Meter value={s.heapMaxMb ? s.heapUsedMb / s.heapMaxMb : 0} label="Heap-Auslastung" size="sm" />
            </div>
          </dl>
        ) : (
          <div className="down-note">
            {state === 'wait' ? <strong>Verbindung zur Plattform wird geprüft …</strong> : (
              <>
                <strong>Backend derzeit nicht erreichbar</strong>
                <p style={{ margin: '.35rem 0 0' }}>
                  Die Oberfläche, die Ist-Analyse und die Präsentation funktionieren unabhängig davon. Die Live-Werte erscheinen
                  automatisch, sobald die REST-API wieder antwortet – die Abfrage läuft alle 5 Sekunden weiter.
                </p>
              </>
            )}
          </div>
        )}
        <div className="latency">
          <span className="facts-label hint" style={{ margin: 0 }}>Antwortzeit der REST-API (im Browser gemessen)</span>
          <span className="latency-value">{state === 'up' && s.medianMs !== null ? ms(s.medianMs) : '–'}</span>
          <p className="hint">
            {med !== null
              ? `Median ${ms(med)} über ${okHist.length} Abfragerunden je zehn Produkte`
              : map.history.length ? `${map.history.length} Abfragerunden ohne Antwort` : 'Noch keine Messung'}
            {' '}· alle 5 s, solange dieser Tab sichtbar ist
          </p>
          <Sparkline values={map.history.length ? map.history : [null]} format={ms} height={64}
            ariaLabel={`Median-Antwortzeit der letzten ${map.history.length} Abfragerunden${med !== null ? `, insgesamt ${ms(med)}` : ''}`}
            labels={map.history.map((_, i) => `Runde ${i + 1} von ${map.history.length}`)} />
        </div>
      </div>
      <p className="hint" style={{ margin: '.75rem 0 0' }}>
        Nginx ist Dashboard und API-Gateway zugleich: <code>/api/&lt;produkt&gt;</code> geht an den Container des Produkts, wenn er
        läuft, sonst an den Monolithen. Details und Vorführung: <Link to="/betrieb">Plattform-Betrieb</Link>.
      </p>
    </section>
  )
}

/* ------------------------------------------------------------------ Page */

export default function Overview() {
  const { data, error } = useResults()
  const map = useServiceMap(5000)
  if (!data) return <Loading error={error} />

  return (
    <article className="page ov-page">
      <Hero data={data} map={map} />
      <Kpis data={data} />
      <Story data={data} map={map} />
      <PlatformCard map={map} />

      <section className="card ov-pipeline" aria-labelledby="ov-pipeline-title">
        <h2 id="ov-pipeline-title">So entsteht der Demonstrator</h2>
        <ol className="flow">
          <li><strong>Arbeitsmappe</strong><span>KPI-Katalog, Messwerte, Ampel-Formeln (Excel)</span></li>
          <li><strong>Auswertung</strong><span>Python: Ampeln, Handlungsdruck, Wellen</span></li>
          <li><strong>Ergebnisdatei</strong><span>eine JSON-Datei als Single Source of Truth</span></li>
          <li><strong>Präsentation &amp; Web</strong><span>PowerPoint, PDF und dieses Dashboard</span></li>
        </ol>
        <p className="hint">
          Downloads: <a href={DOWNLOADS.pptx}>PowerPoint</a> · <a href={DOWNLOADS.pdf}>PDF</a> ·{' '}
          <a href={DOWNLOADS.xlsx}>Excel-Arbeitsmappe Ist-Analyse</a> ·{' '}
          <a href={DOWNLOADS.complianceXlsx}>Excel-Arbeitsmappe Regulatorik (Legals)</a>
        </p>
      </section>
    </article>
  )
}
