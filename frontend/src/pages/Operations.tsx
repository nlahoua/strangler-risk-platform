import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { PRODUCTS, appPath } from '../data/products'
import { Badge, CodeBlock, Disclaimer, Kpi, KpiRow, Section } from '../ui'
import { Legend, Meter } from '../charts'
import { bytes, dateTime, dec, duration, int, ms } from '../format'
import { HOSTING_LABEL, Probe, ProcessGroup, deploymentSentence, summarize, useServiceMap } from '../serviceMap'
import { ENTITY, NAVY } from '../theme'
import OpsMetrics from './OpsMetrics'
import './s-strategy.css'

/** Demo of the migration in four steps - the same commands as documented in docker-compose.yml. */
const STEPS: { title: string; cmd: string; text: string }[] = [
  {
    title: 'Ist-Zustand: modularer Monolith',
    cmd: 'docker compose up -d --build --wait',
    text: 'Ein Prozess bedient alle zehn Produkte – so wie der gewachsene Bestand.',
  },
  {
    title: 'Einzelne Produkte herauslösen',
    cmd: 'docker compose up -d --build --wait statement-analytics partner-compliance default-scoring',
    text: 'Statement Analytics, Partner Screening und Default Risk AI laufen im eigenen Container, die Core-Produkte bleiben im Monolithen – das Bild der Ist-Analyse. Ihre eigenständigen Apps sind ab jetzt unter /apps/statement-analytics/, /apps/partner-compliance/ und /apps/default-scoring/ erreichbar; die der Core-Produkte noch nicht.',
  },
  {
    title: 'Zielbild: ein Container je Produkt',
    cmd: 'docker compose --profile services up -d --build --wait',
    text: 'Alle zehn Produkte laufen eigenständig, jedes mit eigener App. Das Gateway leitet um, die Cockpits im Dashboard bleiben unverändert.',
  },
  {
    title: 'Monolith abschalten',
    cmd: 'docker compose stop backend',
    text: 'Alles läuft weiter – Cockpits und alle zehn Apps. Der Nachweis, dass kein Produkt mehr vom Monolithen abhängt.',
  },
  {
    title: 'Eine App ohne Gateway öffnen (nur lokal)',
    cmd: 'docker compose -f docker-compose.yml -f deploy/docker-compose.direct.yml --profile services up -d --wait\ndocker compose stop frontend backend',
    text: 'Jeder Produkt-Container veröffentlicht einen eigenen Port (8101–8110). Selbst ohne Dashboard und Monolith bleibt jede App unter http://localhost:81xx/ bedienbar.',
  },
  {
    title: 'Datenbank eines Produkts ausfallen lassen',
    cmd: 'docker compose stop db-partner-compliance\ndocker compose start db-partner-compliance',
    text: 'Nur Partner Screening meldet „Datenbank nicht erreichbar“ (HTTP 503) – die übrigen neun Produkte laufen weiter. Nach dem Start arbeitet Partner Screening ohne Neustart weiter (ADR-0006).',
  },
]

function ProcessBox({ g }: { g: ProcessGroup }) {
  const { info } = g
  const title = g.monolith ? 'Modularer Monolith' : info.productName
  return (
    <div className={`s-box ${g.monolith ? 's-legacy' : 's-container'} s-ops-proc${g.monolith ? ' is-monolith' : ''}`}>
      <div className="s-box-title">
        {title}
        <span className="s-box-tag">{g.monolith ? `1 Prozess · ${info.productsInProcess.length} Module` : 'eigener Container'}</span>
      </div>
      <div className="s-box-text">
        Instanz <code>{info.instance}</code> · Java {info.javaVersion} · Spring Boot {info.springBoot} · läuft seit {duration(info.uptimeSeconds)}
      </div>
      <div className="s-ops-heap">
        <Meter value={info.heapMaxMb ? info.heapUsedMb / info.heapMaxMb : 0} label={`Heap ${title}`} size="sm" showValue={false} />
        <small>Heap {int(info.heapUsedMb)} von {int(info.heapMaxMb)} MB</small>
      </div>
      {!g.monolith && (
        <p className="s-ops-app"><a href={appPath(info.product)} target="_blank" rel="noopener">Eigenständige App öffnen ↗</a></p>
      )}
      {g.monolith
        ? <p className="s-ops-db is-none">keine eigene Datenbank – Daten im Prozess (Ist)</p>
        : info.database && (
          <p className={`s-ops-db${info.database.status === 'UP' ? '' : ' is-down'}`}>
            <span aria-hidden="true">↳ </span>Datenbank <code>{info.database.container}</code> · {HOSTING_LABEL[info.database.hosting]}
            {' · '}{info.database.status === 'UP' ? (info.database.tls ? 'TLS' : 'erreichbar') : <strong>nicht erreichbar</strong>}
          </p>
        )}
      <ul className="s-ops-served" aria-label={`Produkte, die ${title} gerade beantwortet`}>
        {g.served.map((p) => (
          <li key={p.slug}>
            <Link to={`/${p.slug}`}>{p.name}</Link>
            <span>{p.ms !== null ? ms(p.ms) : '–'}</span>
          </li>
        ))}
      </ul>
      {g.monolith && g.served.length < info.productsInProcess.length && (
        <p className="hint" style={{ margin: '.4rem 0 0' }}>
          Enthält noch alle {info.productsInProcess.length} Module, beantwortet aber nur {g.served.length} – die übrigen hat das Gateway
          bereits an eigene Container übergeben.
        </p>
      )}
    </div>
  )
}

function Unreachable({ probes }: { probes: Probe[] }) {
  if (!probes.length) return null
  return (
    <div className="s-box s-external s-ops-proc">
      <div className="s-box-title">Nicht erreichbar<span className="s-box-tag">{probes.length} {probes.length === 1 ? 'Produkt' : 'Produkte'}</span></div>
      <ul className="s-ops-served">
        {probes.map((p) => <li key={p.slug}><span>{p.name}</span><span>{p.status ? `HTTP ${p.status}` : 'keine Antwort'}</span></li>)}
      </ul>
    </div>
  )
}

/** Section "Datenbanken je Produkt" (ADR-0006): per product the container, hosting class, state, TLS, size, rows. */
function DatabasesSection({ probes, loaded }: { probes: Probe[]; loaded: boolean }) {
  const bySlug = Object.fromEntries(probes.map((p) => [p.slug, p]))
  const dbs = probes.map((p) => p.info?.database).filter((d): d is NonNullable<typeof d> => !!d)
  const up = dbs.filter((d) => d.status === 'UP').length
  const onPrem = dbs.filter((d) => d.hosting === 'ON_PREMISES').length
  const cloud = dbs.filter((d) => d.hosting === 'CLOUD_HOSTING').length
  return (
    <Section id="datenbanken" title="Datenbanken je Produkt"
      intro="Jeder Produkt-Container hat seine eigene PostgreSQL-Datenbank in einem eigenen Netz (1:1). Die Hosting-Klassen On-Premises und Cloud-Hosting sind simuliert: Alle Container laufen lokal in Docker; Cloud-Hosting-Datenbanken nehmen nur verschlüsselte Verbindungen an.">
      <KpiRow label="Datenbanken in Zahlen">
        <Kpi value={loaded ? int(dbs.length) : '–'} label="Produkt-Datenbanken" hint={loaded && dbs.length === 0 ? 'Monolith-Betrieb: keine Datenbank-Container' : 'je eine pro Produkt-Container'} />
        <Kpi value={loaded ? int(onPrem) : '–'} label="On-Premises (simuliert)" hint="Präfix OnPremises_" />
        <Kpi value={loaded ? int(cloud) : '–'} label="Cloud-Hosting (simuliert)" hint="Präfix CloudHosting_ · TLS-Pflicht" />
        <Kpi value={loaded ? `${int(up)} von ${int(dbs.length)}` : '–'} label="erreichbar"
          badge={loaded && dbs.length > 0 ? <Badge tone={up === dbs.length ? 'ok' : 'bad'}>{up === dbs.length ? 'alle erreichbar' : 'Ausfall'}</Badge> : undefined} />
      </KpiRow>
      <div className="scroll-x">
        <table>
          <thead>
            <tr>
              <th scope="col">Datenbank-Container</th><th scope="col">Produkt</th><th scope="col">Hosting</th><th scope="col">Zustand</th>
              <th scope="col">Verbindung</th><th scope="col" className="num">Größe</th><th scope="col" className="num">Zeilen</th>
              <th scope="col" className="num">Ping</th><th scope="col" className="num">Ereignisse</th>
            </tr>
          </thead>
          <tbody>
            {PRODUCTS.map((p) => {
              const info = bySlug[p.slug]?.info
              const db = info?.database
              if (!db) {
                return (
                  <tr key={p.slug}>
                    <th scope="row" style={{ fontWeight: 400 }} className="muted">–</th>
                    <td><Link to={`/${p.slug}`}>{p.name}</Link></td>
                    <td colSpan={7} className="muted">{!loaded ? 'wird abgefragt …' : info ? 'keine eigene Datenbank (Monolith)' : 'nicht erreichbar'}</td>
                  </tr>
                )
              }
              const rows = db.tables.filter((t) => !['activity', 'simulation_state'].includes(t.name)).reduce((a, t) => a + t.rows, 0)
              return (
                <tr key={p.slug}>
                  <th scope="row" style={{ fontWeight: 400 }}><code>{db.container}</code></th>
                  <td><Link to={`/${p.slug}`}>{p.name}</Link></td>
                  <td><Badge tone={db.hosting === 'CLOUD_HOSTING' ? 'info' : 'neutral'}>{HOSTING_LABEL[db.hosting]}</Badge></td>
                  <td><Badge tone={db.status === 'UP' ? 'ok' : 'bad'}>{db.status === 'UP' ? 'erreichbar' : 'nicht erreichbar'}</Badge></td>
                  <td>{db.tls === null ? '–' : db.tls ? `TLS (${db.tlsVersion})` : 'unverschlüsselt, Paar-Netz'}</td>
                  <td className="num">{db.sizeBytes !== null ? bytes(db.sizeBytes) : '–'}</td>
                  <td className="num">{db.status === 'UP' ? int(rows) : '–'}</td>
                  <td className="num">{db.latencyMs !== null ? `${dec(db.latencyMs, 1)} ms` : '–'}</td>
                  <td className="num">{info?.simulation ? int(info.simulation.eventsSinceStart) : '–'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="s-note">
        Zeilen = Fachtabellen ohne Ereignisprotokoll · Ereignisse = simulierte Geschäftsvorfälle seit dem Start des Containers.
        Die Datenbanken veröffentlichen keine Ports; jede hängt nur im Netz <code>db-&lt;produkt&gt;</code> ihres Containers.
        Architekturentscheidung: <Link to="/zielarchitektur#adr-0006">ADR-0006</Link>.
      </p>
    </Section>
  )
}

/** Section "Eigenständige Produkt-Apps" (ADR-0005): per product the state, link to the app and port for direct access. */
function AppsSection({ probes, loaded }: { probes: Probe[]; loaded: boolean }) {
  const bySlug = Object.fromEntries(probes.map((p) => [p.slug, p]))
  const running = probes.filter((p) => p.ok && p.info?.deployment === 'SERVICE').length
  return (
    <Section id="apps" title="Eigenständige Produkt-Apps"
      intro={`Jeder Produkt-Container liefert neben seiner REST-API eine eigene Oberfläche aus. ${loaded ? `${int(running)} von ${int(PRODUCTS.length)} Apps laufen gerade.` : ''} Eine App gibt es nur, solange ihr Container läuft – sonst zeigt das Gateway einen Hinweis.`}>
      <div className="scroll-x">
        <table>
          <thead>
            <tr>
              <th scope="col">Produkt-App</th><th scope="col">Zustand</th><th scope="col">Über das Gateway</th>
              <th scope="col">Direktzugriff</th>
            </tr>
          </thead>
          <tbody>
            {PRODUCTS.map((p) => {
              const probe = bySlug[p.slug]
              const own = probe?.ok && probe.info?.deployment === 'SERVICE'
              return (
                <tr key={p.slug}>
                  <th scope="row" style={{ fontWeight: 400 }}><strong>{p.name}</strong><br /><small className="muted">{p.app.subtitle}</small></th>
                  <td>
                    {!loaded || !probe ? <span className="muted">wird abgefragt …</span>
                      : own ? <><Badge tone="ok">läuft</Badge> <small className="muted">Instanz <code>{probe.info?.instance}</code></small></>
                        : probe.ok ? <Badge tone="neutral">nicht gestartet – API im Monolithen</Badge>
                          : <Badge tone="bad">nicht erreichbar</Badge>}
                  </td>
                  <td><a href={appPath(p.slug)} target="_blank" rel="noopener">{appPath(p.slug)} ↗</a></td>
                  <td><code>localhost:{p.app.port}</code></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="s-note">
        Die App öffnet sich in einem neuen Tab mit eigenem Rahmen, vier Bildschirmen und der Anzeige, welcher Container sie bedient.
        Der Direktzugriff über die Ports 8101–8110 braucht das Overlay <code>deploy/docker-compose.direct.yml</code> und ist nur für die
        lokale Vorführung gedacht. Architekturentscheidung: <Link to="/zielarchitektur#adr-0005">ADR-0005</Link>.
      </p>
    </Section>
  )
}

export default function Operations() {
  const map = useServiceMap(5000)
  const { hash } = useLocation()
  // Jump mark #apps (sidebar, overview, apps): scroll there once the page has been built
  useEffect(() => {
    if (!hash) return
    const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }), 50)
    return () => window.clearTimeout(t)
  }, [hash])
  const s = summarize(map.probes)
  const loaded = map.updatedAt !== null
  const monolith = s.processes.find((g) => g.monolith)
  const services = s.processes.filter((g) => !g.monolith)
  const rows = [...map.probes].sort((a, b) => a.name.localeCompare(b.name, 'de'))

  return (
    <article className="page">
      <p className="kicker">Technologie-Steuerung · Plattform-Betrieb</p>
      <h1>{loaded ? deploymentSentence(s) : 'Monolith und Container – live aus dieser Installation'}</h1>
      <p className="lead">
        Das Dashboard fragt jedes Produkt über das API-Gateway nach dem Prozess, der es bedient. Nginx leitet{' '}
        <code>/api/&lt;produkt&gt;</code> an den Container des Produkts, wenn er läuft, sonst an den Monolithen. So lässt sich die
        Migration nach dem Strangler-Prinzip live vorführen, ohne dass sich die Oberfläche ändert.
      </p>
      <Disclaimer text="Messwerte stammen aus den laufenden Containern dieser Installation (Demonstrator mit synthetischen Fachdaten); Antwortzeiten misst der Browser" />

      <KpiRow label="Betrieb in Zahlen">
        <Kpi value={loaded ? int(s.processes.length) : '–'} label={s.processes.length === 1 ? 'laufender Prozess' : 'laufende Prozesse'}
          hint={loaded ? `für ${s.reachable} von ${s.total} Produkten` : 'Abfrage läuft …'} />
        <Kpi value={loaded ? int(s.inMonolith) : '–'} label="Produkte im Monolithen" />
        <Kpi value={loaded ? int(s.inContainers) : '–'} label="Produkte im eigenen Container" />
        <Kpi value={s.medianMs !== null ? ms(s.medianMs) : '–'} label="Antwortzeit (Median)" hint="über alle Produkte, alle 5 s neu gemessen" />
      </KpiRow>

      <Section title="Service-Landkarte" intro={`Stand ${map.updatedAt ? dateTime(new Date(map.updatedAt).toISOString()) : '–'} · aktualisiert sich alle 5 Sekunden, solange dieser Tab sichtbar ist.`}>
        <div className="card">
          <div className="s-box s-platform">
            <div className="s-box-title">API-Gateway (Nginx) · Dashboard<span className="s-box-tag">einziger Zugang von außen</span></div>
            <div className="s-box-text">Liefert diese Oberfläche aus und leitet jede API-Anfrage nach Produktpfad weiter – an den Produkt-Container oder an den Monolithen.</div>
          </div>
          <div className="s-arrow" aria-hidden="true" />
          {!loaded && <p className="hint">Abfrage der zehn Produkte läuft …</p>}
          {monolith && <ProcessBox g={monolith} />}
          {services.length > 0 && (
            <div className="s-ops-grid" style={{ marginTop: monolith ? '.75rem' : 0 }}>
              {services.map((g) => <ProcessBox key={g.instance} g={g} />)}
            </div>
          )}
          {s.unreachable.length > 0 && <div style={{ marginTop: '.75rem' }}><Unreachable probes={s.unreachable} /></div>}
          <div style={{ marginTop: '.9rem' }}>
            <Legend items={[
              { label: 'Modularer Monolith (Ist)', color: ENTITY.legacy },
              { label: 'Eigener Container je Produkt (Ziel)', color: ENTITY.container },
              { label: 'Gateway', color: NAVY },
            ]} />
          </div>
        </div>
      </Section>

      <Section title="Produkte und Prozesse" intro="Gleiche Instanz-Kennung heißt: derselbe Prozess beantwortet diese Produkte.">
        <div className="scroll-x">
          <table>
            <thead>
              <tr>
                <th scope="col">Produkt</th><th scope="col">Betrieb</th><th scope="col">Instanz</th>
                <th scope="col" className="num">Antwortzeit</th><th scope="col" className="num">Laufzeit</th><th scope="col" className="num">Endpunkte im Prozess</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.slug}>
                  <th scope="row"><Link to={`/${p.slug}`}>{p.name}</Link></th>
                  <td>
                    {!p.ok || !p.info ? <Badge tone="bad">nicht erreichbar</Badge>
                      : p.info.productsInProcess.length > 1 ? <Badge tone="warn">Monolith</Badge> : <Badge tone="info">eigener Container</Badge>}
                  </td>
                  <td><code>{p.info?.instance ?? '–'}</code></td>
                  <td className="num">{p.ms !== null ? ms(p.ms) : '–'}</td>
                  <td className="num">{p.info ? duration(p.info.uptimeSeconds) : '–'}</td>
                  <td className="num">{p.info ? int(p.info.endpointsInProcess) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <AppsSection probes={map.probes} loaded={loaded} />

      <DatabasesSection probes={map.probes} loaded={loaded} />

      <OpsMetrics />

      <Section title="Vorführen: vom Monolithen zum Zielbild"
        intro="Jeder Schritt ist ein Befehl im Projektordner. Diese Seite zeigt die Wirkung nach wenigen Sekunden – ohne Neustart von Gateway oder Oberfläche.">
        <ol className="s-ops-steps">
          {STEPS.map((st) => (
            <li key={st.title} className="card">
              <p className="s-card-title">{st.title}</p>
              <p style={{ margin: '0 0 .5rem', color: 'var(--ink-2)' }}>{st.text}</p>
              <CodeBlock code={st.cmd} lang="shell" />
            </li>
          ))}
        </ol>
        <p className="s-note">
          Zurück zum Ist-Zustand: <code>docker compose --profile services down</code>, danach Schritt 1. Das ist das
          Strangler-Fig-Prinzip aus <Link to="/zielarchitektur#adr-0001">ADR-0001</Link> im Kleinen: Der Monolith bleibt lauffähig,
          bis das letzte Produkt übernommen hat.
        </p>
      </Section>

      <Section title="Netz und Betrieb" intro="Zwei Docker-Netze trennen den Zugang von außen von den Produkt-Prozessen; dazu je Produkt ein eigenes Netz zur Datenbank.">
        <div className="grid-2">
          <div className="card">
            <p className="s-card-title">Netz „edge“</p>
            <p style={{ margin: 0, color: 'var(--ink-2)' }}>
              Nur das Gateway (Nginx) hängt hier und veröffentlicht einen Port. Auf dem Live-Server übernimmt Caddy davor HTTPS.
            </p>
          </div>
          <div className="card">
            <p className="s-card-title">Netz „backend“ (intern)</p>
            <p style={{ margin: 0, color: 'var(--ink-2)' }}>
              Monolith und Produkt-Container sind nur über das Gateway erreichbar und haben keinen Internetzugang. Jeder Container
              läuft als Nicht-Root-Benutzer mit Speichergrenze (Monolith 512 MB, Produkt-Container je 320 MB). Ausnahme ist das
              Overlay für den Direktzugriff auf die Apps: Es hängt die Produkt-Container zusätzlich in ein Netz mit veröffentlichten
              Ports – nur für die lokale Vorführung.
            </p>
          </div>
        </div>
        <p className="s-note">
          Gleicher Code, zwei Betriebsformen: Jedes Produkt ist ein eigenes Maven-Modul. Der Monolith bindet alle zehn Module ein,
          ein Produkt-Container genau eines – welche Produkte ein Prozess bedient, bestimmt allein der Klassenpfad.
        </p>
      </Section>
    </article>
  )
}
