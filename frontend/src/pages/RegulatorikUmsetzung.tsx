import { CSSProperties, ReactNode, useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import LiveAbgleich, { LiveBadge } from '../components/LiveAbgleich'
import { BarList, ChartCard, LineChart, textWidth, useWidth } from '../charts'
import { Disclaimer, Loading } from '../components'
import {
  ANF_LABEL, ANF_TONE, Anforderung, Compliance, KRIT_ORDER, KpiId, SCHICHT_LABEL, SchichtId, Szenario, TONE_WORD,
  daysBetween, dateDe, parseScenario, quoteTone, scenarioOf, useCompliance,
} from '../compliance'
import { DOWNLOADS } from '../baseline'
import { LiveSummary, liveChecks } from '../legalLive'
import { useNetworkLive } from '../networkLive'
import { ENTITY, HAIR, INK, INK_2, MUTED, NAVY, SERIES, STATUS, STATUS_TINT, Tone } from '../theme'
import { eur, eurCompact, int, pct } from '../format'
import { Badge, Column, DataTable, Section } from '../ui'
import './s-strategy.css'
import './legal.css'

/**
 * "Umsetzungsstand" page (Legals area): metrics L01-L09, matrix regulation × product container, deadlines,
 * prioritized gaps, history with target path, audit findings and remaining effort. Reference-date preview and filters
 * live in the URL (?stichtag=+6m&produkt=partner-compliance&schicht=database&status=ueberfaellig).
 */

const TINT: Record<Tone, string> = { ok: STATUS_TINT.good, warn: STATUS_TINT.warn, bad: STATUS_TINT.crit, info: '#dbe8f8', neutral: '#eef0f3' }
const pufferTone = (p: number | null): Tone => (p === null ? 'neutral' : p >= 30 ? 'ok' : p >= 0 ? 'warn' : 'bad')
const GAP_FILTER = [
  { id: 'ueberfaellig', label: 'überfällig (L03)' },
  { id: 'fristkritisch', label: 'fristkritisch (L04)' },
  { id: 'offen', label: 'offen' },
  { id: 'in_umsetzung', label: 'in Umsetzung' },
  { id: 'umgesetzt_ohne_nachweis', label: 'umgesetzt, ohne Nachweis' },
] as const

/* ------------------------------------------------------------------ Metrics */

function KpiTiles({ d, sc }: { d: Compliance; sc: Szenario }) {
  const k = sc.kpis
  const tile = (id: KpiId, label: string, value: string, soll: string, hint?: ReactNode) => (
    <div className="stat" key={id}>
      <div className="l-kpi-id">{id}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-hint"><Badge tone={k[id].ton}>{k[id].ton === 'info' ? 'Information' : `Ampel ${TONE_WORD[k[id].ton]}`}</Badge>{soll ? ` Soll ${soll}` : ''}{hint ? <>{soll ? ' · ' : ' '}{hint}</> : null}</div>
    </div>
  )
  const l05 = k.L05.wert
  return (
    <section className="l-kpis" aria-label="Kennzahlen L01 bis L09">
      {tile('L01', 'Umsetzungsgrad (gewichtet)', pct(k.L01.wert ?? 0), '100 %')}
      {tile('L02', 'Nachweisquote (gültige Nachweise)', pct(k.L02.wert ?? 0), '100 %')}
      {tile('L03', 'überfällige Pflichten', int(k.L03.wert ?? 0), '0')}
      {tile('L04', `fristkritische Lücken (≤ ${d.meta.fristfenster_tage} Tage)`, int(k.L04.wert ?? 0), '0')}
      {tile('L05', 'Zeitpuffer bis zur knappsten Frist', l05 === null ? '–' : `${int(l05)} Tage`, '≥ 30 Tage',
        `Kapazität ${d.meta.kapazitaet_pt_monat} PT/Monat`)}
      {tile('L06', 'Restaufwand bis zur Konformität', `${int(k.L06.wert ?? 0)} PT`, '',
        <>{eurCompact(k.L06.eur ?? 0)} à {eur(d.meta.tagessatz_eur)}/PT · <Link to="/roadmap">Budget</Link></>)}
      {tile('L07', 'offene Audit-Feststellungen', `${k.L07.schwer} schwer · ${k.L07.leicht} leicht`, '0 schwer, leicht < 90 Tage',
        k.L07.leicht ? `älteste leichte: ${k.L07.max_alter_leicht} Tage` : undefined)}
      {tile('L08', 'Meldefähigkeit (Prozess + Übung ≤ 365 Tage)', pct(k.L08.wert ?? 0), '100 %',
        `${k.L08.meldefaehig} von ${k.L08.pakete} Meldepflicht-Paketen`)}
      {tile('L09', 'konforme Produkte (L01 ≥ 95 %, L03 = 0)', `${int(k.L09.wert ?? 0)} von 10`, '10 von 10',
        `ohne überfällige Pflicht: ${k.L09.ohne_ueberfaellige} von 10`)}
    </section>
  )
}

/* ------------------------------------------------------------------ Matrix */

function Matrix({ d, sc, produkt }: { d: Compliance; sc: Szenario; produkt: string | null }) {
  return (
    <>
      <div className="table-wrap scroll-x">
        <table className="l-matrix">
          <caption>L01 je Regelwerk und Produkt-Container (inklusive seiner Datenbank) · „–“ = trifft auf diesen Container nicht zu · Zelle öffnet das Regelwerk im Radar</caption>
          <thead>
            <tr>
              <th scope="col">Regelwerk</th>
              {d.produkte.map((p) => (
                <th key={p.slug} scope="col" style={produkt === p.slug ? { boxShadow: 'inset 0 -3px 0 #86b6ef' } : undefined}>
                  {p.name}<small>{p.hosting === 'cloud-hosting' ? 'Cloud/TLS' : 'On-Prem'}</small>
                </th>
              ))}
              <th scope="col">Gesamt</th>
            </tr>
          </thead>
          <tbody>
            {d.regelwerke.map((rw) => {
              const gesamt = sc.regelwerke[rw.nr].l01
              return (
                <tr key={rw.nr}>
                  <th scope="row"><Link to={`/regulatorik-radar?nr=${rw.nr}`}>{rw.nr} · {rw.kurzname}</Link></th>
                  {d.produkte.map((p) => {
                    const v = sc.matrix[p.slug][String(rw.nr)]
                    if (v === null || v === undefined) return <td key={p.slug} className="is-na" title={`${rw.kurzname} trifft auf ${p.name} nicht zu`}>–</td>
                    const tone = quoteTone(v)
                    return (
                      <td key={p.slug} style={{ background: TINT[tone] }}>
                        <Link to={`/regulatorik-radar?produkt=${p.slug}&nr=${rw.nr}`} title={`${p.name} · ${rw.kurzname}: L01 ${pct(v)}, Ampel ${TONE_WORD[tone]}`}>{pct(v)}</Link>
                      </td>
                    )
                  })}
                  <td className="is-total" style={{ background: TINT[quoteTone(gesamt)] }}>
                    <Link to={`/regulatorik-radar?nr=${rw.nr}`}>{gesamt === null ? '–' : pct(gesamt)}</Link>
                  </td>
                </tr>
              )
            })}
            <tr>
              <th scope="row"><strong>Produkt gesamt</strong></th>
              {d.produkte.map((p) => {
                const v = sc.produkte[p.slug].l01
                return (
                  <td key={p.slug} className="is-total" style={{ background: TINT[quoteTone(v)] }}>
                    <Link to={`/regulatorik-radar?produkt=${p.slug}`} title={`${p.name}: ${sc.produkte[p.slug].regelwerke} Regelwerke, ${sc.produkte[p.slug].l03} überfällig`}>{v === null ? '–' : pct(v)}</Link>
                  </td>
                )
              })}
              <td className="is-total" style={{ background: TINT[quoteTone(sc.kpis.L01.wert)] }}>{pct(sc.kpis.L01.wert ?? 0)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="l-legend-inline" aria-hidden="true">
        <span><i style={{ background: TINT.ok }} />≥ 95 % (grün)</span>
        <span><i style={{ background: TINT.warn }} />80–&lt; 95 % (gelb)</span>
        <span><i style={{ background: TINT.bad }} />&lt; 80 % (rot)</span>
        <span><i style={{ background: '#fbfbfa', border: `1px solid ${HAIR}` }} />trifft nicht zu</span>
      </div>
    </>
  )
}

function Schichten({ d, sc }: { d: Compliance; sc: Szenario }) {
  return (
    <div className="l-schichten">
      {d.systemgrenze.schichten.map((s) => {
        const v = sc.schichten[s.id]
        return (
          <Link key={s.id} className="l-schicht" to={`/netzwerk?ansicht=regulatorik&schicht=${s.id}`}
            style={{ borderTop: `4px solid ${TINT[quoteTone(v.l01)] === TINT.neutral ? HAIR : TINT[quoteTone(v.l01)]}` }}>
            <strong>{s.label}</strong>
            <span>{v.l01 === null ? '–' : pct(v.l01)}</span> L01
            <small>{s.container.length} Container · {int(v.offene)} offen · {int(v.l03)} überfällig · Ampel {TONE_WORD[quoteTone(v.l01)]}</small>
          </Link>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ Deadline timeline */

function Fristen({ d, sc }: { d: Compliance; sc: Szenario }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<string | null>(null)
  const rows = d.pakete.filter((p) => p.gilt_ab).sort((a, b) => (a.gilt_ab as string).localeCompare(b.gilt_ab as string) || a.paket_id.localeCompare(b.paket_id))
  const W = Math.max(w, 760)
  const left = W < 900 ? 200 : 270
  const right = 104
  const HEAD = 40, ROW = 24
  const t0 = '2025-01-01'
  const ends = rows.flatMap((p) => [p.gilt_ab as string, sc.pakete[p.paket_id].fertig_am ?? (p.gilt_ab as string)])
  const t1max = ends.reduce((a, b) => (a > b ? a : b), sc.stichtag)
  const t1 = `${Number(t1max.slice(0, 4)) + 1}-01-01`
  const span = daysBetween(t0, t1)
  const x = (iso: string) => left + Math.max(0, Math.min(1, daysBetween(t0, iso) / span)) * (W - left - right)
  const H = HEAD + rows.length * ROW + 8
  const years = Array.from({ length: Number(t1.slice(0, 4)) - Number(t0.slice(0, 4)) + 1 }, (_, i) => Number(t0.slice(0, 4)) + i)
  const xs = x(sc.stichtag)
  const rwOf = (nr: number) => d.regelwerke.find((r) => r.nr === nr)!
  const label = (s: string, max: number) => {
    if (textWidth(s, 11.5) <= max) return s
    let t = s
    while (t.length > 4 && textWidth(`${t}…`, 11.5) > max) t = t.slice(0, -1)
    return `${t}…`
  }
  const offen = rows.filter((p) => sc.pakete[p.paket_id].offen && !sc.pakete[p.paket_id].geltend)
  const knapp = offen.filter((p) => (sc.pakete[p.paket_id].puffer ?? 0) < d.meta.puffer_schwelle_tage)

  return (
    <ChartCard
      title={knapp.length
        ? `${knapp.length} künftige ${knapp.length === 1 ? 'Frist ist' : 'Fristen sind'} mit dem heutigen Restaufwand knapp: ${knapp.map((p) => rwOf(p.regelwerk_nr).kurzname).join(', ')}`
        : 'Alle künftigen Fristen sind mit Puffer erreichbar'}
      subtitle={`Pflichtenpakete mit Frist; Balken = Restaufwand bis zur erwarteten Fertigstellung bei ${d.meta.kapazitaet_pt_monat} PT je Monat, danach der Puffer bis zur Frist (◆)`}
      legend={[
        { label: 'Restaufwand ab Stichtag', color: NAVY },
        { label: 'Puffer ≥ 30 Tage', color: STATUS.good },
        { label: 'Puffer < 30 Tage', color: STATUS.warn },
        { label: 'überfällig / Frist verfehlt', color: STATUS.crit },
        { label: `Stichtag ${dateDe(sc.stichtag)}`, color: INK, shape: 'tick' },
      ]}
      source={`Pakete vor ${dateDe(t0)} stehen am linken Rand („seit …“). Puffer (L05) = Tage bis zur Frist − Restaufwand / Kapazität × 30. Quelle: Regulatorik_Tracking.xlsx, Blatt Pflichtenpakete.`}
      table={{
        head: ['Paket', 'Regelwerk', 'Frist', 'Restaufwand', 'Fertig (erwartet)', 'Puffer', 'Stand'],
        rows: rows.map((p) => {
          const s = sc.pakete[p.paket_id]
          return [p.titel, rwOf(p.regelwerk_nr).kurzname, dateDe(p.gilt_ab), `${s.restaufwand_pt} PT`, s.fertig_am ? dateDe(s.fertig_am) : '–',
            s.puffer === null ? '–' : `${s.puffer} Tage`, !s.offen ? 'nachgewiesen' : s.geltend ? 'überfällig' : 'offen']
        }),
        align: ['left', 'left', 'left', 'right', 'left', 'right', 'left'],
      }}>
      <div className="l-timeline" ref={ref} onPointerLeave={() => setHover(null)}>
        {w > 0 && (
          <svg width={W} height={H} role="img"
            aria-label={`Fristen-Zeitleiste mit ${rows.length} Pflichtenpaketen; Stichtag ${dateDe(sc.stichtag)}. ${offen.length} offene Pakete mit künftiger Frist, davon ${knapp.length} mit Puffer unter ${d.meta.puffer_schwelle_tage} Tagen. Details in der Tabelle unter der Grafik.`}>
            {years.map((y) => {
              const xx = x(`${y}-01-01`)
              return (
                <g key={y} aria-hidden="true">
                  <line x1={xx} x2={xx} y1={18} y2={H - 4} stroke={HAIR} />
                  {y < Number(t1.slice(0, 4)) && <text x={xx + 4} y={14} fontSize={11.5} fontWeight={700} fill={INK_2}>{y}</text>}
                </g>
              )
            })}
            <line x1={xs} x2={xs} y1={18} y2={H - 4} stroke={INK} strokeWidth={1.5} />
            <text x={xs + 4} y={32} fontSize={11} fontWeight={700} fill={INK}>{`Stichtag (${dateDe(sc.stichtag)})`}</text>
            {rows.map((p, i) => {
              const s = sc.pakete[p.paket_id]
              const rw = rwOf(p.regelwerk_nr)
              const y = HEAD + i * ROW
              const cy = y + ROW / 2
              const g = p.gilt_ab as string
              const xg = x(g)
              const before = g < t0
              const tone: Tone = !s.offen ? 'ok' : s.geltend ? 'bad' : pufferTone(s.puffer)
              const diamond = TONE_FILL[tone]
              const text = `${rw.kurzname} – ${p.titel}`
              const right_ = !s.offen ? 'nachgewiesen' : s.geltend ? 'überfällig' : `Puffer ${s.puffer} T.`
              return (
                <g key={p.paket_id} className="l-tl-row" onPointerEnter={() => setHover(p.paket_id)}>
                  <rect className="l-tl-hit" x={0} y={y} width={W} height={ROW} fill={hover === p.paket_id ? 'rgba(42,120,214,.06)' : 'transparent'} />
                  <title>{`${text}\nFrist ${dateDe(g)} · ${!s.offen ? 'nachgewiesen' : `Restaufwand ${s.restaufwand_pt} PT, fertig ≈ ${dateDe(s.fertig_am)}, ${s.geltend ? 'überfällig' : `Puffer ${s.puffer} Tage`}`}`}</title>
                  <text x={0} y={cy + 4} fontSize={11.5} fill={INK}>{label(text, left - 12)}</text>
                  {s.offen && s.geltend && <rect x={xg} y={cy - 5} width={Math.max(0, xs - xg)} height={10} fill={STATUS.crit} opacity={0.22} />}
                  {s.offen && s.fertig_am && (
                    <rect x={xs} y={cy - 5} width={Math.max(2, x(s.fertig_am) - xs)} height={10} fill={NAVY} />
                  )}
                  {s.offen && !s.geltend && s.fertig_am && s.puffer !== null && (s.puffer >= 0
                    ? <rect x={x(s.fertig_am)} y={cy - 2} width={Math.max(0, xg - x(s.fertig_am))} height={4} fill={TONE_FILL[pufferTone(s.puffer)]} />
                    : <rect x={xg} y={cy - 5} width={Math.max(0, x(s.fertig_am) - xg)} height={10} fill={STATUS.crit} opacity={0.6} />)}
                  {before
                    ? <path d={`M ${left + 8} ${cy - 5} L ${left} ${cy} L ${left + 8} ${cy + 5} Z`} fill={diamond} />
                    : <path d={`M ${xg} ${cy - 6} L ${xg + 6} ${cy} L ${xg} ${cy + 6} L ${xg - 6} ${cy} Z`} fill={diamond} stroke="#fff" strokeWidth={1.2} />}
                  {before && <text x={left + 12} y={cy + 4} fontSize={10.5} fill={MUTED}>{`seit ${g.slice(0, 4)}`}</text>}
                  <text x={W - right + 8} y={cy + 4} fontSize={11.5} fontWeight={700} fill={tone === 'bad' ? '#8a1f1f' : tone === 'warn' ? '#6b4e00' : INK_2}>{right_}</text>
                </g>
              )
            })}
          </svg>
        )}
      </div>
      <p className="hint s-scroll-hint">Grafik seitlich verschieben, um alle Jahre zu sehen.</p>
    </ChartCard>
  )
}
const TONE_FILL: Record<Tone, string> = { ok: STATUS.good, warn: STATUS.warn, bad: STATUS.crit, info: SERIES[0], neutral: ENTITY.total }

/* ------------------------------------------------------------------ Gap list */

type Gap = Anforderung & { s: Szenario['anforderungen'][string]; puffer: number | null }

/** Visible rows of the gap list until "Alle anzeigen" - the sorting brings the most urgent ones to the top. */
const GAP_LIMIT = 12

function Luecken({ d, sc, live, produkt, schicht, status, set }: {
  d: Compliance; sc: Szenario; live: LiveSummary; produkt: string | null; schicht: SchichtId | null; status: string | null
  set: (k: string, v: string | null) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const all: Gap[] = d.anforderungen
    .filter((a) => a.status !== 'nicht_anwendbar' && sc.anforderungen[a.anforderung_id].status !== 'nachgewiesen')
    .map((a) => ({ ...a, s: sc.anforderungen[a.anforderung_id], puffer: sc.pakete[a.paket_id].puffer }))
  const rows = all
    .filter((a) => (!produkt || a.produkte.includes(produkt)) && (!schicht || a.schichten.includes(schicht)))
    .filter((a) => !status || (status === 'ueberfaellig' ? a.s.l03 : status === 'fristkritisch' ? a.s.l04 : a.s.status === status))
    .sort((a, b) => Number(b.s.l03) - Number(a.s.l03) || Number(b.s.l04) - Number(a.s.l04)
      || KRIT_ORDER[a.kritikalitaet] - KRIT_ORDER[b.kritikalitaet]
      || (a.puffer ?? Infinity) - (b.puffer ?? Infinity) || a.anforderung_id.localeCompare(b.anforderung_id))
  const collapsed = !expanded && rows.length > GAP_LIMIT
  const rw = (nr: number) => d.regelwerke.find((r) => r.nr === nr)!
  const pk = (id: string) => d.pakete.find((p) => p.paket_id === id)!
  const columns: Column<Gap>[] = [
    { key: 'rw', header: 'Regelwerk · Paket · Frist', label: 'Regelwerk', width: '11rem', render: (a) => {
      const p = pk(a.paket_id)
      return (
        <>
          <Link to={`/regulatorik-radar?nr=${a.regelwerk_nr}`} className="l-cell-title">{a.regelwerk_nr} · {rw(a.regelwerk_nr).kurzname}</Link>
          <span className="l-cell-sub">{p.titel}</span>
          <span className="l-cell-sub">{p.gilt_ab ? `gilt ab ${dateDe(p.gilt_ab)}` : 'ohne Termin'}{a.puffer !== null && !sc.pakete[a.paket_id].geltend ? ` · Puffer ${a.puffer} Tage` : ''}</span>
        </>
      )
    } },
    { key: 'anf', header: 'Anforderung & Container', width: '14rem', render: (a) => <><span className="l-cell-title">{a.titel}</span><span className="l-cell-sub"><code>{a.container_ziel}</code></span></> },
    { key: 'krit', header: 'Krit.', label: 'Kritikalität', render: (a) => a.kritikalitaet },
    { key: 'status', header: 'Status', width: '8rem', render: (a) => (
      <span className="l-badges">
        {a.s.l03 && <Badge tone="bad">überfällig</Badge>}
        {a.s.l04 && <Badge tone="warn">fristkritisch</Badge>}
        <Badge tone={ANF_TONE[a.s.status]}>{a.s.abgelaufen ? 'Nachweis abgelaufen' : ANF_LABEL[a.s.status]}</Badge>
        <LiveBadge summary={live} id={a.live_check} />
      </span>
    ) },
    { key: 'kpi', header: 'KPI', render: (a) => (a.kpi_bezug.length ? a.kpi_bezug.map((k, i) => <span key={k}>{i ? ', ' : ''}<Link to="/ist-analyse">{k}</Link></span>) : '–') },
    { key: 'rest', header: 'PT', label: 'Restaufwand (PT)', num: true, render: (a) => int(a.s.restaufwand_pt) },
    { key: 'rolle', header: 'Verantwortlich', width: '7.5rem', render: (a) => a.verantwortliche_rolle },
  ]
  return (
    <>
      <div className="l-selects">
        <label>Produkt-Container
          <select value={produkt ?? ''} onChange={(e) => set('produkt', e.target.value || null)}>
            <option value="">Alle Produkte</option>
            {d.produkte.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
          </select>
        </label>
        <label>Container-Schicht
          <select value={schicht ?? ''} onChange={(e) => set('schicht', e.target.value || null)}>
            <option value="">Alle Schichten</option>
            {d.systemgrenze.schichten.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label>Status
          <select value={status ?? ''} onChange={(e) => set('status', e.target.value || null)}>
            <option value="">Alle Lücken</option>
            {GAP_FILTER.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
      </div>
      <p className="l-count" role="status">
        {rows.length === all.length ? `${int(all.length)} Lücken` : `${int(rows.length)} von ${int(all.length)} Lücken`} · Restaufwand{' '}
        {int(rows.reduce((s, a) => s + a.s.restaufwand_pt, 0))} PT · sortiert nach überfällig, fristkritisch, Kritikalität, Puffer
        {collapsed && ` · angezeigt: die ${GAP_LIMIT} dringendsten`}
      </p>
      <div className="card l-gaps">
        <DataTable columns={columns} rows={collapsed ? rows.slice(0, GAP_LIMIT) : rows} rowKey={(a) => a.anforderung_id}
          empty="Keine Lücke entspricht dem Filter." />
        {rows.length > GAP_LIMIT && (
          <div className="l-more">
            <button type="button" className="btn small" aria-expanded={!collapsed} aria-controls="luecken" onClick={() => {
              if (!collapsed) document.getElementById('luecken')?.scrollIntoView({ block: 'start' })
              setExpanded(collapsed)
            }}>
              {collapsed ? `Alle ${int(rows.length)} Lücken anzeigen` : `Nur die ${GAP_LIMIT} dringendsten anzeigen`}
            </button>
          </div>
        )}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ History */

function Verlauf({ d }: { d: Compliance }) {
  const v = d.verlauf
  const x = v.monate.map((m) => new Date(`${m}T00:00:00`).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' }))
  const first = v.l01[0], last = v.l01[v.l01.length - 1], soll = v.soll_l01[v.soll_l01.length - 1]
  return (
    <ChartCard
      title={`Der Umsetzungsgrad stieg in zwölf Monaten von ${pct(first)} auf ${pct(last)} – der Soll-Pfad liegt bei ${pct(soll)}`}
      subtitle="L01 (gewichtet) und L02 (Nachweisquote) je Monatsstichtag; Soll-Pfad: jedes Pflichtenpaket steigt bis zu seiner Frist linear auf 100 %"
      source={<>Rekonstruiert aus Umsetzungsdaten und Nachweis-Log der Arbeitsmappe (Blatt Verlauf, Excel-Formeln). Abgelaufene Nachweise senken L02. <a href={DOWNLOADS.complianceXlsx}>Arbeitsmappe laden</a></>}
      table={{ head: ['Monat', 'L01 (Ist)', 'L02', 'L01-Soll-Pfad', 'L03', 'L04'], rows: v.monate.map((m, i) => [dateDe(m), pct(v.l01[i]), pct(v.l02[i]), pct(v.soll_l01[i]), v.l03[i], v.l04[i]]) }}>
      <LineChart x={x} format={pct} yMin={0} yMax={1} height={240} markers="end"
        ariaLabel={`Verlauf über zwölf Monate: L01 von ${pct(first)} auf ${pct(last)}, L02 zuletzt ${pct(v.l02[v.l02.length - 1])}, Soll-Pfad zuletzt ${pct(soll)}`}
        series={[
          { key: 'l01', label: 'L01 Ist', color: SERIES[0], values: v.l01 },
          { key: 'l02', label: 'L02 Nachweisquote', color: SERIES[2], values: v.l02 },
          { key: 'soll', label: 'L01 Soll-Pfad', color: ENTITY.total, values: v.soll_l01, dashed: true },
        ]} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Audit */

function Audit({ d, sc }: { d: Compliance; sc: Szenario }) {
  const open = d.audit.filter((f) => sc.audit[f.feststellung_id].offen)
    .sort((a, b) => (a.schweregrad === b.schweregrad ? (sc.audit[b.feststellung_id].alter_tage ?? 0) - (sc.audit[a.feststellung_id].alter_tage ?? 0) : a.schweregrad === 'schwer' ? -1 : 1))
  const closed = d.audit.length - open.length
  const rw = (nr: number) => d.regelwerke.find((r) => r.nr === nr)!
  const columns: Column<(typeof d.audit)[number]>[] = [
    { key: 'f', header: 'Feststellung', width: '14rem', render: (f) => <><span className="l-cell-title">{f.titel}</span><span className="l-cell-sub">{f.quelle} · <Link to={`/regulatorik-radar?nr=${f.regelwerk_nr}`}>{rw(f.regelwerk_nr).kurzname}</Link></span></> },
    { key: 'c', header: 'Container / Netz', width: '10rem', render: (f) => <span className="l-cell-sub"><code>{f.container_ziel}</code></span> },
    { key: 's', header: 'Schwere', label: 'Schweregrad', render: (f) => <Badge tone={f.schweregrad === 'schwer' ? 'bad' : 'warn'}>{f.schweregrad}</Badge> },
    { key: 'a', header: 'Alter', render: (f) => {
      const a = sc.audit[f.feststellung_id].alter_tage ?? 0
      return (
        <>
          {a >= 90 ? <Badge tone={f.schweregrad === 'schwer' ? 'bad' : 'warn'} title="älter als 90 Tage">{a} Tage</Badge> : <span className="l-cell-title">{a} Tage</span>}
          <span className="l-cell-sub">seit {dateDe(f.festgestellt_am)} · Frist {dateDe(f.frist)}</span>
        </>
      )
    } },
    { key: 'r', header: 'Verantwortlich & Maßnahme', width: '12rem', render: (f) => <><span className="l-cell-title">{f.verantwortliche_rolle}</span><span className="l-cell-sub">{f.massnahme}</span></> },
  ]
  return (
    <>
      <div className="card">
        <DataTable columns={columns} rows={open} rowKey={(f) => f.feststellung_id} empty="Keine offenen Feststellungen." />
        <p className="hint table-note">
          {closed} weitere Feststellung(en) sind geschlossen. Ampel L07: rot ab einer schweren Feststellung, gelb wenn eine leichte älter als 90 Tage ist.
        </p>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Page */

export default function RegulatorikUmsetzung() {
  const { data, error } = useCompliance()
  const net = useNetworkLive(5000)
  const [params, setParams] = useSearchParams()
  const { hash } = useLocation()
  // Jump marks (#matrix, #luecken, ...) from product cockpits and the network page: scroll there once the data has loaded
  useEffect(() => {
    if (!hash || !data) return
    const t = window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' }), 80)
    return () => window.clearTimeout(t)
  }, [hash, data])
  if (!data) return <Loading error={error} />
  const sc = scenarioOf(data, parseScenario(params.get('stichtag')))
  const live = liveChecks(data, net)
  const set = (key: string, value: string | null) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (value === null || value === '' || (key === 'stichtag' && value === 'ist')) n.delete(key); else n.set(key, value)
    return n
  }, { replace: true })
  const pv = params.get('produkt')
  const produkt = data.produkte.some((p) => p.slug === pv) ? pv : null
  const sv = params.get('schicht')
  const schicht = (data.systemgrenze.schichten.some((s) => s.id === sv) ? sv : null) as SchichtId | null
  const stv = params.get('status')
  const status = GAP_FILTER.some((g) => g.id === stv) ? stv : null
  const k = sc.kpis
  const quadranten = data.quadranten.map((q) => ({ ...q, ...sc.quadranten[q.id] }))
  const schichten = data.systemgrenze.schichten.map((s) => ({ ...s, ...sc.schichten[s.id] }))
  const tagessatz = data.meta.tagessatz_eur
  const barStyle: CSSProperties = { marginTop: 0 }

  return (
    <article className="page">
      <p className="kicker">Legals · Umsetzungsstand</p>
      <h1>
        Umsetzungsgrad {pct(k.L01.wert ?? 0)}: {int(k.L03.wert ?? 0)} Pflichten sind überfällig
        {k.L05.wert !== null ? `, der knappste Puffer bis zur nächsten Frist beträgt ${k.L05.wert} Tage` : ''}
      </h1>
      <p className="lead">
        Kennzahlen L01–L09 für die {data.systemgrenze.container} Container dieses Docker-Stacks, die Matrix je Regelwerk und
        Produkt-Container (mit Hosting-Klasse der Datenbank), Fristen mit Puffer, die priorisierten Lücken, Audit-Feststellungen
        und der Restaufwand. Einordnung der Regelwerke: <Link to="/regulatorik-radar">Regulatorik-Radar</Link>.
      </p>
      <Disclaimer text="Synthetische Umsetzungsstände, Nachweise und Audit-Feststellungen für die Container dieses lokalen Docker-Stacks; Anwendbarkeit ist Modellannahme, keine Rechtsberatung und keine Aussage über den tatsächlichen Stand eines unabhängigen B2B-FinTech-Referenzportfolios" />

      <div className="l-scenario s-filters" role="group" aria-label="Stichtags-Vorschau">
        <span className="s-filters-label">Stichtag</span>
        {data.szenarien.map((s) => (
          <button key={s.id} type="button" className="s-chip" aria-pressed={sc.id === s.id} onClick={() => set('stichtag', s.id)}>
            {s.label}{s.ohne_massnahmen && <small> · ohne Maßnahmen</small>}
          </button>
        ))}
      </div>
      {sc.ohne_massnahmen && <p className="l-scenario-note" role="status">Vorschau zum {dateDe(sc.stichtag)} ohne weitere Maßnahmen – Fristen rücken näher, Nachweise laufen ab, offene Audit-Feststellungen altern.</p>}

      <KpiTiles d={data} sc={sc} />
      <LiveAbgleich data={data} summary={live} />

      <Section title="Matrix: Regelwerk × Produkt-Container" id="matrix"
        intro="Jede Zelle zeigt den Umsetzungsgrad L01 der Anforderungen eines Regelwerks an diesen Produkt-Container und seine Datenbank. Spaltenkopf: Hosting-Klasse der Datenbank laut docker-compose.yml.">
        <Matrix d={data} sc={sc} produkt={produkt} />
        <h3 style={{ marginTop: '1.4rem' }}>L01 je Container-Schicht</h3>
        <p className="hint" style={{ margin: 0 }}>Übergreifende Anforderungen (Gateway, Monolith, Monitoring, Images) zählen in der Schicht; ein Klick zeigt die Container auf der Seite Netzwerk.</p>
        <Schichten d={data} sc={sc} />
      </Section>

      <Section title="Fristen und Puffer" id="fristen">
        <Fristen d={data} sc={sc} />
      </Section>

      <Section title="Priorisierte Lückenliste" id="luecken"
        intro="Alle noch nicht effektiv nachgewiesenen Anforderungen an die Container – zuerst überfällige, dann fristkritische, dann nach Kritikalität und Puffer.">
        <Luecken d={data} sc={sc} live={live} produkt={produkt} schicht={schicht} status={status} set={set} />
      </Section>

      <Section title="Verlauf und Soll-Pfad" id="verlauf">
        <Verlauf d={data} />
      </Section>

      <Section title="Offene Audit-Feststellungen (L07)" id="audit"
        intro={`Aus ISO-27001-, BSI-C5-/ISAE-3402- und Kundenaudits (DORA, MaRisk) an Containern und Netzen; Alter zum ${dateDe(sc.stichtag)}.`}>
        <Audit d={data} sc={sc} />
      </Section>

      <Section title="Restaufwand bis zur Konformität (L06)" id="restaufwand"
        intro={<>Personentage der offenen Anforderungen, in Euro mit {eur(tagessatz)} je PT (8 h × Verrechnungssatz aus dem Budgetmodell). Das Budget der Migration bleibt unverändert: <Link to="/roadmap">Roadmap &amp; Budget</Link>.</>}>
        <div className="grid-2">
          <ChartCard title={`${quadranten.sort((a, b) => b.restaufwand_pt - a.restaufwand_pt)[0].label} trägt den größten Restaufwand`}
            subtitle="Restaufwand je Quadrant in Personentagen und Euro"
            table={{ head: ['Quadrant', 'PT', 'Euro', 'offene Anforderungen'], rows: quadranten.map((q) => [q.label, q.restaufwand_pt, eur(q.restaufwand_pt * tagessatz), q.offene]) }}>
            <div style={barStyle}>
              <BarList ariaLabel={`Restaufwand je Quadrant: ${quadranten.map((q) => `${q.kurz} ${q.restaufwand_pt} PT`).join(', ')}`}
                items={quadranten.map((q) => ({ label: q.kurz, sub: `${q.offene} offene Anforderungen`, value: q.restaufwand_pt, display: `${q.restaufwand_pt} PT · ${eurCompact(q.restaufwand_pt * tagessatz)}` }))}
                valueLabel="Restaufwand" color={NAVY} />
            </div>
          </ChartCard>
          <ChartCard title={(() => {
            const top = [...schichten].sort((a, b) => b.restaufwand_pt - a.restaufwand_pt)[0]
            return `${top.label}: ${top.restaufwand_pt} PT offen – die meiste Arbeit liegt in dieser Schicht`
          })()}
            subtitle="Anforderungen an mehrere Schichten zählen in jeder – die Summe liegt daher über L06"
            table={{ head: ['Schicht', 'PT', 'Euro', 'offen'], rows: schichten.map((s) => [s.label, s.restaufwand_pt, eur(s.restaufwand_pt * tagessatz), s.offene]) }}>
            <BarList ariaLabel={`Restaufwand je Container-Schicht: ${schichten.map((s) => `${s.label} ${s.restaufwand_pt} PT`).join(', ')}`}
              items={schichten.map((s) => ({ label: SCHICHT_LABEL[s.id], sub: `${s.container.length} Container`, value: s.restaufwand_pt, display: `${s.restaufwand_pt} PT · ${eurCompact(s.restaufwand_pt * tagessatz)}`, href: `/netzwerk?ansicht=regulatorik&schicht=${s.id}` }))}
              valueLabel="Restaufwand" color={SERIES[0]} />
          </ChartCard>
        </div>
        <p className="hint">
          Gesamt L06: {int(k.L06.wert ?? 0)} PT ≈ {eur(k.L06.eur ?? 0)}. Daten: <a href={DOWNLOADS.complianceXlsx}>Regulatorik_Tracking.xlsx</a> (Blätter Anforderungen und Kennzahlen).
        </p>
      </Section>
    </article>
  )
}
