/**
 * Budget, the first 90 days and the decisions required.
 *
 * Sources (same wording as the management presentation):
 *   docs/process/README.md (90-day rhythm) · presentation/build_deck.js, slides 16 (implementation), 17 (decisions).
 * Budget figures: analysis/budget_model.py (via baseline_results.json).
 */

// Gantt rows, wave durations, milestones and the exit criterion live in analysis/roadmap_model.py and arrive via
// baseline_results.json (key "roadmap"); presentation and dashboard read the same source.

// ------------------------------------------------------------------ Budget (docs/estimation)

// Phases, cost blocks, assumptions and totals live in analysis/budget_model.py and arrive via
// baseline_results.json (key "budget"); presentation and dashboard no longer calculate separately.

export const NICHT_ENTHALTEN = 'Nicht enthalten: Risikopuffer, Parallelbetrieb von Alt- und Neusystem sowie Aufwand der Fachbereiche (Abnahmen, Regressionstests).'

export const GENAUER_DURCH: string[] = [
  'Abhängigkeits- und Code-Analyse der Core-Plattform (Komplexität, Testabdeckung)',
  'Schema- und Prozeduren-Inventar der Datenbanken (für ADR-0003)',
  'Lizenzverträge und Betriebskosten (Oracle/MS SQL)',
  'Team-Kapazität und Parallelisierung – verkürzt die Laufzeit, nicht unbedingt den Aufwand',
]

// ------------------------------------------------------------------ The first 90 days (slide 16)

export const NEUNZIG_TAGE: { tage: string; titel: string; punkte: string[] }[] = [
  {
    tage: 'Tage 1–30', titel: 'Verstehen',
    punkte: ['Architektur, Produkt-Roadmap und Kundenversprechen aufnehmen', 'Architektenrunde etablieren: Themenliste, Entscheidungsvorlage, Protokoll', 'Baseline-Messung automatisieren'],
  },
  {
    tage: 'Tage 31–60', titel: 'Erster Beitrag',
    punkte: ['Pilot-Welle entscheidungsreif aufbereiten', 'Container-Pipeline als Blaupause im Pilotteam', 'Build- und Deploy-Zeit vorher/nachher belegen'],
  },
  {
    tage: 'Tage 61–90', titel: 'Struktur',
    punkte: ['Expertenrunden produktiv aufsetzen', 'Roadmap mit der Geschäftsführung abstimmen', 'Wellen 2 und 3 mit Budget und Kapazität hinterlegen'],
  },
]

// ------------------------------------------------------------------ Decisions required (slide 17)

export const ENTSCHEIDUNG_TITEL = 'Drei Entscheidungen der Geschäftsführung ermöglichen den Start im ersten Quartal 2027'

/** The three decisions; the budget frame of the pilot comes from the analysis (budget.summen.pilot). */
export function entscheidungen(pilot: { phasen: string[]; min: number; max: number }): { titel: string; text: string }[] {
  const tsd = (v: number) => Math.round(v / 1000).toLocaleString('de-DE')
  return [
    { titel: 'Baseline verbindlich machen', text: 'KPI-Katalog mit 24 KPIs für alle 30 Module bestätigen, Messung wöchentlich automatisieren, Verantwortliche je Produkt benennen.' },
    { titel: 'Leitprinzipien beschließen', text: 'Container-first (ADR-0002), Strangler-Fig (ADR-0001) und Java 21 LTS (ADR-0004) als verbindliche Leitplanken der Architektenrunde.' },
    { titel: 'Pilot-Welle freigeben', text: `Kundenportal (GWT) und Mahnwesen als Pilot; Budgetrahmen ${pilot.phasen[0]}–${pilot.phasen[pilot.phasen.length - 1]} ca. ${tsd(pilot.min)}–${tsd(pilot.max)} T€; Ergebnisbericht nach 90 Tagen.` },
  ]
}

export const ERGEBNIS_90_TAGE = 'Pilot-Pipeline produktiv, messbarer Vorher-/Nachher-Effekt, abgestimmte Roadmap für Welle 2.'
