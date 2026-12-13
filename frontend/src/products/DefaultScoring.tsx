import { useState } from 'react'
import { qs, useApi } from '../api'
import { ChartCard, LineChart, Meter, Sparkline, Waterfall, WaterfallStep } from '../charts'
import { dec, int, pct, pct1, signed, word } from '../format'
import { ENTITY, SERIES } from '../theme'
import { ApiState, Badge, CalcPanel, Column, DataTable, Kpi, KpiRow, RangeInput, ResultRow, Section, Select } from '../ui'
import { BigResult, CodeBadge, RISK_BAND, joinDe, labelOf, shortName, withFieldLabels } from './p2-shared'

/* JSON structures from backend/.../default-scoring/DefaultScoringDtos.java */
interface Contribution { feature: string; label: string; value: number }
interface Weight { feature: string; label: string; weight: number; unit: string }
export interface Model {
  name: string; type: string; version: string; bias: number; baseProbability: number
  weights: Weight[]; elevatedThreshold: number; reviewThreshold: number
}
export interface Company {
  company: string; daysPastDue: number; cancellations: number; lateRatio: number; logit: number
  defaultProbability: number; band: string; humanReview: boolean
  contributions: Contribution[]; history: { week: string; probability: number }[]
}
export interface Portfolio { kpis: { companies: number; highRisk: number; avgProbability: number; earlyWarnings: number }; model: Model; companies: Company[] }
interface Inputs { daysPastDue: number; cancellations: number; lateRatio: number }
interface Prediction {
  inputs: Inputs; modelVersion: string; bias: number; baseProbability: number; contributions: Contribution[]
  logit: number; defaultProbability: number; band: string; humanReview: boolean
}

/** Log-odds of a probability (for the reading aid of the scale). */
const logOdds = (p: number) => Math.log(p / (1 - p))
const BAND_RANK: Record<string, number> = { LOW: 0, ELEVATED: 1, HIGH: 2 }
const plainLabel = (label: string) => label.replace(/\s*\(.*\)$/, '')
const lo = (v: number) => dec(v, 2)

/** Feature value in words, e.g. "die Ø Überfälligkeit von 40 Tagen". */
function featurePhrase(feature: string, x: Inputs): string {
  if (feature === 'daysPastDue') return `die Ø Überfälligkeit von ${dec(x.daysPastDue, 0)} Tagen`
  if (feature === 'cancellations') return x.cancellations === 1 ? 'ein stornierter Auftrag' : `${word(x.cancellations)} stornierte Aufträge`
  return `der Anteil verspäteter Zahlungen von ${pct(x.lateRatio)}`
}
/** Feature value × weight as a subtitle in the waterfall. */
function featureSub(feature: string, x: Inputs, weights: Weight[]): string {
  const w = weights.find((k) => k.feature === feature)?.weight ?? 0
  if (feature === 'daysPastDue') return `${dec(x.daysPastDue, 1)} Tage × ${dec(w, 2)}`
  if (feature === 'cancellations') return `${int(x.cancellations)} × ${dec(w, 2)}`
  return `${pct(x.lateRatio)} × ${dec(w, 1)}`
}
const inputsOf = (c: Company): Inputs => ({ daysPastDue: c.daysPastDue, cancellations: c.cancellations, lateRatio: c.lateRatio })

/** Week in which the threshold is first exceeded (below it before), otherwise null. */
function crossing(c: Company, threshold: number): number | null {
  const i = c.history.findIndex((h, k) => h.probability >= threshold && k > 0 && c.history[k - 1].probability < threshold)
  return i > 0 ? i : null
}

/* ------------------------------------------------------------------ Company list */

function CompanyList({ p, selected, onSelect }: { p: Portfolio; selected: string; onSelect: (c: string) => void }) {
  const m = p.model
  const above = p.companies.filter((c) => c.defaultProbability >= m.reviewThreshold)
  const sorted = [...p.companies].sort((a, b) => b.defaultProbability - a.defaultProbability)
  return (
    <ChartCard
      title={`${word(above.length, true)} von ${word(p.companies.length)} Unternehmen liegen über der Prüfschwelle von ${pct(m.reviewThreshold)} und gehen in die manuelle Prüfung`}
      subtitle={`Ausfallwahrscheinlichkeit in ${p.companies[0]?.history[p.companies[0].history.length - 1]?.week ?? 'der aktuellen Woche'} · Marken bei ${pct(m.elevatedThreshold)} (erhöht) und ${pct(m.reviewThreshold)} (hoch, manuelle Prüfung) · Verlauf über zwölf Wochen · Zeile wählen für die Erklärung`}
      source={`Modell „${m.name}“, Version ${m.version} · synthetische Zahlungserfahrungen`}
      table={{
        head: ['Unternehmen', 'Ø Überfälligkeit', 'Stornierungen', 'Verspätete Zahlungen', 'Ausfallwahrscheinlichkeit', 'Risikoband'],
        rows: sorted.map((c) => [c.company, `${dec(c.daysPastDue, 1)} Tage`, int(c.cancellations), pct(c.lateRatio), pct1(c.defaultProbability), labelOf(RISK_BAND, c.band)]),
      }}>
      <div className="p2-risk-head" aria-hidden="true">
        <span>Unternehmen · Zahlungserfahrung</span><span>Ausfallwahrscheinlichkeit</span><span>Einstufung</span><span>12 Wochen</span>
      </div>
      <ul className="p2-risklist">
        {sorted.map((c) => {
          const sel = c.company === selected
          return (
            <li key={c.company} className={`p2-risk${sel ? ' is-selected' : ''}`} onClick={() => onSelect(c.company)}>
              <button type="button" className="p2-risk-name" aria-pressed={sel} onClick={(e) => { e.stopPropagation(); onSelect(c.company) }}>
                <strong>{c.company}</strong>
                <small>Ø {dec(c.daysPastDue, 0)} Tage überfällig · {int(c.cancellations)} {c.cancellations === 1 ? 'Stornierung' : 'Stornierungen'} · {pct(c.lateRatio)} verspätet</small>
              </button>
              <Meter value={c.defaultProbability} format={pct1} size="sm" tone={RISK_BAND[c.band]?.tone}
                thresholds={[{ value: m.elevatedThreshold }, { value: m.reviewThreshold }]} label={`Ausfallwahrscheinlichkeit ${c.company}`} />
              <span className="p2-risk-badges">
                <CodeBadge map={RISK_BAND} code={c.band} />
                {c.humanReview && <Badge tone="bad">manuelle Prüfung</Badge>}
              </span>
              <Sparkline values={c.history.map((h) => h.probability)} labels={c.history.map((h) => h.week)} format={pct1} height={30}
                color={ENTITY.container} ariaLabel={`Verlauf ${c.company}: von ${pct1(c.history[0].probability)} auf ${pct1(c.defaultProbability)}`} />
            </li>
          )
        })}
      </ul>
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Explanation (waterfall) */

function steps(model: Model, contributions: Contribution[], x: Inputs, logit: number, p: number): WaterfallStep[] {
  return [
    { label: 'Basisrisiko', sub: `Bias ${lo(model.bias)} = ${pct1(model.baseProbability)}`, value: model.bias, kind: 'start', color: ENTITY.total },
    ...contributions.map((c) => ({ label: plainLabel(c.label), sub: featureSub(c.feature, x, model.weights), value: c.value, kind: 'delta' as const })),
    { label: 'Risiko-Score', sub: `= ${pct1(p)} Ausfallwahrscheinlichkeit`, value: logit, kind: 'total' },
  ]
}

function Explanation({ p, selected, onSelect }: { p: Portfolio; selected: string; onSelect: (c: string) => void }) {
  const c = p.companies.find((x) => x.company === selected) ?? p.companies[0]
  const m = p.model
  const x = inputsOf(c)
  const ranked = [...c.contributions].sort((a, b) => b.value - a.value)
  const top = ranked[0]
  const parts = ranked.filter((k) => k.value > 0)
  const sentence = parts.length
    ? `Am stärksten erhöht ${featurePhrase(parts[0].feature, x)} den Score (${signed(parts[0].value)})` +
      (parts.length > 1 ? `, danach ${joinDe(parts.slice(1).map((k) => `${featurePhrase(k.feature, x)} (${signed(k.value)})`))}` : '') + '.'
    : 'Keines der Merkmale erhöht den Score.'
  return (
    <ChartCard
      title={`Warum ${pct1(c.defaultProbability)}? Bei ${shortName(c.company)} trägt die ${plainLabel(top.label)} am stärksten bei (${signed(top.value)} Log-Odds)`}
      subtitle="Beitrag jedes Merkmals zum Risiko-Score in Log-Odds: Startwert ist das Basisrisiko, jeder Beitrag verschiebt den Score, die logistische Funktion übersetzt ihn in eine Wahrscheinlichkeit"
      source={`Lesehilfe der Skala: 0 Log-Odds = 50 % · ${lo(logOdds(m.reviewThreshold))} = ${pct(m.reviewThreshold)} (Prüfschwelle) · ${lo(logOdds(m.elevatedThreshold))} = ${pct(m.elevatedThreshold)}`}
      table={{
        head: ['Schritt', 'Rechnung', 'Log-Odds'],
        rows: steps(m, c.contributions, x, c.logit, c.defaultProbability).map((s) => [s.label, s.sub ?? '', s.kind === 'delta' ? signed(s.value) : lo(s.value)]),
      }}>
      <div className="p2-controls">
        <Select label="Unternehmen" value={c.company} onChange={onSelect} options={p.companies.map((k) => k.company)} />
      </div>
      <Waterfall steps={steps(m, c.contributions, x, c.logit, c.defaultProbability)} format={lo}
        axisLabel="Beitrag zum Risiko-Score (Log-Odds)"
        ariaLabel={`Erklärung für ${c.company}: Basisrisiko ${lo(m.bias)}, ${c.contributions.map((k) => `${plainLabel(k.label)} ${signed(k.value)}`).join(', ')}, Risiko-Score ${lo(c.logit)} = ${pct1(c.defaultProbability)}`} />
      <p className="p2-explain">
        Ausgangspunkt ist das Basisrisiko eines unauffälligen Unternehmens ({pct1(m.baseProbability)}). {sentence} Zusammen ergibt sich ein
        Risiko-Score von {lo(c.logit)} Log-Odds – das entspricht einer Ausfallwahrscheinlichkeit von <strong>{pct1(c.defaultProbability)}</strong>.
        {c.humanReview ? ` Weil der Wert über ${pct(m.reviewThreshold)} liegt, entscheidet ein Mensch.` : ` Der Wert liegt unter der Prüfschwelle von ${pct(m.reviewThreshold)}.`}
      </p>
    </ChartCard>
  )
}

/* ------------------------------------------------------------------ Early warning */

function EarlyWarning({ p }: { p: Portfolio }) {
  const m = p.model
  const last = (p.companies[0]?.history.length ?? 1) - 1
  const worse = p.companies.filter((c) => BAND_RANK[c.band] > BAND_RANK[bandOf(c.history[0].probability, m)])
  const crossed = worse.map((c) => ({ c, i: crossing(c, m.reviewThreshold) })).filter((x): x is { c: Company; i: number } => x.i !== null)
    .sort((a, b) => a.i - b.i)
  const weeks = p.companies[0]?.history.map((h) => h.week) ?? []
  let title = 'Kein Unternehmen hat sich im Beobachtungszeitraum verschlechtert'
  if (crossed.length) {
    const first = crossed[0]
    const rest = crossed.slice(1).map((x) => `${shortName(x.c.company)} in ${weeks[x.i]}`)
    const before = crossed.map((x) => word(last - x.i))
    title = `${shortName(first.c.company)} überschreitet die Prüfschwelle von ${pct(m.reviewThreshold)} in ${weeks[first.i]}` +
      (rest.length ? `, ${joinDe(rest)}` : '') +
      ` – ${before.join(' bzw. ')} Wochen vor dem aktuellen Stand`
  } else if (worse.length) title = `${word(worse.length, true)} Unternehmen verschlechtern sich, ohne die Prüfschwelle zu erreichen`
  const shown = worse.slice(0, 5)
  return (
    <ChartCard
      title={title}
      subtitle={`Ausfallwahrscheinlichkeit je Kalenderwoche (${weeks[0]}–${weeks[last]}) der Unternehmen, deren Risikoband sich verschlechtert hat · gestrichelt die Prüfschwelle`}
      source="Verlauf entsteht, indem dasselbe Modell auf die wöchentlichen Zahlungserfahrungen angewendet wird (synthetische Eingabereihen)"
      table={{ head: ['Woche', ...shown.map((c) => c.company)], rows: weeks.map((w, i) => [w, ...shown.map((c) => pct1(c.history[i].probability))]) }}>
      <LineChart
        x={weeks.map((w) => w.replace('KW ', 'KW '))}
        series={shown.map((c, i) => ({ key: c.company, label: shortName(c.company), color: SERIES[i], values: c.history.map((h) => h.probability) }))}
        format={pct1} axisFormat={pct} threshold={{ value: m.reviewThreshold, label: `Prüfschwelle ${pct(m.reviewThreshold)}` }}
        ariaLabel={`Frühwarnung: ${shown.map((c) => `${c.company} von ${pct1(c.history[0].probability)} auf ${pct1(c.defaultProbability)}`).join('; ')}`}
        height={280} />
    </ChartCard>
  )
}

/** Band of a probability according to the model thresholds (for the week-over-week comparison). */
function bandOf(prob: number, m: Model): string {
  return prob < m.elevatedThreshold ? 'LOW' : prob < m.reviewThreshold ? 'ELEVATED' : 'HIGH'
}

/* ------------------------------------------------------------------ Calculator */

const FIELD_LABELS = { daysPastDue: 'Ø Überfälligkeit', cancellations: 'Stornierte Aufträge', lateRatio: 'Anteil verspäteter Zahlungen' }
const predictPath = (x: Inputs) => `/api/default-scoring/predict?${qs({ daysPastDue: x.daysPastDue, cancellations: x.cancellations, lateRatio: x.lateRatio })}`
const DEFAULT_INPUTS: Inputs = { daysPastDue: 20, cancellations: 2, lateRatio: 0.3 }
const PRESETS: { label: string; x: Inputs }[] = [
  { label: 'unauffällig', x: { daysPastDue: 3, cancellations: 0, lateRatio: 0.05 } },
  { label: 'erhöht', x: DEFAULT_INPUTS },
  { label: 'hoch', x: { daysPastDue: 45, cancellations: 5, lateRatio: 0.6 } },
]

function PredictResult({ r, model }: { r: Prediction; model?: Model }) {
  const review = model?.reviewThreshold ?? 0.2
  const elevated = model?.elevatedThreshold ?? 0.05
  return (
    <div>
      <BigResult value={pct1(r.defaultProbability)} label="Ausfallwahrscheinlichkeit"
        badge={<><CodeBadge map={RISK_BAND} code={r.band} />{r.humanReview ? <Badge tone="bad">manuelle Prüfung erforderlich</Badge> : <Badge tone="ok">unter der Prüfschwelle</Badge>}</>} />
      <Meter value={r.defaultProbability} format={pct1} tone={RISK_BAND[r.band]?.tone} label="Ausfallwahrscheinlichkeit"
        thresholds={[{ value: elevated, label: pct(elevated) }, { value: review, label: pct(review) }]} />
      <ResultRow label={`Basisrisiko (Bias ${lo(r.bias)})`} value={pct1(r.baseProbability)} />
      {r.contributions.map((c) => <ResultRow key={c.feature} label={`Beitrag ${plainLabel(c.label)}`} value={signed(c.value)} />)}
      <ResultRow strong label="Risiko-Score (Log-Odds)" value={lo(r.logit)} />
      <div className={r.humanReview ? 'p2-review' : 'p2-review ok'} role="status">
        {r.humanReview
          ? <><strong>Manuelle Prüfung erforderlich.</strong> Die Wahrscheinlichkeit liegt bei oder über {pct(review)}; das System entscheidet nicht allein.</>
          : <><strong>Unter der Prüfschwelle von {pct(review)}.</strong> Eine automatisierte Weiterverarbeitung ist zulässig.</>}
      </div>
      <p className="hint p2-note">
        Protokoll dieser Antwort: Modellversion {r.modelVersion} · Eingaben {dec(r.inputs.daysPastDue, 0)} Tage, {int(r.inputs.cancellations)} {r.inputs.cancellations === 1 ? 'Stornierung' : 'Stornierungen'}, {pct(r.inputs.lateRatio)} verspätet · Beiträge und Ergebnis.
      </p>
    </div>
  )
}

/** Live calculator; initial pre-fills the sliders (take-over from the app's work list) and computes immediately. */
export function Calculator({ model, initial }: { model?: Model; initial?: Partial<Inputs> }) {
  const start: Inputs = {
    daysPastDue: initial?.daysPastDue ?? DEFAULT_INPUTS.daysPastDue,
    cancellations: initial?.cancellations ?? DEFAULT_INPUTS.cancellations,
    lateRatio: initial?.lateRatio ?? DEFAULT_INPUTS.lateRatio,
  }
  const [x, setX] = useState<Inputs>(start)
  const [path, setPath] = useState(() => predictPath(start))
  const api = withFieldLabels(useApi<Prediction>(path), FIELD_LABELS)
  const update = (next: Inputs) => { setX(next); setPath(predictPath(next)) }
  return (
    <Section title="Live-Berechnung über die REST-API">
      <CalcPanel<Prediction>
        title="Ausfallprognose für eine Zahlungshistorie"
        intro="Jede Änderung an den Reglern ruft die REST-API neu auf; die Antwort enthält Wahrscheinlichkeit, Risikoband, die Beiträge der Merkmale und die Modellversion."
        api={api}
        onSubmit={() => setPath(predictPath(x))}
        inputs={<>
          <RangeInput label="Ø Überfälligkeit" value={x.daysPastDue} min={0} max={120} step={1} format={(v) => `${int(v)} Tage`}
            onChange={(v) => update({ ...x, daysPastDue: v })} />
          <RangeInput label="Stornierte Aufträge" value={x.cancellations} min={0} max={15} step={1} format={int}
            onChange={(v) => update({ ...x, cancellations: v })} />
          <RangeInput label="Anteil verspäteter Zahlungen" value={x.lateRatio} min={0} max={1} step={0.01} format={pct}
            onChange={(v) => update({ ...x, lateRatio: v })} />
        </>}
        aside={
          <div className="p2-presets">
            <span className="hint">Beispiele:</span>
            {PRESETS.map((pr) => <button key={pr.label} type="button" className="btn small" onClick={() => update(pr.x)}>{pr.label}</button>)}
          </div>
        }>
        {(r) => <PredictResult r={r} model={model} />}
      </CalcPanel>
    </Section>
  )
}

/* ------------------------------------------------------------------ Regulation */

interface Requirement { art: string; title: string; done: string; target: string }
const AI_ACT: Requirement[] = [
  { art: 'Art. 9', title: 'Risikomanagement',
    done: 'Feste Risikobänder (5 % und 20 %); oberhalb der Prüfschwelle entscheidet kein Automatismus. Die Schwellen stehen im Modellsteckbrief der API.',
    target: 'Risikoanalyse je Modellversion (Fehlklassifikation, Drift, Missbrauch) mit Maßnahmen und Restrisiko als Teil des Release-Prozesses.' },
  { art: 'Art. 10', title: 'Daten-Governance',
    done: 'Synthetische, versionierte Demo-Daten im Repository, keine personenbezogenen Daten; die API prüft jede Eingabe auf ihren Wertebereich.',
    target: 'Herkunft, Repräsentativität und Bias-Prüfung der Trainingsdaten dokumentiert; Datenstand je Modellversion nachvollziehbar.' },
  { art: 'Art. 11', title: 'Technische Dokumentation',
    done: 'Modellsteckbrief über die REST-API (Zweck, Merkmale, Gewichte, Version, Schwellen); der Algorithmus ist zusätzlich als Python-Referenz dokumentiert.',
    target: 'Technische Dokumentation nach Anhang IV, versioniert zusammen mit Modell und Code.' },
  { art: 'Art. 12', title: 'Aufzeichnung',
    done: 'Jede Antwort enthält Eingaben, Beiträge je Merkmal und Modellversion. Eine dauerhafte Protokollierung gibt es im Demonstrator nicht.',
    target: 'Revisionssichere Protokollierung jeder Prognose mit Zeitstempel, Aufbewahrungsfrist und Zugriffsschutz.' },
  { art: 'Art. 13', title: 'Transparenz',
    done: 'Beiträge der Merkmale je Entscheidung, auf dieser Seite als Wasserfall und im Klartext erklärt.',
    target: 'Erklärung im Produkt für Sachbearbeitung und Kunden; Gebrauchsanweisung für Betreiber mit den Grenzen des Modells.' },
  { art: 'Art. 14', title: 'Menschliche Aufsicht',
    done: 'Prüfkennzeichen ab 20 %: Das Ergebnis lautet dann „manuelle Prüfung erforderlich“.',
    target: 'Vier-Augen-Freigabe, Übersteuerung mit Begründung, Rückmeldung der Entscheidungen in Training und Monitoring.' },
  { art: 'Art. 15', title: 'Genauigkeit und Robustheit',
    done: 'Unit-Tests der Modelllogik in der CI-Pipeline (Referenzwerte, Bandgrenzen, Eingabevalidierung); Python-Referenz und Java-Service liefern dieselben Werte.',
    target: 'Validierung je Release (Trennschärfe, Kalibrierung), Drift-Monitoring im Betrieb, Robustheits- und Sicherheitstests.' },
]

export function Regulation({ model }: { model?: Model }) {
  const columns: Column<Requirement>[] = [
    { key: 'a', header: 'Anforderung (EU AI Act)', width: '11rem', render: (r) => <><strong>{r.art}</strong><br />{r.title}</> },
    { key: 'd', header: 'Im Demonstrator umgesetzt', render: (r) => r.done },
    { key: 't', header: 'Zielbild im Produkt (Vorschlag)', render: (r) => r.target },
  ]
  return (
    <Section title="Nachvollziehbare KI im regulierten Umfeld" nav="Nachvollziehbare KI"
      intro="Eine Prognose, die niemand erklären kann, ist im Kreditrisiko nicht einsetzbar. Der Demonstrator zeigt, wie Erklärbarkeit, menschliche Aufsicht und Nachweise von Anfang an in die Architektur gehören.">
      <div className="grid-2">
        <div className="card">
          <h3 className="chart-title">Modellsteckbrief</h3>
          {!model ? <p className="hint">Der Steckbrief kommt aus der REST-API und erscheint, sobald sie erreichbar ist.</p> : (
          <dl className="p2-modelcard">
            <dt>Zweck</dt><dd>Frühwarnung: Ausfallwahrscheinlichkeit eines Firmenkunden aus seinen Zahlungserfahrungen</dd>
            <dt>Modelltyp</dt><dd>{model.type}</dd>
            <dt>Merkmale</dt>
            <dd>{model.weights.map((w) => <span key={w.feature}>{plainLabel(w.label)} <small>(Gewicht {dec(w.weight, 2)} {w.unit})</small><br /></span>)}</dd>
            <dt>Basisrisiko</dt><dd>Bias {lo(model.bias)} Log-Odds = {pct1(model.baseProbability)}</dd>
            <dt>Risikobänder</dt><dd>niedrig unter {pct(model.elevatedThreshold)} · erhöht bis unter {pct(model.reviewThreshold)} · hoch ab {pct(model.reviewThreshold)}</dd>
            <dt>Manuelle Prüfung</dt><dd>ab {pct(model.reviewThreshold)} Ausfallwahrscheinlichkeit</dd>
            <dt>Version</dt><dd>{model.version}</dd>
            <dt>Datenbasis</dt><dd>synthetisch und versioniert; keine echten Unternehmen, keine personenbezogenen Daten</dd>
            <dt>Ausgabe je Prognose</dt><dd>Eingaben, Beiträge je Merkmal, Risiko-Score, Wahrscheinlichkeit, Risikoband, Prüfkennzeichen, Modellversion</dd>
          </dl>
          )}
        </div>
        <div className="card">
          <h3 className="chart-title">Eine Nachweiskette wie bei regulierter Software</h3>
          <ol className="p2-chain">
            <li><strong>Anforderung</strong>Artikel des EU AI Act als Leitplanke</li>
            <li><strong>Umsetzung</strong>Funktion im System (Tabelle unten)</li>
            <li><strong>Verifikation</strong>automatisierte Tests in der CI-Pipeline</li>
            <li><strong>Nachweis</strong>Testprotokoll, Modellsteckbrief, versionierte Daten</li>
          </ol>
          <p className="p2-explain">
            Die Kette Anforderung → Umsetzung → Verifikation → Nachweis ist dieselbe Nachweiskette, die regulierte Software wie
            Medizinprodukte nach IEC 62304 verlangt; sie lässt sich auf KI-Modelle im Kreditrisiko übertragen.
          </p>
          <p className="p2-legal">
            Einordnung als Diskussionsgrundlage, keine Rechtsberatung. Die Bonitätsbewertung von Unternehmen fällt nicht automatisch
            in die Hochrisiko-Klasse des EU AI Act (Anhang III nennt die Kreditwürdigkeitsprüfung natürlicher Personen). Die
            Anforderungen an Hochrisiko-Systeme dienen hier als Leitplanke.
          </p>
        </div>
      </div>
      <div className="card">
        <DataTable columns={columns} rows={AI_ACT} rowKey={(r) => r.art} />
      </div>
    </Section>
  )
}

/* ------------------------------------------------------------------ Page */

/** Preselection: the company that exceeds the review threshold earliest, otherwise the riskiest one. */
function defaultCompany(p: Portfolio): string {
  const crossed = p.companies.map((c) => ({ c, i: crossing(c, p.model.reviewThreshold) })).filter((x) => x.i !== null)
    .sort((a, b) => (a.i as number) - (b.i as number))
  if (crossed.length) return crossed[0].c.company
  return [...p.companies].sort((a, b) => b.defaultProbability - a.defaultProbability)[0]?.company ?? ''
}

/** Metrics, risk picture and explanation - overview in cockpit and app. */
export function DefaultScoringOverview({ p }: { p: Portfolio }) {
  const [selected, setSelected] = useState<string | null>(null)
  const sel = selected ?? defaultCompany(p)
  return (
    <>
      <KpiRow label="Kennzahlen der Ausfallprognose">
        <Kpi value={int(p.kpis.companies)} label="überwachte Unternehmen" hint="wöchentliche Prognose aus Zahlungserfahrungen" />
        <Kpi value={int(p.kpis.highRisk)} label="mit hohem Risiko" hint={`Ausfallwahrscheinlichkeit ab ${pct(p.model.reviewThreshold)} – manuelle Prüfung`}
          badge={<Badge tone="bad">hoch</Badge>} />
        <Kpi value={pct1(p.kpis.avgProbability)} label="Ø Ausfallwahrscheinlichkeit" hint={`Mittelwert über ${word(p.kpis.companies)} Unternehmen`} />
        <Kpi value={int(p.kpis.earlyWarnings)} label="Frühwarnungen" hint="Risikoband in zwölf Wochen verschlechtert" />
      </KpiRow>
      <Section title="Risikobild und Erklärung">
        <CompanyList p={p} selected={sel} onSelect={setSelected} />
        <Explanation p={p} selected={sel} onSelect={setSelected} />
        <EarlyWarning p={p} />
      </Section>
    </>
  )
}

/** Content of the cockpit in the dashboard (without the page frame). */
export function DefaultScoringCockpit() {
  const api = useApi<Portfolio>('/api/default-scoring/portfolio')
  return (
    <>
      <ApiState api={api} what="die Ausfallprognosen">{(p) => <DefaultScoringOverview p={p} />}</ApiState>
      <Calculator model={api.data?.model} />
      <Regulation model={api.data?.model} />
    </>
  )
}
