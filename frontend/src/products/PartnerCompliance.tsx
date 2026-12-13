import { useState } from 'react'
import { qs, useApi } from '../api'
import { BarList, ChartCard, ColumnChart, Meter } from '../charts'
import { int, pct, word } from '../format'
import { STATUS } from '../theme'
import { ApiState, CalcPanel, Column, DataTable, Kpi, KpiRow, Section, Select, TextInput } from '../ui'
import { BigResult, CodeBadge, LIST_TYPE, LKSG_RISK, SCREEN_STATUS, joinDe, labelOf, withFieldLabels } from './p2-shared'

/* JSON structures from backend/.../partner-compliance/PartnerComplianceDtos.java */
export interface Partner {
  name: string; country: string; sector: string; matched: boolean; status: string
  listType: string | null; closestEntry: string | null; similarity: number; lksgRisk: string
}
export interface Monitoring {
  kpis: { checked: number; hits: number; hitRate: number; openCases: number }
  partners: Partner[]
  byList: { listType: string; count: number }[]
  lksg: { risk: string; count: number }[]
}
interface Candidate { entry: string; listType: string; similarity: number }
export interface Screening {
  query: string; country: string; normalized: string; matched: boolean; status: string
  threshold: number; reviewThreshold: number; bestMatch: Candidate | null; candidates: Candidate[]
}

const RISK_COLOR: Record<string, string> = { LOW: STATUS.good, MEDIUM: STATUS.warn, HIGH: STATUS.crit }
const listLabel = (t: string | null) => (t ? LIST_TYPE[t]?.label ?? 'Liste' : '–')
const statusOfSimilarity = (s: number, threshold: number, review: number) => (s >= threshold ? 'HIT' : s >= review ? 'POSSIBLE' : 'CLEAR')

/* ------------------------------------------------------------------ Charts */

function ListChart({ m }: { m: Monitoring }) {
  const hits = m.kpis.hits
  const sorted = [...m.byList].sort((a, b) => b.count - a.count)
  const top = sorted[0]
  const tie = sorted.length > 1 && sorted[1].count === top.count
  const title = hits === 0 ? 'Keine Treffer auf den überwachten Listen'
    : tie ? `Die ${word(hits)} Treffer verteilen sich auf ${word(sorted.filter((x) => x.count > 0).length)} Listen`
      : top.count * 2 === hits ? `Die ${listLabel(top.listType)} liefert die Hälfte der ${word(hits)} Treffer`
        : `Die ${listLabel(top.listType)} liefert ${word(top.count)} der ${word(hits)} Treffer`
  return (
    <ChartCard
      title={title}
      subtitle="Bestätigte Treffer (Ähnlichkeit ≥ 85 %) je Listentyp der fiktiven Sanktions- und PEP-Liste"
      source="Mögliche Treffer (70–85 %) sind hier nicht gezählt; sie stehen als offene Prüffälle in der Partnerliste."
      table={{ head: ['Liste', 'Treffer'], rows: m.byList.map((b) => [listLabel(b.listType), int(b.count)]) }}>
      <BarList
        ariaLabel={`Treffer je Liste: ${m.byList.map((b) => `${listLabel(b.listType)} ${b.count}`).join(', ')}`}
        items={m.byList.map((b) => ({ label: listLabel(b.listType), sub: LIST_TYPE[b.listType]?.sub, value: b.count }))}
        format={int} valueLabel="Treffer" />
    </ChartCard>
  )
}

function LksgChart({ m }: { m: Monitoring }) {
  const n = m.partners.length
  const high = m.partners.filter((p) => p.lksgRisk === 'HIGH')
  const sectors = [...new Set(high.map((p) => p.sector))]
  const title = high.length
    ? `${word(high.length, true)} von ${int(n)} Geschäftspartnern tragen ein hohes LkSG-Risiko – ${sectors.length === 1 ? `alle aus der Branche ${sectors[0]}` : `alle aus ${joinDe(sectors)}`}`
    : 'Kein Geschäftspartner mit hohem LkSG-Risiko'
  return (
    <ChartCard
      title={title}
      subtitle="Geschäftspartner je Risikoklasse nach Lieferkettensorgfaltspflichtengesetz (LkSG) · höhere Einstufung aus Länder- und Branchenrisiko"
      source="Einstufung im Demonstrator: Länderliste und Branchenrisiko als Annahme, keine amtliche Bewertung"
      table={{ head: ['Risikoklasse', 'Geschäftspartner'], rows: m.lksg.map((r) => [labelOf(LKSG_RISK, r.risk), int(r.count)]) }}>
      <ColumnChart
        ariaLabel={`LkSG-Risikoklassen: ${m.lksg.map((r) => `${labelOf(LKSG_RISK, r.risk)} ${r.count}`).join(', ')}`}
        categories={m.lksg.map((r) => `Risiko ${labelOf(LKSG_RISK, r.risk)}`)}
        series={[{ key: 'n', label: 'Geschäftspartner', values: m.lksg.map((r) => r.count), colors: m.lksg.map((r) => RISK_COLOR[r.risk]) }]}
        format={int} unit="Geschäftspartner" height={230} yMax={Math.max(...m.lksg.map((r) => r.count)) + 1} />
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Partner list */

/** Columns of the partner list - in the cockpit and in the app's work list. */
export const partnerColumns: Column<Partner>[] = [
  { key: 'p', header: 'Geschäftspartner', width: '12rem', render: (p) => <><strong>{p.name}</strong><br /><small className="muted">{p.sector} · {p.country}</small></> },
  { key: 's', header: 'Prüfergebnis', render: (p) => <CodeBadge map={SCREEN_STATUS} code={p.status} /> },
  { key: 'm', header: 'Ähnlichkeit', width: '9rem', render: (p) => (
    <Meter value={p.similarity} size="sm" label={`Ähnlichkeit ${p.name}`}
      tone={SCREEN_STATUS[p.status]?.tone} thresholds={[{ value: 0.7 }, { value: 0.85 }]} />
  ) },
  { key: 'e', header: 'Ähnlichster Listeneintrag', render: (p) => (p.closestEntry
    ? <>{p.closestEntry}<br /><small className="muted">{listLabel(p.listType)}</small></>
    : <span className="muted">kein Eintrag über 70 %</span>) },
  { key: 'l', header: 'LkSG-Risiko', render: (p) => <CodeBadge map={LKSG_RISK} code={p.lksgRisk} /> },
]

/** Urgency: matches before possible matches before clear ones, within each group by similarity. */
const STATUS_RANK: Record<string, number> = { HIT: 0, POSSIBLE: 1, CLEAR: 2 }
export const byUrgency = (a: Partner, b: Partner) => (STATUS_RANK[a.status] ?? 3) - (STATUS_RANK[b.status] ?? 3) || b.similarity - a.similarity

function PartnerTable({ m }: { m: Monitoring }) {
  const rows = [...m.partners].sort((a, b) => b.similarity - a.similarity)
  const columns = partnerColumns
  const open = m.partners.filter((p) => p.status !== 'CLEAR')
  return (
    <Section title="Überwachte Geschäftspartner"
      intro={`${word(open.length, true)} Fälle warten auf Klärung durch Compliance: ${joinDe(open.map((p) => p.name))}. Marken in der Ähnlichkeit: 70 % (möglicher Treffer) und 85 % (Treffer).`}>
      <div className="card">
        <DataTable columns={columns} rows={rows} rowKey={(p) => p.name} />
      </div>
    </Section>
  )
}

/* ------------------------------------------------------------------ Calculator */

const COUNTRIES = [
  ['DE', 'Deutschland'], ['AT', 'Österreich'], ['CH', 'Schweiz'], ['NL', 'Niederlande'], ['FR', 'Frankreich'],
  ['PL', 'Polen'], ['GB', 'Vereinigtes Königreich'], ['CY', 'Zypern'], ['US', 'Vereinigte Staaten'],
  ['AE', 'Vereinigte Arabische Emirate'], ['HK', 'Hongkong'], ['CN', 'China'], ['VN', 'Vietnam'], ['TR', 'Türkei'],
].map(([value, label]) => ({ value, label: `${label} (${value})` }))
const FIELD_LABELS = { name: 'Name', country: 'Land' }
const screenPath = (name: string, country: string) => `/api/partner-compliance/screen?${qs({ name, country })}`

export function ScreenResult({ s }: { s: Screening }) {
  const c = SCREEN_STATUS[s.status]
  return (
    <div>
      <BigResult value={c?.label ?? 'unbekannt'} label={s.bestMatch ? `${listLabel(s.bestMatch.listType)} · ähnlichster Eintrag „${s.bestMatch.entry}“` : 'kein Listeneintrag mit mindestens 50 % Ähnlichkeit'}
        badge={<CodeBadge map={SCREEN_STATUS} code={s.status} />} />
      <p className="p2-explain">Verglichen wurde die normalisierte Form <strong>„{s.normalized}“</strong> ({s.country}).</p>
      {s.candidates.length > 0 ? (
        <BarList
          ariaLabel={`Kandidaten: ${s.candidates.map((x) => `${x.entry} ${pct(x.similarity)}`).join(', ')}; Treffer ab ${pct(s.threshold)}`}
          items={s.candidates.map((x) => {
            const st = statusOfSimilarity(x.similarity, s.threshold, s.reviewThreshold)
            return { label: x.entry, sub: listLabel(x.listType), value: x.similarity, status: { tone: SCREEN_STATUS[st].tone, label: SCREEN_STATUS[st].label } }
          })}
          format={pct} max={1} valueLabel="Ähnlichkeit" reference={{ value: s.threshold, label: `Treffer ab ${pct(s.threshold)}` }} />
      ) : <p className="hint">Keine Kandidaten über 50 % Ähnlichkeit – der Geschäftspartner ist unauffällig.</p>}
      <p className="hint p2-note">
        Der Abgleich toleriert Schreibvarianten und Rechtsformen: Groß- und Kleinschreibung, Satzzeichen, Umlaute (ä → ae) und
        Zusätze wie GmbH, AG, Ltd oder Limited werden vor dem Vergleich entfernt; die Ähnlichkeit misst, wie viele Zeichen
        sich unterscheiden (Levenshtein-Distanz).
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ Page */

/** Metrics and charts - overview in cockpit and app. */
export function PartnerComplianceOverview({ m }: { m: Monitoring }) {
  const possible = m.partners.filter((p) => p.status === 'POSSIBLE').length
  return (
    <>
      <KpiRow label="Kennzahlen des Partner-Screenings">
        <Kpi value={int(m.kpis.checked)} label="geprüfte Geschäftspartner" hint="laufende Überwachung gegen Sanktions- und PEP-Listen" />
        <Kpi value={int(m.kpis.hits)} label="Treffer" hint="Ähnlichkeit ≥ 85 % zu einem Listeneintrag" />
        <Kpi value={pct(m.kpis.hitRate)} label="Trefferquote" hint="Treffer je geprüftem Geschäftspartner" />
        <Kpi value={int(m.kpis.openCases)} label="offene Prüffälle"
          hint={`${int(m.kpis.hits)} Treffer und ${int(possible)} mögliche Treffer zur manuellen Klärung`} />
      </KpiRow>
      <Section title="Treffer und Lieferkettenrisiko">
        <div className="grid-2">
          <ListChart m={m} />
          <LksgChart m={m} />
        </div>
      </Section>
    </>
  )
}

/** Live calculator; initial pre-fills the fields (take-over from the app's work list) and computes immediately. */
export function PartnerComplianceCalc({ initial }: { initial?: { name?: string; country?: string } }) {
  const startName = initial?.name ?? 'Shadow Trading Limited'
  const startCountry = initial?.country ?? 'GB'
  const [name, setName] = useState(startName)
  const [country, setCountry] = useState(startCountry)
  const [path, setPath] = useState(() => screenPath(startName, startCountry))
  const calc = withFieldLabels(useApi<Screening>(path), FIELD_LABELS)
  // A country outside the selection list (e.g. from the master data) stays selectable
  const options = COUNTRIES.some((c) => c.value === country) ? COUNTRIES : [...COUNTRIES, { value: country, label: country }]
  return (
    <CalcPanel<Screening>
      title="Geschäftspartner prüfen"
      intro="Name und Land eines Geschäftspartners werden gegen die fiktive Sanktions- und PEP-Liste abgeglichen; die API liefert Prüfergebnis und bis zu drei Kandidaten."
      api={calc}
      onSubmit={() => setPath(screenPath(name, country))}
      inputs={<>
        <TextInput label="Name des Geschäftspartners" value={name} onChange={setName} hint="z. B. „Shadow Trading Limited“ oder „Erika Mustermann“" />
        <Select label="Land" value={country} onChange={setCountry} options={options} />
      </>}>
      {(s) => <ScreenResult s={s} />}
    </CalcPanel>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function PartnerComplianceCockpit() {
  const api = useApi<Monitoring>('/api/partner-compliance/monitoring')
  return (
    <>
      <ApiState api={api} what="die Überwachung der Geschäftspartner">
        {(m) => (
          <>
            <PartnerComplianceOverview m={m} />
            <PartnerTable m={m} />
          </>
        )}
      </ApiState>
      <Section title="Live-Berechnung über die REST-API">
        <PartnerComplianceCalc />
      </Section>
    </>
  )
}
