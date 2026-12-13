import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { BLIPS, Blip, KRITERIEN, PFAD, QUADRANTS, QuadrantId, RINGS, RingId } from '../data/radar'
import { Badge, Disclaimer, Kpi, KpiRow, Section } from '../ui'
import RadarPlot, { RadarItem } from '../components/RadarPlot'
import { SERIES, onFill } from '../theme'
import { int, word } from '../format'
import './s-strategy.css'

/** Quadrant colors in the fixed categorical order (blue, orange, violet, teal). */
const QCOLOR: Record<QuadrantId, string> = {
  sprachen: SERIES[0], plattform: SERIES[1], daten: SERIES[2], methoden: SERIES[3],
}
const QSHORT: Record<QuadrantId, string> = { sprachen: 'Sprachen', plattform: 'Plattform', daten: 'Daten & KI', methoden: 'Methoden' }
const ringLabel = (id: RingId) => RINGS.find((r) => r.id === id)!.label
const quadLabel = (id: QuadrantId) => QUADRANTS.find((q) => q.id === id)!.label
const RADAR_QUADRANTS = QUADRANTS.map((q) => ({ id: q.id, label: q.label, short: QSHORT[q.id], color: QCOLOR[q.id] }))
const RADAR_RINGS = RINGS.map((r) => ({ id: r.id, label: r.label }))
const RING_RADII = [0.42, 0.64, 0.83, 1]
const isQuadrant = (v: string | null): v is QuadrantId => QUADRANTS.some((q) => q.id === v)
const isRing = (v: string | null): v is RingId => RINGS.some((r) => r.id === v)

/** Entries with at least one shared reference (ADR, KPI, product, page, regulation). */
const related = (blip: Blip) => {
  const refs = new Set(blip.bezug.map((r) => r.label))
  return BLIPS.filter((b) => b.nr !== blip.nr && b.bezug.some((r) => refs.has(r.label)))
}

function Detail({ blip, onPick }: { blip: Blip; onPick: (nr: number) => void }) {
  const color = QCOLOR[blip.quadrant]
  const rel = related(blip)
  return (
    <>
      <div className="s-detail-head">
        <span className="s-detail-num" style={{ background: color, color: onFill(color) }} aria-hidden="true">{blip.nr}</span>
        <div>
          <h3>{blip.name}</h3>
          <div className="s-detail-meta">
            <Badge tone="info">Ring: {ringLabel(blip.ring)}</Badge>
            <Badge tone="neutral">{quadLabel(blip.quadrant)}</Badge>
            {blip.annahme && <Badge tone="warn" title="Die Einstufung setzt eine Annahme über die Ausgangslage voraus.">Annahme – intern zu prüfen</Badge>}
          </div>
        </div>
      </div>
      <dl>
        <dt>Begründung</dt>
        <dd>{blip.begruendung}</dd>
        <dt>Nächster Schritt</dt>
        <dd>{blip.naechsterSchritt}</dd>
        <dt>Bezug</dt>
        <dd className="s-refs">
          {blip.bezug.map((r) => (r.to
            ? <Link key={r.label} className="s-ref" to={r.to}>{r.label}</Link>
            : <span key={r.label} className="s-ref">{r.label}</span>))}
        </dd>
        {rel.length > 0 && (
          <>
            <dt>Verwandt über denselben Bezug</dt>
            <dd>
              <ul className="s-related">
                {rel.map((b) => {
                  const c = QCOLOR[b.quadrant]
                  return (
                    <li key={b.nr}>
                      <button type="button" className="s-blip-btn" onClick={() => onPick(b.nr)}>
                        <span className="s-num" style={{ background: c, color: onFill(c) }} aria-hidden="true">{b.nr}</span>
                        <span>{b.name}</span>
                        <small>{ringLabel(b.ring)}</small>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </dd>
          </>
        )}
      </dl>
    </>
  )
}

export default function TechRadar() {
  const [params, setParams] = useSearchParams()
  const fromUrl = Number(params.get('nr'))
  const selected = BLIPS.some((b) => b.nr === fromUrl) ? fromUrl : 1
  const qp = params.get('quadrant'), rp = params.get('ring')
  const qf: QuadrantId | null = isQuadrant(qp) ? qp : null
  const rf: RingId | null = isRing(rp) ? rp : null
  const [hover, setHover] = useState<number | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  /** Filters and selection live in the URL - shareable and linkable, e.g. ?quadrant=daten&ring=einsetzen&nr=19. */
  const setParam = (key: string, value: string | null) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (value === null) n.delete(key); else n.set(key, value)
    return n
  }, { replace: true })

  const isVisible = (b: Blip) => (!qf || b.quadrant === qf) && (!rf || b.ring === rf)
  const shown = BLIPS.find((b) => b.nr === (hover ?? selected)) ?? BLIPS[0]
  const visibleCount = BLIPS.filter(isVisible).length

  const select = (nr: number, scroll = false) => {
    setHover(null)
    setParam('nr', String(nr))
    if (scroll) {
      const el = detailRef.current
      if (el && el.getBoundingClientRect().top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  const items: RadarItem[] = useMemo(() => BLIPS.map((b) => ({
    nr: b.nr, quadrant: b.quadrant, ring: b.ring, color: QCOLOR[b.quadrant],
    title: `${b.nr} · ${b.name} (${ringLabel(b.ring)})`,
    ariaLabel: `${b.nr} ${b.name}: Ring ${ringLabel(b.ring)}, Quadrant ${quadLabel(b.quadrant)}`,
  })), [])
  const byRing = (id: RingId) => BLIPS.filter((b) => b.ring === id)
  const counts = RINGS.map((r) => `${byRing(r.id).length} ${r.label}`).join(', ')

  return (
    <article className="page">
      <p className="kicker">Technologie-Steuerung · Technologie-Radar</p>
      <h1>Container, Java 21 und erklärbare KI sind gesetzt – GWT, manuelle Deployments und Black-Box-Modelle laufen aus</h1>
      <p className="lead">
        Technologie wirkt erst, wenn sie bewertet, entschieden und im Team verankert ist. Das Radar ordnet {BLIPS.length}{' '}
        Technologien in vier Ringe ein; jede Einstufung nennt Begründung, nächsten Schritt und den Bezug zu
        Entscheidungsvorlage, Kennzahl, Produkt oder Regelwerk im <Link to="/regulatorik-radar">Regulatorik-Radar</Link>.
      </p>
      <Disclaimer text="Diskussionsvorschlag auf Basis öffentlich bekannter Informationen. Einstufungen und Annahmen sind Ausgangspunkt für die Architektenrunde, keine Bewertung interner Entscheidungen" />

      <KpiRow label="Einträge je Ring">
        {RINGS.map((r) => <Kpi key={r.id} value={int(byRing(r.id).length)} label={`${r.label} (${r.en})`} />)}
      </KpiRow>

      <div className="s-radar-layout">
        <section className="card s-radar-card" aria-label="Radar">
          <div className="s-filters" role="group" aria-label="Nach Quadrant filtern">
            <span className="s-filters-label">Quadrant</span>
            <button type="button" className="s-chip" aria-pressed={qf === null} onClick={() => setParam('quadrant', null)}>Alle</button>
            {QUADRANTS.map((q) => (
              <button key={q.id} type="button" className="s-chip" aria-pressed={qf === q.id} onClick={() => setParam('quadrant', qf === q.id ? null : q.id)}>
                <i style={{ background: QCOLOR[q.id] }} aria-hidden="true" />{q.label}
              </button>
            ))}
          </div>
          <div className="s-filters" role="group" aria-label="Nach Ring filtern">
            <span className="s-filters-label">Ring</span>
            <button type="button" className="s-chip" aria-pressed={rf === null} onClick={() => setParam('ring', null)}>Alle</button>
            {RINGS.map((r) => (
              <button key={r.id} type="button" className="s-chip" aria-pressed={rf === r.id} onClick={() => setParam('ring', rf === r.id ? null : r.id)}>{r.label}</button>
            ))}
          </div>
          <RadarPlot items={items} quadrants={RADAR_QUADRANTS} rings={RADAR_RINGS} ringRadii={RING_RADII}
            active={shown.nr} isVisible={(nr) => isVisible(BLIPS.find((b) => b.nr === nr)!)}
            onHover={setHover} onSelect={(nr) => select(nr, true)}
            ariaLabel={`Technologie-Radar mit ${BLIPS.length} Einträgen in vier Quadranten: ${counts}. Jeder Punkt ist per Tabulator erreichbar; die Liste unter der Grafik enthält alle Einträge.`} />
          <p className="hint s-radar-hint">
            {visibleCount === BLIPS.length
              ? 'Punkt antippen, überfahren oder per Tabulator und Eingabetaste wählen. Lage = Ring, Farbe = Quadrant.'
              : `${word(visibleCount, true)} von ${BLIPS.length} Einträgen entsprechen dem Filter.`}
          </p>
        </section>

        <aside className="card s-detail" ref={detailRef} aria-live="polite">
          <Detail blip={shown} onPick={(nr) => select(nr)} />
        </aside>
      </div>

      <Section title={`Alle ${BLIPS.length} Einträge nach Ring`} intro="Auswahl zeigt die Einordnung im Radar und die Details oben.">
        <div className="s-ringlist">
          {RINGS.map((r) => (
            <section key={r.id} aria-label={r.label}>
              <h3>{r.label}</h3>
              <p className="s-ring-rule">{r.regel}</p>
              <ul>
                {byRing(r.id).map((b) => {
                  const color = QCOLOR[b.quadrant]
                  return (
                    <li key={b.nr}>
                      <button type="button"
                        className={`s-blip-btn${b.nr === selected ? ' is-active' : ''}${isVisible(b) ? '' : ' is-dim'}`}
                        aria-pressed={b.nr === selected}
                        onClick={() => select(b.nr, true)} onMouseEnter={() => setHover(b.nr)} onMouseLeave={() => setHover(null)}>
                        <span className="s-num" style={{ background: color, color: onFill(color) }} aria-hidden="true">{b.nr}</span>
                        <span>{b.name}{b.annahme ? ' *' : ''}</span>
                        <small>{QSHORT[b.quadrant]}</small>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
        <p className="hint">* Einstufung setzt eine Annahme über die Ausgangslage voraus, die intern zu prüfen ist.</p>
      </Section>

      <Section title="So wird bewertet" intro="Vier Kriterien für jede Technologie – und ein fester Weg vom Vorschlag zum Standard.">
        <div className="s-grid-4">
          {KRITERIEN.map((k) => (
            <div key={k.titel} className="card">
              <p className="s-card-title">{k.titel}</p>
              <p className="hint" style={{ margin: 0 }}>{k.frage}</p>
            </div>
          ))}
        </div>
        <ol className="flow s-flow" aria-label="Weg vom Vorschlag zum Standard">
          {PFAD.map((p) => <li key={p.schritt}><strong>{p.schritt}</strong><span>{p.text}</span></li>)}
        </ol>
        <p className="s-note">
          Ein Ringwechsel wird in der Architektenrunde entschieden und als Entscheidungsvorlage (ADR) dokumentiert –
          siehe <Link to="/zielarchitektur">Zielarchitektur &amp; Entscheidungen</Link>. Was „Erproben“ heißt, zeigt die{' '}
          <Link to="/roadmap">Roadmap</Link>: Pilot mit Messwert, dann Entscheidung. Welche Regelwerke eine Technologie
          verlangt oder erleichtert, zeigt der <Link to="/regulatorik-radar">Regulatorik-Radar</Link>.
        </p>
      </Section>
    </article>
  )
}
