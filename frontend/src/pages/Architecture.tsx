import { ReactNode, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ADRS, Adr, ARCHITEKTENRUNDE, CHANGE_PRINZIPIEN, LEITPRINZIPIEN, STAKEHOLDER } from '../data/adrs'
import { BLIPS, RINGS } from '../data/radar'
import { Modul, Results, useResults } from '../baseline'
import { Badge, Disclaimer, Section } from '../ui'
import { Legend } from '../charts'
import { ENTITY, NAVY } from '../theme'
import { word } from '../format'
import './s-strategy.css'

type Kind = 'legacy' | 'container' | 'platform' | 'external'
const TAG: Record<Kind, string> = { legacy: 'Legacy', container: 'Container', platform: 'Plattform', external: 'Extern' }

function Box({ kind, title, text, mods }: { kind: Kind; title: string; text?: ReactNode; mods?: string[] }) {
  return (
    <div className={`s-box s-${kind}`}>
      <div className="s-box-title">{title}<span className="s-box-tag">{TAG[kind]}</span></div>
      {text && <div className="s-box-text">{text}</div>}
      {mods && mods.length > 0 && <div className="s-box-mods">{mods.map((m) => <span key={m}>{m}</span>)}</div>}
    </div>
  )
}
const Arrow = () => <div className="s-arrow" aria-hidden="true" />

/** Modules per product from the baseline (count), e.g. "Credit · 4". */
function productChips(r: Results | undefined, produkte: string[], strip = 'Core '): string[] {
  if (!r) return []
  return produkte.map((p) => {
    const n = r.module.filter((m) => m.produkt === p).length
    return `${p.replace(strip, '')} · ${n}`
  })
}
const modCount = (r: Results | undefined, pred: (m: Modul) => boolean) => (r ? r.module.filter(pred).length : undefined)
const modules = (n: number | undefined) => (n === undefined ? '' : `${n} ${n === 1 ? 'Modul' : 'Module'}`)

const CORE_KERN = ['Core Trade Credit', 'Core POS Credit', 'Core Loan Origination', 'Core Credit Underwriting', 'Core Surety Bonds']

function IstDiagram({ r }: { r?: Results }) {
  const hub = modCount(r, (m) => m.produkt === 'Core Integration Hub')
  const kern = modCount(r, (m) => CORE_KERN.includes(m.produkt))
  const syndicateDesk = modCount(r, (m) => m.produkt === 'Multi-Insurer Desk')
  const saas = modCount(r, (m) => m.produkt === 'Statement Analytics' || m.produkt === 'Partner Screening')
  const defaultScoring = modCount(r, (m) => m.produkt === 'Default Risk AI')
  return (
    <div className="s-arch" role="group" aria-label="Ist-Architektur">
      <h3>Ist: modularer Monolith mit Integrationsschicht</h3>
      <p className="s-arch-sub">Langlebige, hoch konfigurierbare Core-Plattform; SaaS und KI bereits containerisiert.</p>
      <Box kind="external" title="Kunden und Fachbereiche" text="Browser (React, Angular, GWT) · ERP (SAP) · Auskunfteien und Versicherer" />
      <Arrow />
      <Box kind="legacy" title={`Core Integration Hub · Integrationsschicht${hub ? ` · ${modules(hub)}` : ''}`}
        text="REST, SOAP, XML/JSON, MQ, SAP-Konnektoren, 45+ Auskunfteien – On-Prem-Middleware" />
      <Arrow />
      <div className="s-row cols-2">
        <Box kind="legacy" title={`Core-Kern · modularer Monolith${kern ? ` · ${modules(kern)}` : ''}`}
          text="Java 17, Spring, BPMN-Workflow-Engine; Oracle/MS SQL (revisionssicher)" mods={productChips(r, CORE_KERN)} />
        <Box kind="legacy" title={`Multi-Insurer Desk${syndicateDesk ? ` · ${modules(syndicateDesk)}` : ''}`} text="Core-Stack im mandantenfähigen Hosting (VM), Kooperation mit Konsortialmakler" />
      </div>
      <p className="hint" style={{ margin: '.9rem 0 .4rem' }}>Bereits containerisiert</p>
      <div className="s-row cols-2">
        <Box kind="container" title={`Statement Analytics · Partner Screening${saas ? ` · ${modules(saas)}` : ''}`} text="SaaS auf Kubernetes; Java/Spring, React/TypeScript" />
        <Box kind="container" title={`Default Risk AI${defaultScoring ? ` · ${modules(defaultScoring)}` : ''}`} text="KI-Plattform: Python, MLOps, XGBoost, LLM; hybrid aus Regeln und ML" />
      </div>
    </div>
  )
}

function ZielDiagram() {
  return (
    <div className="s-arch" role="group" aria-label="Ziel-Architektur">
      <h3>Ziel: entkoppelte, containerisierte Plattform</h3>
      <p className="s-arch-sub">Schrittweise nach dem Strangler-Prinzip – ohne Betriebsunterbrechung.</p>
      <Box kind="platform" title="API-Gateway · Single Sign-on · Observability" text="Einheitlicher Zugang für Portale, Partner und Services; Routing alt/neu je Funktion" />
      <Arrow />
      <div className="s-row cols-4">
        <Box kind="container" title="Core Risk Core" text="schrittweise entflochten" />
        <Box kind="container" title="Core Risk Services" text="Financial Services, Credit, Surety" />
        <Box kind="container" title="Statement Analytics" text="SaaS" />
        <Box kind="container" title="Partner Screening" text="SaaS" />
      </div>
      <Arrow />
      <Box kind="container" title="Core Integration Hub" text="Stabile Schnittstellen zu ERP, Auskunfteien und Versicherern; optional als Eventbus" />
      <Arrow />
      <div className="s-row cols-2">
        <Box kind="platform" title="Datenhaltung" text={<>Oracle/MS SQL im Bestand, PostgreSQL als Option (<Link to="#adr-0003">ADR-0003</Link>)</>} />
        <Box kind="container" title="Default Risk AI" text="Erklärbare KI mit Modellregister und Monitoring" />
      </div>
      <div style={{ marginTop: '.75rem' }}>
        <Box kind="platform" title="Laufzeit" text="Container auf Kubernetes (On-Prem und/oder Cloud) · Java 21 LTS · CI/CD-Pipeline als Code" />
      </div>
    </div>
  )
}

const STATUS_TONE: Record<Adr['status'], 'info' | 'warn' | 'ok'> = { Vorgeschlagen: 'info', 'Zur Diskussion': 'warn', Angenommen: 'ok' }
const ringOf = (id: string) => RINGS.find((r) => r.id === id)?.label ?? id

function AdrCard({ adr, target }: { adr: Adr; target: boolean }) {
  const blips = BLIPS.filter((b) => b.bezug.some((r) => r.label === adr.id))
  return (
    <article className={`s-adr${target ? ' is-target' : ''}`} id={adr.anchor} aria-labelledby={`${adr.anchor}-t`}>
      <div className="s-adr-head">
        <span className="s-adr-id">{adr.id}</span>
        <h3 id={`${adr.anchor}-t`}>{adr.titel}</h3>
        <Badge tone={STATUS_TONE[adr.status]}>{adr.status}</Badge>
      </div>
      <p className="s-adr-meta">Stand {adr.datum}{adr.betrifft ? ` · Betrifft: ${adr.betrifft}` : ''}</p>
      <div className="s-adr-body">
        <div>
          <h4>Kontext</h4>
          <p>{adr.kontext}</p>
          {adr.entscheidung && (<><h4>Entscheidung</h4><p>{adr.entscheidung}</p></>)}
          {adr.schritte && (<><h4>Entscheidung</h4><ol>{adr.schritte.map((s) => <li key={s}>{s}</li>)}</ol></>)}
          {adr.optionen && (
            <>
              <h4>Optionen</h4>
              <div className="s-options">
                {adr.optionen.map((o, i) => <div key={o.titel}><strong>{i + 1}. {o.titel}:</strong> {o.text}</div>)}
              </div>
            </>
          )}
          {adr.empfehlung && (
            <div className="s-rec"><strong>Empfehlung{adr.empfehlung.annahme ? ' (Annahme)' : ''}:</strong> {adr.empfehlung.text}</div>
          )}
        </div>
        <div>
          {adr.begruendung && (
            <>
              <h4>Begründung</h4>
              <ul className="s-muted-list">{adr.begruendung.map((b) => <li key={b}>{b}</li>)}</ul>
            </>
          )}
          <h4>Konsequenzen</h4>
          <ul className="s-proscons pro" aria-label="Positiv">{adr.positiv.map((p) => <li key={p}>{p}</li>)}</ul>
          <ul className="s-proscons con" aria-label="Negativ">{adr.negativ.map((p) => <li key={p}>{p}</li>)}</ul>
          {adr.hinweis && <p className="s-note">{adr.hinweis}</p>}
        </div>
      </div>
      <div className="s-adr-foot">
        {blips.length > 0 && (
          <span className="s-keyline">
            Im Technologie-Radar:
            {blips.map((b) => (
              <Link key={b.nr} className="s-ref" to={`/technologie-radar?nr=${b.nr}`}>{b.name} · {ringOf(b.ring)}</Link>
            ))}
          </span>
        )}
        <span>Quelle: <code>{adr.quelle}</code></span>
      </div>
    </article>
  )
}

export default function Architecture() {
  const { data } = useResults()
  const { hash } = useLocation()
  const [target, setTarget] = useState<string | null>(null)

  // Jump to the anchor (e.g. #adr-0004) after rendering - on a page change the shell scrolls to the top first.
  useEffect(() => {
    const id = hash.replace('#', '')
    if (!id) return
    setTarget(id)
    const t = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 80)
    return () => window.clearTimeout(t)
  }, [hash, data])

  const legacy = data?.meta.module_legacy
  const total = data?.meta.module
  const decided = ADRS.filter((a) => a.status === 'Vorgeschlagen').length

  return (
    <article className="page">
      <p className="kicker">Technologie-Steuerung · Zielarchitektur &amp; Entscheidungen</p>
      <h1>
        {legacy !== undefined && total !== undefined
          ? `${legacy} von ${total} Modulen laufen im Monolithen, in der Middleware oder auf VMs – die Zielarchitektur entkoppelt sie schrittweise`
          : 'Die Zielarchitektur entkoppelt Monolith, Middleware und VM-Hosting schrittweise'}
      </h1>
      <p className="lead">
        Ist- und Zielbild, vier Leitprinzipien und die Entscheidungsvorlagen (Architecture Decision Records) für die
        Architektenrunde. {word(decided, true)} Vorlagen sind entscheidungsreif, eine ist bewusst offen.
      </p>
      <Disclaimer text="Diskussionsvorschlag auf Basis öffentlich bekannter Informationen. Einstufungen und Annahmen sind Ausgangspunkt für die Architektenrunde, keine Bewertung interner Entscheidungen" />

      <Section title="Ist und Ziel" intro="Modulzahlen aus der Ist-Analyse (synthetische Baseline); Aufteilung des Zielbilds nach docs/architecture.">
        <div className="s-arch-grid">
          <div className="card"><IstDiagram r={data} /></div>
          <div className="card"><ZielDiagram /></div>
        </div>
        <div className="s-arch-legend">
          <Legend items={[
            { label: 'Legacy-Betrieb (On-Prem-Monolith, Middleware, VM-Hosting)', color: ENTITY.legacy },
            { label: 'Containerisiert (Kubernetes)', color: ENTITY.container },
            { label: 'Plattformdienst', color: NAVY },
            { label: 'Extern', color: '#b8b7b0' },
          ]} />
        </div>
      </Section>

      <Section title="Vier Leitprinzipien" intro="Leitplanken für jede Architekturentscheidung – vorgeschlagen zum Beschluss durch die Geschäftsführung.">
        <div className="s-grid-4">
          {LEITPRINZIPIEN.map((p, i) => (
            <div key={p.titel} className="card">
              <p className="s-card-title">{i + 1}. {p.titel}</p>
              <p style={{ margin: 0, color: 'var(--ink-2)' }}>{p.text}</p>
              {p.adr && <p style={{ margin: '.5rem 0 0' }}><Link className="s-ref" to={`#${p.adr}`}>{p.adr.toUpperCase()}</Link></p>}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Entscheidungsvorlagen (ADRs)"
        intro="„Vorgeschlagen“ heißt entscheidungsreif für die Architektenrunde; „Zur Diskussion“ heißt Optionen und Empfehlung liegen vor, die Entscheidung ist offen.">
        {ADRS.map((a) => <AdrCard key={a.id} adr={a} target={target === a.anchor} />)}
      </Section>

      <Section title="So arbeitet die Architektenrunde" intro="Diskussion und Entscheidung werden getrennt; jede Entscheidung endet mit Protokoll, Verantwortlichen und ADR.">
        <ol className="flow s-flow" aria-label="Ablauf der Architektenrunde">
          {ARCHITEKTENRUNDE.map((s) => <li key={s.schritt}><strong>{s.schritt}</strong><span>{s.text}</span></li>)}
        </ol>
        <div className="grid-2">
          <div className="card">
            <p className="s-card-title">Prinzipien für die Einbindung</p>
            <ul className="s-muted-list">{CHANGE_PRINZIPIEN.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="s-note">Technologie-Migration scheitert selten an Technik, sondern an Akzeptanz.</p>
          </div>
          <div className="card">
            <p className="s-card-title">Wer wie eingebunden wird</p>
            <div className="scroll-x">
              <table>
                <thead><tr><th scope="col">Stakeholder</th><th scope="col">Rolle</th><th scope="col">Einbindung</th></tr></thead>
                <tbody>
                  {STAKEHOLDER.map((s) => (
                    <tr key={s.wer}><th scope="row">{s.wer}</th><td>{s.rolle}</td><td>{s.einbindung}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Section>
    </article>
  )
}
