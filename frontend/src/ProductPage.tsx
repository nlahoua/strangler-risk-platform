import { ReactNode } from 'react'
import { useApi } from './api'
import { Link } from 'react-router-dom'
import { CATEGORIES, Modul, WAVES, modulesOf, redShareByCategory, useResults, waveClass } from './baseline'
import { AmpelMini, BarList, ChartCard, LineChart, Meter } from './charts'
import { Disclaimer, Loading } from './components'
import { TONE_WORD, quoteTone, useCompliance } from './compliance'
import { Product, appPath, productBySlug } from './data/products'
import { duration, int, pct, pct1, word } from './format'
import type { ServiceInfo } from './serviceMap'
import { ENTITY } from './theme'
import { Badge, Column, DataTable, Section } from './ui'
import './pages/legal.css'

/**
 * Shared frame of all ten product pages:
 *   <ProductPage slug="integration-hub">{business content}</ProductPage>
 * Renders the kicker "Produkt-Cockpit · Segment", h1 (product name), lead (purpose), benefit, a note on the data,
 * then children and, below them, automatically the section "Technologie & Migration" from the as-is analysis.
 */
export default function ProductPage({ slug, children }: { slug: string; children?: ReactNode }) {
  const product = productBySlug(slug)
  if (!product) return <article className="page"><p className="hint">Unbekanntes Produkt „{slug}".</p></article>
  return (
    <article className="page product-page">
      <p className="kicker">Produkt-Cockpit · {product.segment}</p>
      <h1>{product.name}</h1>
      <p className="lead">{product.aufgabe}</p>
      <p className="product-benefit"><strong>Nutzen:</strong> {product.nutzen} <span className="muted">· Zielkunden: {product.zielkunden}</span></p>
      <AppLaunch product={product} />
      <RegulatorikSchild slug={product.slug} />
      <Disclaimer text="Synthetische Demo-Daten aus der Mock-REST-API. Genannte Auskunfteien und Versicherer sind öffentlich bekannte Integrationspartner; alle Unternehmen, Beträge und Kennzahlen sind frei erfunden" />
      {children}
      <TechPanel productId={product.id} />
    </article>
  )
}

/**
 * Action "Als eigenständige App öffnen" (ADR-0005) with live state: if the product runs in its own container, its app
 * is available under /apps/<product>/. A normal link (new tab) - a router link would stay inside the dashboard.
 */
function AppLaunch({ product }: { product: Product }) {
  const info = useApi<ServiceInfo>(`${product.apiBase}/service-info`, { refreshMs: 10000 })
  const d = info.data
  const own = d?.deployment === 'SERVICE' && !info.error
  return (
    <div className="product-app">
      <a className="btn" href={appPath(product.slug)} target="_blank" rel="noopener">Als eigenständige App öffnen ↗</a>
      <span className="hint" role="status">
        {!d && !info.error ? 'Zustand wird abgefragt …'
          : own ? <>läuft im eigenen Container (Instanz <code>{d.instance}</code>, seit {duration(d.uptimeSeconds)})</>
            : d && !info.error ? 'derzeit im Monolithen – App nicht gestartet'
              : 'Backend nicht erreichbar'}
      </span>
    </div>
  )
}

/**
 * Regulation badge (Legals area) for product and database containers: implementation level L01, number of regulations
 * and open requirements on the reference date. Only in the dashboard frame - the standalone apps do not contain
 * compliance.json.
 */
function RegulatorikSchild({ slug }: { slug: string }) {
  const { data } = useCompliance()
  if (!data) return null
  const ist = data.szenarien[0]
  const p = ist.produkte[slug]
  const info = data.produkte.find((x) => x.slug === slug)
  if (!p || !info) return null
  const tone = p.l03 ? 'bad' : quoteTone(p.l01)
  return (
    <p className="l-shield">
      <Badge tone={tone}>{p.l03 ? 'überfällig' : `Ampel ${TONE_WORD[tone]}`}</Badge>
      <span>
        <strong>Regulatorik (Container &amp; DB):</strong> L01 {p.l01 === null ? '–' : pct(p.l01)} · {int(p.regelwerke)} Regelwerke ·{' '}
        {int(p.offene)} offene Anforderung{p.offene === 1 ? '' : 'en'}{p.l03 ? `, davon ${int(p.l03)} überfällig` : ''} ·{' '}
        Datenbank <code>{info.db_container}</code> ({info.tls ? 'Cloud-Hosting, TLS' : 'On-Premises, ohne TLS'})
      </span>
      <span>
        <Link to={`/regulatorik-radar?produkt=${slug}`}>Regulatorik-Radar</Link> ·{' '}
        <Link to={`/regulatorik-umsetzung?produkt=${slug}#luecken`}>Lücken &amp; Umsetzungsstand</Link>
      </span>
    </p>
  )
}

const BETRIEB_PHRASE: Record<string, string> = {
  'On-Prem · Monolith': 'im On-Prem-Monolithen',
  'On-Prem · Middleware': 'auf On-Prem-Middleware',
  'Hosting · VM, mandantenfähig': 'im mandantenfähigen VM-Hosting',
  'Container · Kubernetes': 'containerisiert auf Kubernetes',
}
const betriebPhrase = (b: string) => BETRIEB_PHRASE[b] ?? `im Betriebsmodell „${b}"`

/** One sentence on the product's technological state, computed from the modules of the as-is analysis. */
function finding(mods: Modul[], total: number): string {
  const n = mods.length
  const legacy = mods.filter((m) => m.legacy)
  const top = mods[0]
  const all = n === 2 ? 'Beide Module' : `Alle ${word(n)} Module`
  const topText = `„${top.name}" (${pct(top.handlungsdruck)}${top.rang <= 3 ? `, Rang ${top.rang} von ${total} Modulen` : ''})`
  if (legacy.length === 0) {
    return `${all} laufen bereits ${betriebPhrase(top.betrieb)} – das Produkt liegt bereits im Zielkorridor; hier geht es um Stabilisieren statt Migrieren. Den höchsten Handlungsdruck hat ${topText}.`
  }
  const betriebe = [...new Set(legacy.map((m) => m.betrieb))]
  const where = betriebe.map(betriebPhrase).join(' bzw. ')
  const head = legacy.length === n ? `${all} laufen ${where}` : `${word(legacy.length, true)} der ${word(n)} Module laufen noch ${where}`
  return `${head}; den höchsten Handlungsdruck hat ${topText}.`
}

/** Section "Technologie & Migration" for one product (product ID "P01" ... "P10") from baseline_results.json. */
export function TechPanel({ productId }: { productId: string }) {
  const { data, error } = useResults()
  if (!data) {
    return (
      <Section title="Technologie & Migration">
        <Loading error={error} />
      </Section>
    )
  }
  const mods = modulesOf(data, productId)
  if (!mods.length) return null
  const isLegacy = mods.some((m) => m.legacy)
  const share = redShareByCategory(mods)
  const portfolio = Object.fromEntries(data.kategorien.map((k) => [k.kategorie, k.anteile.ROT]))
  const diffs = CATEGORIES.map((c) => ({ c, d: share[c] - (portfolio[c] ?? 0) })).sort((a, b) => b.d - a.d)
  const worst = diffs[0]
  const productName = mods[0].produkt
  // History of the product with its own noise band (mean ± 2σ of its baseline weeks): a change only counts as a
  // finding once it leaves this band - small products fluctuate more than the portfolio.
  const wochen = data.verlauf.wochen.map((w) => `KW ${w}`)
  const pv = data.verlauf.produkte[mods[0].produkt_id]
  const reihe = pv.rot
  const rb = pv.rauschen
  const jetzt = reihe[reihe.length - 1] ?? 0
  const ausserhalb = jetzt < rb.unten || jetzt > rb.oben
  const basis = data.verlauf.basis_wochen
  const verlaufTitel = ausserhalb
    ? `Der Rot-Anteil von ${productName} verlässt mit ${pct(jetzt)} sein Rauschband (${pct1(rb.unten)}–${pct1(rb.oben)}) – ${jetzt > rb.oben ? 'ein Warnsignal' : 'ein messbarer Fortschritt'}`
    : rb.sd === 0
      ? `Der Rot-Anteil von ${productName} ist über ${wochen.length} Wochen unverändert bei ${pct(jetzt)}`
      : `Der Rot-Anteil von ${productName} ist stabil: ${pct(jetzt)} liegen im eigenen Rauschband von ${pct1(rb.unten)} bis ${pct1(rb.oben)}`

  const chartTitle = worst.d > 0.02
    ? `„${worst.c}" liegt mit ${pct(share[worst.c])} Rot-Anteil am deutlichsten über dem Portfolio (${pct(portfolio[worst.c])})`
    : diffs.every((x) => share[x.c] <= (portfolio[x.c] ?? 0) + 0.005)
      ? 'In allen fünf Dimensionen unter dem Portfolio-Durchschnitt'
      : 'Rot-Anteil in allen Dimensionen auf Portfolio-Niveau'
  const columns: Column<Modul>[] = [
    { key: 'modul', header: 'Modul', width: '12rem', render: (m) =><><strong>{m.name}</strong><br /><small className="muted">{m.id} · {m.team}</small></> },
    { key: 'betrieb', header: 'Betrieb', width: '8rem', render: (m) => m.betrieb },
    { key: 'stack', header: 'Stack Ist → Ziel', render: (m) => <span className="stack-cell">{m.stack_ist}<span className="arrow" aria-label="wird zu"> → </span>{m.stack_ziel}</span> },
    { key: 'ampel', header: 'Ampel (24 KPIs)', label: 'Ampel', render: (m) => <AmpelMini red={m.ROT} yellow={m.GELB} green={m['GRÜN']} label={m.name} /> },
    { key: 'hd', header: 'Handlungsdruck', render: (m) => <Meter value={m.handlungsdruck} label={`Handlungsdruck ${m.name}`} size="sm" thresholds={[{ value: 0.33 }, { value: 0.66 }]} /> },
    { key: 'welle', header: 'Welle', render: (m) => <span className={waveClass(m.welle)}>{m.welle}</span> },
  ]
  const byWave = WAVES.map((w) => ({ w, mods: mods.filter((m) => m.welle === w) })).filter((x) => x.mods.length)

  return (
    <Section title="Technologie & Migration" id="technologie" intro={finding(mods, data.module.length)}>
      <div className="card">
        <DataTable columns={columns} rows={mods} rowKey={(m) => m.id} />
        <p className="hint table-note">
          Ampel = Anzahl der 24 KPIs je Status zum Stichtag KW {data.meta.stichtag_kw} · Handlungsdruck = (2 × Rot + Gelb) / (2 × 24); Marken bei 33 % und 66 % trennen gering, mittel und hoch.
        </p>
      </div>
      <div className="grid-2">
        <ChartCard
          title={chartTitle}
          subtitle={`Anteil roter KPI-Messungen je Dimension · Balken = ${productName}, Marke = Portfolio-Durchschnitt (${data.meta.module} Module)`}
          source={`Quelle: Ist-Analyse, Stichtag KW ${data.meta.stichtag_kw}/2026 (synthetische Messdaten)`}
          table={{
            head: ['Dimension', productName, 'Portfolio'],
            rows: CATEGORIES.map((c) => [c, pct(share[c]), pct(portfolio[c] ?? 0)]),
          }}>
          <BarList
            ariaLabel={`Rot-Anteil je Dimension, ${productName} gegenüber Portfolio: ${CATEGORIES.map((c) => `${c} ${pct(share[c])} (Portfolio ${pct(portfolio[c] ?? 0)})`).join(', ')}`}
            items={CATEGORIES.map((c) => ({ label: c, value: share[c], marker: portfolio[c] ?? 0 }))}
            format={pct} max={1} color={isLegacy ? ENTITY.legacy : ENTITY.container}
            valueLabel={`${productName} (${isLegacy ? 'Legacy' : 'Container'})`} markerLabel="Portfolio-Durchschnitt" />
        </ChartCard>
        <ChartCard
          title={verlaufTitel}
          subtitle={`Anteil roter KPI-Messungen je Woche · ${productName} gegenüber dem Portfolio`}
          source={<>Rauschband = Mittelwert ± 2 Standardabweichungen des Produkts über die Baseline KW {basis[0]}–{basis[basis.length - 1]};
            Veränderungen darin sind Messrauschen. Alle Sichten: <Link to="/kpi-verlauf">KPI-Verlauf</Link>.</>}
          table={{ head: ['Woche', productName, 'Portfolio'], rows: wochen.map((w, i) => [w, pct(reihe[i]), pct(data.verlauf.gesamt[i])]) }}>
          <LineChart x={wochen} format={pct} yMin={0} height={200} markers="end" endLabels={false}
            ariaLabel={`Rot-Anteil ${productName} und Portfolio je Woche, Rauschband ${pct1(rb.unten)} bis ${pct1(rb.oben)}`}
            bands={rb.sd > 0 ? [{ key: 'band', label: `Rauschband ${productName}`, color: isLegacy ? ENTITY.legacy : ENTITY.container,
              lower: wochen.map(() => rb.unten), upper: wochen.map(() => rb.oben) }] : []}
            series={[
              { key: 'produkt', label: productName, color: isLegacy ? ENTITY.legacy : ENTITY.container, values: reihe },
              { key: 'portfolio', label: 'Portfolio', color: ENTITY.total, values: data.verlauf.gesamt, dashed: true },
            ]} />
        </ChartCard>
      </div>

      <div className="grid-2">
        <div className="card">
          <h3 className="chart-title">Im Migrationspfad</h3>
          <ul className="wave-list">
            {byWave.map(({ w, mods: ms }) => (
              <li key={w}>
                <span className={waveClass(w)}>{w}</span>
                <span>{ms.length > 3 ? `${word(ms.length, true)} Module, u. a. ${ms.slice(0, 2).map((m) => m.name).join(', ')}` : ms.map((m) => m.name).join(', ')}</span>
              </li>
            ))}
          </ul>
          <p className="hint">
            {isLegacy
              ? 'Die Welle ergibt sich aus Handlungsdruck und Geschäftskritikalität; migriert wird schrittweise nach dem Strangler-Fig-Muster (Annahme).'
              : 'Containerisierte Produkte sind Referenz für den Zielbetrieb: Ihre Messwerte definieren das Ziel-Niveau der Migration.'}
          </p>
          <div className="actions compact">
            <Link className="btn" to="/ist-analyse">Zur Ist-Analyse</Link>
            <Link className="btn" to="/roadmap">Roadmap &amp; Budget</Link>
          </div>
        </div>
      </div>
    </Section>
  )
}
