import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import RadarPlot, { RadarItem } from '../components/RadarPlot'
import LiveAbgleich, { LiveBadge } from '../components/LiveAbgleich'
import { Legend } from '../charts'
import { Disclaimer, Loading } from '../components'
import {
  ANF_LABEL, ANF_TONE, BETROFFENHEIT_LABEL, BetroffenheitId, Compliance, QuadrantId, RING_LABEL, Regelwerk,
  SCHICHT_LABEL, STATUS_LABEL, STATUS_ORDER, STATUS_TONE, SchichtId, StatusId, Szenario, TONE_WORD, daysBetween, dateDe,
  parseScenario, quoteTone, relDays, scenarioOf, useCompliance,
} from '../compliance'
import { BLIPS } from '../data/radar'
import { LiveSummary, liveChecks } from '../legalLive'
import { useNetworkLive } from '../networkLive'
import { NAVY, TONE_COLOR, Tone, onFill } from '../theme'
import { int, pct, word } from '../format'
import { Badge, Kpi, KpiRow, Section } from '../ui'
import './s-strategy.css'
import './legal.css'

/**
 * "Regulatorik-Radar" page (Legals area): 19 regulations for the containers of this Docker stack. Ring = due date on
 * the reference date, quadrant = topic area, color = status (always also as text), arc = implementation level L01.
 * Filters, selection and reference-date preview live in the URL
 * (?quadrant=...&status=...&betroffenheit=...&produkt=...&schicht=...&stichtag=+6m&nr=1).
 * Data: compliance.json (Excel chain); live check through the gateway like the "Netzwerk" page.
 */

/** Rings of the regulatory radar: "Gilt" gets more room because the preview shows up to four entries per quadrant
 * there - at a width of 520 px they then fit into two rows without emergency compaction. */
const RING_RADII = [0.54, 0.72, 0.87, 1]
const statusColor = (s: StatusId) => TONE_COLOR[STATUS_TONE[s]]
const pufferTone = (p: number | null): Tone => (p === null ? 'neutral' : p >= 30 ? 'ok' : p >= 0 ? 'warn' : 'bad')

/** "DORA und CRA" or "14 Regelwerke" */
const namen = (xs: Regelwerk[]) => (xs.length <= 2 ? xs.map((r) => r.kurzname).join(' und ') : `${xs.length} Regelwerke`)

function headline(d: Compliance, sc: Szenario): string {
  const by = (s: StatusId) => d.regelwerke.filter((r) => sc.regelwerke[r.nr].status === s)
  const ue = by('ueberfaellig'), ge = by('gefaehrdet')
  const head = `${sc.ringe.gilt} von ${d.regelwerke.length} Regelwerken gelten bereits für die ${d.systemgrenze.container} Container`
  if (!ue.length && !ge.length) return `${head} – keines ist überfällig oder gefährdet`
  const verb = (xs: Regelwerk[]) => (xs.length === 1 ? 'ist' : 'sind')
  if (ue.length && ge.length) return `${head} – ${namen(ue)} ${verb(ue)} überfällig, ${namen(ge)} gefährdet`
  return ue.length ? `${head} – ${namen(ue)} ${verb(ue)} überfällig` : `${head} – ${namen(ge)} ${verb(ge)} gefährdet`
}

/* ------------------------------------------------------------------ Filters (URL) */

function useFilter(d: Compliance | undefined) {
  const [params, setParams] = useSearchParams()
  const get = <T extends string>(key: string, allowed: readonly string[]) => {
    const v = params.get(key)
    return (v && allowed.includes(v) ? v : null) as T | null
  }
  const f = {
    stichtag: parseScenario(params.get('stichtag')),
    quadrant: get<QuadrantId>('quadrant', d?.quadranten.map((q) => q.id) ?? []),
    status: get<StatusId>('status', STATUS_ORDER),
    betroffenheit: get<BetroffenheitId>('betroffenheit', d?.betroffenheit.map((b) => b.id) ?? []),
    produkt: get<string>('produkt', d?.produkte.map((p) => p.slug) ?? []),
    schicht: get<SchichtId>('schicht', d?.systemgrenze.schichten.map((s) => s.id) ?? []),
    nr: Number(params.get('nr')) || null,
  }
  const set = (key: string, value: string | null) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (value === null || value === '' || (key === 'stichtag' && value === 'ist')) n.delete(key); else n.set(key, value)
    return n
  }, { replace: true })
  return { f, set }
}

/* ------------------------------------------------------------------ Detail */

function RegelwerkDetail({ d, sc, rw, live }: { d: Compliance; sc: Szenario; rw: Regelwerk; live: LiveSummary }) {
  const st = sc.regelwerke[rw.nr]
  const color = statusColor(st.status)
  const pakete = d.pakete.filter((p) => p.regelwerk_nr === rw.nr)
  const gueltig = Math.round((rw.nachweis_gueltigkeit_monate * 365) / 12)
  const blips = rw.tech_radar_nr.map((n) => BLIPS.find((b) => b.nr === n)).filter((b): b is (typeof BLIPS)[number] => !!b)
  const naechste = st.naechste_frist
  return (
    <>
      <div className="s-detail-head">
        <span className="s-detail-num" style={{ background: color, color: onFill(color) }} aria-hidden="true">{rw.nr}</span>
        <div>
          <h3>{rw.name}</h3>
          <div className="s-detail-meta">
            <Badge tone={STATUS_TONE[st.status]}>Status: {STATUS_LABEL[st.status]}</Badge>
            <Badge tone="info">Ring: {RING_LABEL[st.ring]}</Badge>
            <Badge tone="neutral">{BETROFFENHEIT_LABEL[rw.betroffenheit]}</Badge>
            <Badge tone="neutral">{d.hosting_scope[rw.hosting_scope]}</Badge>
            {rw.annahme && <Badge tone="warn" title={rw.annahme_hinweis}>Annahme – zu prüfen</Badge>}
          </div>
        </div>
      </div>
      <dl className="l-facts">
        <div>
          <dt>L01 Umsetzungsgrad</dt>
          <dd>{st.l01 === null ? '–' : pct(st.l01)}<small>Ampel {TONE_WORD[quoteTone(st.l01)]} · {int(st.offene)} von {int(st.anforderungen)} offen</small></dd>
        </div>
        <div>
          <dt>L02 Nachweisquote</dt>
          <dd>{pct(st.l02)}<small>gültig {rw.nachweis_gueltigkeit_monate} Monate ({gueltig} Tage)</small></dd>
        </div>
        <div>
          <dt>Nächste Frist · L05</dt>
          <dd>{naechste ? dateDe(naechste) : '–'}
            <small>{naechste ? <>{relDays(daysBetween(sc.stichtag, naechste))} · Puffer <Badge tone={pufferTone(st.l05)}>{st.l05} Tage</Badge></> : st.l03 ? `${st.l03} Pflicht(en) bereits überfällig` : 'keine offene künftige Frist'}</small>
          </dd>
        </div>
        <div>
          <dt>Restaufwand · L03 / L04</dt>
          <dd>{int(st.restaufwand_pt)} PT<small>{int(st.l03)} überfällig · {int(st.l04)} fristkritisch</small></dd>
        </div>
      </dl>
      <dl>
        <dt>Container-Schichten im Netzwerk</dt>
        <dd className="l-chips">
          {rw.container_gruppen.map((s) => (
            <Link key={s} className="s-ref" to={`/netzwerk?ansicht=regulatorik&regelwerk=${rw.nr}&schicht=${s}`}>{SCHICHT_LABEL[s]}</Link>
          ))}
        </dd>
        <dt>Produkt-Container (inkl. Datenbank)</dt>
        <dd className="l-chips">
          {rw.produkte.map((slug) => {
            const p = d.produkte.find((x) => x.slug === slug)!
            return <Link key={slug} className="s-ref" to={`/${slug}`} title={`${p.name} · ${p.db_container}`}>{p.name}{p.tls ? ' · TLS' : ''}</Link>
          })}
        </dd>
        <dt>Pflichtenpakete und Anforderungen</dt>
        <dd>
          {pakete.map((p) => {
            const ps = sc.pakete[p.paket_id]
            const reqs = d.anforderungen.filter((a) => a.paket_id === p.paket_id)
            return (
              <div key={p.paket_id} className="l-pkg">
                <div className="l-pkg-head">
                  <strong>{p.titel}</strong>
                  <Badge tone={ps.offen ? (ps.geltend ? 'bad' : pufferTone(ps.puffer)) : 'ok'}>
                    {!ps.offen ? 'nachgewiesen' : ps.geltend ? 'gilt – offen' : p.gilt_ab ? `Puffer ${ps.puffer} Tage` : 'offen'}
                  </Badge>
                </div>
                <p className="l-pkg-meta">
                  <span>{p.gilt_ab ? `gilt ab ${dateDe(p.gilt_ab)} (${relDays(daysBetween(sc.stichtag, p.gilt_ab))})` : 'ohne Termin – Beobachten'}</span>
                  <span>· L01 {ps.l01 === null ? '–' : pct(ps.l01)}</span>
                  {ps.offen && <span>· Restaufwand {int(ps.restaufwand_pt)} PT, fertig ≈ {dateDe(ps.fertig_am)}</span>}
                  {p.meldepflicht && <Badge tone={ps.meldefaehig ? 'ok' : 'warn'}>Meldefrist {p.meldefrist_stunden} h · {ps.meldefaehig ? 'meldefähig' : 'Übung fehlt'}</Badge>}
                </p>
                {p.hinweis && <p className="l-req-meta">{p.hinweis}</p>}
                <ul className="l-reqs">
                  {reqs.map((a) => {
                    const s = sc.anforderungen[a.anforderung_id]
                    return (
                      <li key={a.anforderung_id} className="l-req">
                        <div className="l-req-head">
                          <Badge tone={ANF_TONE[s.status]}>{ANF_LABEL[s.status]}</Badge>
                          {s.abgelaufen && <Badge tone="warn" title={`Jüngster Nachweis ${dateDe(s.nachweis_datum)} – älter als ${gueltig} Tage`}>Nachweis abgelaufen</Badge>}
                          {s.l03 && <Badge tone="bad">überfällig</Badge>}
                          {s.l04 && <Badge tone="warn">fristkritisch</Badge>}
                          <LiveBadge summary={live} id={a.live_check} />
                        </div>
                        <p className="l-req-title">{a.titel}</p>
                        <p className="l-req-meta"><code>{a.container_ziel}</code></p>
                        <p className="l-req-meta">
                          {a.anforderung_id} · Kritikalität {a.kritikalitaet}
                          {a.status === 'nicht_anwendbar' ? <> · {a.nicht_anwendbar_grund}</>
                            : s.status === 'nachgewiesen' ? <> · Nachweis: {a.nachweis_art} ({dateDe(s.nachweis_datum)})</>
                              : <> · {a.nachweis_art} · Restaufwand {int(s.restaufwand_pt)} PT</>}
                          {a.kpi_bezug.length > 0 && <> · KPI {a.kpi_bezug.map((k, i) => <span key={k}>{i ? ', ' : ''}<Link to="/ist-analyse">{k}</Link></span>)}</>}
                        </p>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </dd>
        <dt>Begründung</dt>
        <dd>{rw.begruendung}</dd>
        <dt>Nächster Schritt</dt>
        <dd>{rw.naechster_schritt}</dd>
        <dt>Verantwortlich</dt>
        <dd>{rw.verantwortliche_rolle}</dd>
        {rw.annahme && (
          <>
            <dt>Annahme</dt>
            <dd>{rw.annahme_hinweis}</dd>
          </>
        )}
        <dt>Amtliche Quelle</dt>
        <dd className="l-source">
          <a href={rw.quelle_url} target="_blank" rel="noopener noreferrer">{rw.quelle_titel} ↗</a>
          <br /><small className="muted">{rw.stand_quelle}</small>
        </dd>
        {blips.length > 0 && (
          <>
            <dt>Technologie-Radar</dt>
            <dd className="l-chips">
              {blips.map((b) => <Link key={b.nr} className="s-ref" to={`/technologie-radar?nr=${b.nr}`}>{b.nr} · {b.name}</Link>)}
            </dd>
          </>
        )}
      </dl>
    </>
  )
}

/* ------------------------------------------------------------------ Page */

export default function RegulatorikRadar() {
  const { data, error } = useCompliance()
  const net = useNetworkLive(5000)
  const { f, set } = useFilter(data)
  const [hover, setHover] = useState<number | null>(null)
  const detailRef = useRef<HTMLDivElement>(null)
  const sc = data ? scenarioOf(data, f.stichtag) : undefined

  const items: RadarItem[] = useMemo(() => (data && sc ? data.regelwerke.map((rw) => {
    const st = sc.regelwerke[rw.nr]
    return {
      nr: rw.nr, quadrant: rw.quadrant, ring: st.ring, color: statusColor(st.status), progress: st.l01,
      title: `${rw.nr} · ${rw.kurzname}: ${STATUS_LABEL[st.status]}, ${RING_LABEL[st.ring]}, L01 ${st.l01 === null ? '–' : pct(st.l01)}`,
      ariaLabel: `${rw.nr} ${rw.name}: Status ${STATUS_LABEL[st.status]}, Ring ${RING_LABEL[st.ring]}, Umsetzungsgrad ${st.l01 === null ? 'ohne Wert' : pct(st.l01)}`,
    }
  }) : []), [data, sc])
  const quadrants = useMemo(() => data?.quadranten.map((q) => ({ id: q.id, label: q.label, short: q.kurz })) ?? [], [data])
  const rings = useMemo(() => data?.ringe.map((r) => ({ id: r.id, label: r.label })) ?? [], [data])

  if (!data || !sc) return <Loading error={error} />
  const live = liveChecks(data, net)

  const visible = (rw: Regelwerk) => {
    const st = sc.regelwerke[rw.nr]
    return (!f.quadrant || rw.quadrant === f.quadrant) && (!f.status || st.status === f.status)
      && (!f.betroffenheit || rw.betroffenheit === f.betroffenheit) && (!f.produkt || rw.produkte.includes(f.produkt))
      && (!f.schicht || rw.container_gruppen.includes(f.schicht))
  }
  const visibleRws = data.regelwerke.filter(visible)
  const fallback = visibleRws[0]?.nr ?? 1
  const selected = f.nr && data.regelwerke.some((r) => r.nr === f.nr) ? f.nr : fallback
  const shown = data.regelwerke.find((r) => r.nr === (hover ?? selected)) ?? data.regelwerke[0]
  const select = (nr: number, scroll = false) => {
    setHover(null)
    set('nr', String(nr))
    if (scroll) {
      const el = detailRef.current
      if (el && el.getBoundingClientRect().top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }
  const k = sc.kpis
  const counts = data.ringe.map((r) => `${sc.ringe[r.id]} ${r.label}`).join(', ')
  const produkt = f.produkt ? data.produkte.find((p) => p.slug === f.produkt) : undefined

  return (
    <article className="page">
      <p className="kicker">Legals · Regulatorik-Radar</p>
      <h1>{headline(data, sc)}</h1>
      <p className="lead">
        Bewertet wird die Software und Konfiguration der {data.systemgrenze.container} Docker-Container und{' '}
        {data.systemgrenze.netze.length} Netze dieser Plattform – Gateway, Monolith, zehn Produkt-Container, zehn Datenbanken
        und Monitoring, wie auf der Seite <Link to="/netzwerk">Netzwerk</Link>. Das Radar ordnet {data.regelwerke.length}{' '}
        Regelwerke nach Fälligkeit am Stichtag (Ringe) und Themenfeld (Quadranten); die Farbe zeigt den Status, der Bogen um
        jeden Punkt den Umsetzungsgrad L01.
      </p>
      <Disclaimer text={`Synthetische Umsetzungsstände, Nachweise und Audit-Feststellungen für die Container dieses lokalen Docker-Stacks. Ob ein Regelwerk zutrifft, ist eine Modellannahme – keine Rechtsberatung und keine Aussage über den tatsächlichen Stand eines unabhängigen B2B-FinTech-Referenzportfolios. Fristen und Fundstellen an amtlichen Quellen geprüft (Stand ${dateDe(data.meta.quellen_geprueft_am)})`} />

      <div className="l-scenario s-filters" role="group" aria-label="Stichtags-Vorschau">
        <span className="s-filters-label">Stichtag</span>
        {data.szenarien.map((s) => (
          <button key={s.id} type="button" className="s-chip" aria-pressed={f.stichtag === s.id} onClick={() => set('stichtag', s.id)}>
            {s.label}{s.ohne_massnahmen && <small> · ohne Maßnahmen</small>}
          </button>
        ))}
      </div>
      {sc.ohne_massnahmen && (
        <p className="l-scenario-note" role="status">
          Vorschau zum {dateDe(sc.stichtag)} ohne weitere Maßnahmen: Pflichtenpakete rücken in innere Ringe, Nachweise älter als
          ihre Gültigkeit (meist 12 Monate) laufen ab. {int(Object.values(sc.anforderungen).filter((a) => a.abgelaufen).length)} Nachweise
          wären dann abgelaufen.
        </p>
      )}

      <KpiRow label="Regelwerke je Ring">
        {data.ringe.map((r) => <Kpi key={r.id} value={int(sc.ringe[r.id])} label={`Ring „${r.label}“`} hint={r.regel} />)}
      </KpiRow>
      <KpiRow label="Kennzahlen">
        <Kpi value={pct(k.L01.wert ?? 0)} label="L01 · Umsetzungsgrad (gewichtet), Soll 100 %"
          badge={<Badge tone={k.L01.ton}>Ampel {TONE_WORD[k.L01.ton]}</Badge>} hint={<Link to="/regulatorik-umsetzung">alle Kennzahlen L01–L09</Link>} />
        <Kpi value={int(k.L03.wert ?? 0)} label="L03 · überfällige Pflichten (Paket gilt, nicht nachgewiesen)"
          badge={<Badge tone={k.L03.ton}>Ampel {TONE_WORD[k.L03.ton]}</Badge>} />
        <Kpi value={int(k.L04.wert ?? 0)} label={`L04 · fristkritische Lücken (Frist in ≤ ${data.meta.fristfenster_tage} Tagen)`}
          badge={<Badge tone={k.L04.ton}>Ampel {TONE_WORD[k.L04.ton]}</Badge>} />
      </KpiRow>

      <div className="s-radar-layout">
        <section className="card s-radar-card" aria-label="Regulatorik-Radar">
          <div className="s-filters" role="group" aria-label="Nach Quadrant filtern">
            <span className="s-filters-label">Quadrant</span>
            <button type="button" className="s-chip" aria-pressed={f.quadrant === null} onClick={() => set('quadrant', null)}>Alle</button>
            {data.quadranten.map((q) => (
              <button key={q.id} type="button" className="s-chip" title={q.label} aria-pressed={f.quadrant === q.id}
                onClick={() => set('quadrant', f.quadrant === q.id ? null : q.id)}>{q.kurz}</button>
            ))}
          </div>
          <div className="s-filters" role="group" aria-label="Nach Status filtern">
            <span className="s-filters-label">Status</span>
            <button type="button" className="s-chip" aria-pressed={f.status === null} onClick={() => set('status', null)}>Alle</button>
            {STATUS_ORDER.map((s) => (
              <button key={s} type="button" className="s-chip" aria-pressed={f.status === s} onClick={() => set('status', f.status === s ? null : s)}>
                <i className="l-dot" style={{ background: statusColor(s) }} aria-hidden="true" />{STATUS_LABEL[s]} ({sc.status[s]})
              </button>
            ))}
          </div>
          <div className="s-filters" role="group" aria-label="Nach Betroffenheit filtern">
            <span className="s-filters-label">Betroffenheit</span>
            <button type="button" className="s-chip" aria-pressed={f.betroffenheit === null} onClick={() => set('betroffenheit', null)}>Alle</button>
            {data.betroffenheit.map((b) => (
              <button key={b.id} type="button" className="s-chip" title={b.text} aria-pressed={f.betroffenheit === b.id}
                onClick={() => set('betroffenheit', f.betroffenheit === b.id ? null : b.id)}>{b.label}</button>
            ))}
          </div>
          <div className="l-selects">
            <label>Produkt-Container
              <select value={f.produkt ?? ''} onChange={(e) => set('produkt', e.target.value || null)}>
                <option value="">Alle Produkte</option>
                {data.produkte.map((p) => <option key={p.slug} value={p.slug}>{p.name} ({p.hosting === 'cloud-hosting' ? 'Cloud/TLS' : 'On-Prem'})</option>)}
              </select>
            </label>
            <label>Container-Schicht
              <select value={f.schicht ?? ''} onChange={(e) => set('schicht', e.target.value || null)}>
                <option value="">Alle Schichten</option>
                {data.systemgrenze.schichten.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          </div>
          <RadarPlot items={items} quadrants={quadrants} rings={rings} ringRadii={RING_RADII} showProgress
            active={shown.nr} isVisible={(nr) => visible(data.regelwerke.find((r) => r.nr === nr)!)}
            onHover={setHover} onSelect={(nr) => select(nr, true)}
            ariaLabel={`Regulatorik-Radar zum ${dateDe(sc.stichtag)} mit ${data.regelwerke.length} Regelwerken: ${counts}. Jeder Punkt ist per Tabulator erreichbar; die Liste unter der Grafik enthält alle Einträge.`} />
          <Legend items={[
            ...STATUS_ORDER.map((s) => ({ label: `${STATUS_LABEL[s]} (${sc.status[s]})`, color: statusColor(s), shape: 'dot' as const })),
            { label: 'Bogen = Umsetzungsgrad L01', color: NAVY, shape: 'ring' as const },
          ]} />
          <p className="hint s-radar-hint">
            {visibleRws.length === data.regelwerke.length
              ? 'Punkt antippen, überfahren oder per Tabulator und Eingabetaste wählen. Lage = Ring (Fälligkeit), Farbe = Status, Bogen = L01.'
              : `${word(visibleRws.length, true)} von ${data.regelwerke.length} Regelwerken entsprechen dem Filter${produkt ? ` (betreffen ${produkt.name})` : ''}.`}
          </p>
        </section>

        <aside className="card s-detail l-detail" ref={detailRef} aria-live="polite">
          <RegelwerkDetail d={data} sc={sc} rw={shown} live={live} />
        </aside>
      </div>

      <LiveAbgleich data={data} summary={live} />

      <Section title={`Alle ${data.regelwerke.length} Regelwerke nach Ring`} intro={`Stand ${dateDe(sc.stichtag)}${sc.ohne_massnahmen ? ' (Vorschau ohne Maßnahmen)' : ''}. Auswahl zeigt Einordnung und Details oben.`}>
        <div className="s-ringlist l-ringlist">
          {data.ringe.map((r) => {
            const rws = data.regelwerke.filter((rw) => sc.regelwerke[rw.nr].ring === r.id)
            return (
              <section key={r.id} aria-label={r.label}>
                <h3>{r.label} <small className="muted">({rws.length})</small></h3>
                <p className="s-ring-rule">{r.regel}</p>
                <ul>
                  {rws.map((rw) => {
                    const st = sc.regelwerke[rw.nr]
                    const color = statusColor(st.status)
                    return (
                      <li key={rw.nr}>
                        <button type="button" className={`s-blip-btn${rw.nr === selected ? ' is-active' : ''}${visible(rw) ? '' : ' is-dim'}`}
                          aria-pressed={rw.nr === selected} onClick={() => select(rw.nr, true)}
                          onMouseEnter={() => setHover(rw.nr)} onMouseLeave={() => setHover(null)}>
                          <span className="s-num" style={{ background: color, color: onFill(color) }} aria-hidden="true">{rw.nr}</span>
                          <span>{rw.kurzname}{rw.annahme ? ' *' : ''}</span>
                          <small>{STATUS_LABEL[st.status]} · {st.l01 === null ? '–' : pct(st.l01)}</small>
                        </button>
                      </li>
                    )
                  })}
                  {!rws.length && <li className="hint">kein Regelwerk</li>}
                </ul>
              </section>
            )
          })}
        </div>
        <p className="hint">* Anwendbarkeit oder Termin beruhen auf einer Annahme, die zu prüfen ist (Hinweis im Detailbereich).</p>
      </Section>

      <Bewertung d={data} />
    </article>
  )
}

/* ------------------------------------------------------------------ How the rating works */

function Bewertung({ d }: { d: Compliance }) {
  return (
    <Section title="So wird bewertet & Systemgrenze im Docker-Netzwerk" nav="Bewertung & Systemgrenze"
      intro="Bewertet wird nur, was in den Containern dieses Stacks läuft – Organisatorisches erscheint als Kontext (Status „nicht anwendbar“ mit Begründung).">
      <div className="s-grid-4">
        {d.systemgrenze.schichten.map((s) => (
          <Link key={s.id} className="l-schicht" to={`/netzwerk?ansicht=regulatorik&schicht=${s.id}`}>
            <strong>{s.label}</strong>
            <span>{s.container.length}</span> Container
            <small>{s.text}</small>
          </Link>
        ))}
        <div className="l-schicht">
          <strong>Netze</strong>
          <span>{d.systemgrenze.netze.length}</span> Netze
          <small>
            edge (Zugang), backend (intern){d.systemgrenze.netze.includes('llm-egress') && ', llm-egress (nur ausgehend, KI-Auditor)'}{' '}
            und zehn Paar-Netze db-&lt;produkt&gt; mit internal: true
          </small>
        </div>
      </div>
      <p className="l-flow-note">
        Kein eigener Legals-Container: Die Seiten laufen im Container <code>frontend</code>; Soll-Stände kommen aus der
        Excel-Kette (<a href="/downloads/Regulatorik_Tracking.xlsx">Regulatorik_Tracking.xlsx</a> → <code>compliance.json</code>),
        der Live-Abgleich nutzt die Abfragen der Netzwerkkarte über das Gateway (ADR-0005, ADR-0006).
      </p>
      <div className="grid-2" style={{ marginTop: '1rem' }}>
        <div className="card">
          <p className="s-card-title">Vier Ringe = Fälligkeit am Stichtag</p>
          <ul className="s-ring-rules">
            {d.ringe.map((r) => <li key={r.id}><strong>{r.label}:</strong> {r.regel}</li>)}
            <li>Maßgeblich ist das früheste noch nicht vollständig nachgewiesene Pflichtenpaket; sind alle nachgewiesen, bleibt ein geltendes Regelwerk in „Gilt“.</li>
          </ul>
        </div>
        <div className="card">
          <p className="s-card-title">Drei Arten der Betroffenheit</p>
          <ul className="s-ring-rules">
            {d.betroffenheit.map((b) => <li key={b.id}><strong>{b.label}:</strong> {b.text}</li>)}
          </ul>
        </div>
        <div className="card">
          <p className="s-card-title">Vier Erfüllungsstufen (L01)</p>
          <ul className="s-ring-rules">
            <li><strong>0 %</strong> offen · <strong>25 %</strong> in Umsetzung · <strong>50 %</strong> umgesetzt ohne Nachweis · <strong>100 %</strong> nachgewiesen</li>
            <li>Gewicht nach Kritikalität: hoch 3, mittel 2, niedrig 1; „nicht anwendbar“ zählt nicht mit.</li>
            <li>Nachweise gelten {d.meta.nachweis_gueltigkeit_standard_monate} Monate (365 Tage, je Regelwerk einstellbar); danach zählt die Anforderung nur noch 50 % und bekommt mindestens {d.meta.reverifikation_pt} PT Restaufwand.</li>
          </ul>
        </div>
        <div className="card">
          <p className="s-card-title">Status je Regelwerk (Vorrang von oben)</p>
          <ul className="s-ring-rules">
            <li><Badge tone="bad">überfällig</Badge> eine geltende Pflicht ist nicht nachgewiesen (L03 ≥ 1)</li>
            <li><Badge tone="warn">gefährdet</Badge> Puffer eines offenen Pakets &lt; {d.meta.puffer_schwelle_tage} Tage oder fristkritische Lücke bei L01 &lt; 80 %</li>
            <li><Badge tone="ok">erfüllt</Badge> L01 ≥ 95 % und nicht „Beobachten“</li>
            <li><Badge tone="info">im Plan</Badge> alle übrigen</li>
          </ul>
        </div>
      </div>
      <ol className="flow s-flow" aria-label="Weg von der Regulierung zum Nachweis">
        <li><strong>Regulierung erkannt</strong><span>Regelwerk, Fundstelle und Anwendungsdatum aus amtlicher Quelle</span></li>
        <li><strong>Anforderung abgeleitet</strong><span>an konkreten Container, Endpunkt, Datenbank oder Netz</span></li>
        <li><strong>Umsetzung &amp; Test im Stack</strong><span>Konfiguration, Code, pytest/JUnit/MockMvc/Testcontainers</span></li>
        <li><strong>Nachweis im Audit geprüft</strong><span>datiert, 12 Monate gültig, im Live-Abgleich sichtbar</span></li>
      </ol>
      <p className="s-note">
        Kennzahlen L01–L09, Matrix je Produkt, Fristen und Lücken: <Link to="/regulatorik-umsetzung">Umsetzungsstand</Link>.
        Querverweise zu Technologien: <Link to="/technologie-radar">Technologie-Radar</Link>.
      </p>
    </Section>
  )
}
