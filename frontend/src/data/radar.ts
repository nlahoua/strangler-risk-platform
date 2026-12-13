/**
 * Technology radar - proposal for discussion in the architecture board.
 *
 * Ratings based on publicly known information and the documents of this repository
 * (docs/architecture, docs/migration, docs/process). Entries with `annahme: true` presume something about the
 * starting situation that has to be verified internally. No assessment of internal decisions.
 */

export type QuadrantId = 'sprachen' | 'plattform' | 'daten' | 'methoden'
export type RingId = 'einsetzen' | 'erproben' | 'beobachten' | 'zurueckfahren'

export interface Quadrant { id: QuadrantId; label: string }
export interface Ring { id: RingId; label: string; en: string; regel: string }
/** Reference to an ADR, KPI, product or page; `to` = internal route (optionally with an anchor). */
export interface Bezug { label: string; to?: string }
export interface Blip {
  nr: number
  name: string
  quadrant: QuadrantId
  ring: RingId
  begruendung: string
  naechsterSchritt: string
  bezug: Bezug[]
  /** true = the rating presumes something about the starting situation */
  annahme?: boolean
}

/** Order = color order (categorical palette) and position in the radar: top right, bottom right, bottom left, top left. */
export const QUADRANTS: Quadrant[] = [
  { id: 'sprachen', label: 'Sprachen & Frameworks' },
  { id: 'plattform', label: 'Plattform & Betrieb' },
  { id: 'daten', label: 'Daten & KI' },
  { id: 'methoden', label: 'Methoden & Qualität' },
]

/** From the inside out. */
export const RINGS: Ring[] = [
  { id: 'einsetzen', label: 'Einsetzen', en: 'Adopt', regel: 'Standard für Neuentwicklung und Migration; Abweichungen nur mit Entscheidungsvorlage.' },
  { id: 'erproben', label: 'Erproben', en: 'Trial', regel: 'In einem Pilot mit Messwert einsetzen; das Ergebnis entscheidet über den Standard.' },
  { id: 'beobachten', label: 'Beobachten', en: 'Assess', regel: 'Bewerten, Prototyp bauen, Wissen aufbauen – noch kein Einsatz im Produkt.' },
  { id: 'zurueckfahren', label: 'Zurückfahren', en: 'Hold', regel: 'Keine Neuentwicklung; Bestand geordnet ablösen.' },
]

const ADR = (n: 1 | 2 | 3 | 4): Bezug => ({ label: `ADR-000${n}`, to: `/zielarchitektur#adr-000${n}` })
const ROADMAP = (label: string): Bezug => ({ label, to: '/roadmap' })
const IST: Bezug = { label: 'Ist-Analyse', to: '/ist-analyse' }
const ZIEL: Bezug = { label: 'Zielarchitektur', to: '/zielarchitektur' }
const P = (label: string, slug: string): Bezug => ({ label, to: `/${slug}` })
const KPI = (label: string): Bezug => ({ label: `KPI ${label}` })
/** Cross-reference to a regulation in the regulatory radar ("Legals" area), e.g. REG(11, 'EU AI Act'). */
const REG = (nr: number, kurzname: string): Bezug => ({ label: `Regulatorik: ${kurzname}`, to: `/regulatorik-radar?nr=${nr}` })

export const BLIPS: Blip[] = [
  // ---------------------------------------------------------------- Languages & frameworks
  {
    nr: 1, name: 'Java 21 LTS', quadrant: 'sprachen', ring: 'einsetzen',
    begruendung: 'Ziel-LTS aller Java-Produkte. Oracle Premier Support läuft bis 09/2028; für Java 17 endete er im September 2026.',
    naechsterSchritt: 'Build- und Abhängigkeitsinventar je Modul; Umstieg modulweise im Takt der Migrationswellen.',
    bezug: [ADR(4), ROADMAP('Roadmap')],
  },
  {
    nr: 2, name: 'Spring Boot', quadrant: 'sprachen', ring: 'einsetzen',
    begruendung: 'Herzstück der Java-Produkte und gemeinsame Basis für Bestand und neue Services.',
    naechsterSchritt: 'Versionsstand je Modul erfassen; Upgrades im Release-Takt statt großer Sprünge, Spring Boot 4 im Pilotmodul erproben.',
    bezug: [ADR(4)],
  },
  {
    nr: 3, name: 'React + TypeScript', quadrant: 'sprachen', ring: 'einsetzen',
    begruendung: 'Standard für neue Oberflächen; Portale und SaaS-Produkte setzen ihn bereits ein.',
    naechsterSchritt: 'Gemeinsame Komponentenbibliothek für Portale und Cockpits aufbauen.',
    bezug: [ROADMAP('Welle 1 · Pilot')],
  },
  {
    nr: 4, name: 'Virtual Threads', quadrant: 'sprachen', ring: 'erproben',
    begruendung: 'Einfacher, blockierender Code für I/O-lastige Integrationen wie die Auskunftei-Gateways – ohne reaktive Komplexität.',
    naechsterSchritt: 'Lasttest am Auskunftei-Gateway: P95-Latenz vorher/nachher; Pinning in synchronized-Blöcken unter Java 21 prüfen.',
    bezug: [P('Core Integration Hub', 'integration-hub'), KPI('P01')],
  },
  {
    nr: 5, name: 'Java 25 LTS', quadrant: 'sprachen', ring: 'beobachten',
    begruendung: 'Seit 09/2025 verfügbar. Ziel der Migration bleibt Java 21, bis Frameworks, Betrieb und Zulieferer Java 25 breit tragen.',
    naechsterSchritt: 'Kompatibilität im Pilotmodul mitprüfen; Zielversion jährlich in der Architektenrunde überprüfen.',
    bezug: [ADR(4)],
  },
  {
    nr: 6, name: 'GWT', quadrant: 'sprachen', ring: 'zurueckfahren',
    begruendung: 'Kleine Community, wenige Fachkräfte; neue Oberflächen entstehen in React. Das GWT-Kundenportal ist Pilot der Welle 1.',
    naechsterSchritt: 'Strangler: React-Frontend vor das Portal setzen und Funktionen schrittweise umziehen.',
    bezug: [ROADMAP('Welle 1 · Pilot'), P('Core Credit Underwriting', 'credit-underwriting')],
  },
  {
    nr: 7, name: 'Angular (Bestand)', quadrant: 'sprachen', ring: 'zurueckfahren', annahme: true,
    begruendung: 'Bestehende Oberflächen weiter pflegen, neue in React – ein Frontend-Stack senkt Schulungs- und Wartungsaufwand.',
    naechsterSchritt: 'Ablösung an fachliche Änderungen koppeln, kein reiner Technik-Neubau.',
    bezug: [ROADMAP('P5 Konsolidierung')],
  },
  {
    nr: 8, name: 'SOAP für neue Schnittstellen', quadrant: 'sprachen', ring: 'zurueckfahren',
    begruendung: 'Bestehende SOAP-Anbindungen an ERP und Versicherer bleiben; neue Schnittstellen entstehen als REST-API oder Ereignis.',
    naechsterSchritt: 'Schnittstellen-Richtlinie (REST, OpenAPI, Versionierung) in der Architektenrunde verabschieden.',
    bezug: [P('Core Integration Hub', 'integration-hub')],
  },

  // ---------------------------------------------------------------- Platform & operations
  {
    nr: 9, name: 'Container (Docker/OCI)', quadrant: 'plattform', ring: 'einsetzen',
    begruendung: 'Ein Artefakt für alle Umgebungen; reproduzierbare Builds sind die Grundlage jeder weiteren Modernisierung.',
    naechsterSchritt: 'Container-Blaupause (Basis-Image, Pipeline, Scans) im Pilot der Welle 1.',
    bezug: [ADR(2), REG(6, 'ISO/IEC 27001'), REG(1, 'DORA')],
  },
  {
    nr: 10, name: 'Kubernetes', quadrant: 'plattform', ring: 'einsetzen',
    begruendung: 'Bei Statement Analytics und Partner Screening bereits im Einsatz; Orchestrierung für Hochverfügbarkeit und Skalierung auch des Core-Kerns.',
    naechsterSchritt: 'Betriebsmodell mit Betrieb/IT festlegen: On-Premise, Hosting, Mandantentrennung.',
    bezug: [ADR(2), ROADMAP('P3 Orchestrierung')],
  },
  {
    nr: 11, name: 'CI/CD-Pipeline als Code', quadrant: 'plattform', ring: 'einsetzen',
    begruendung: 'Voraussetzung für häufige, risikoarme Auslieferung – gemessen an Deploy-Frequenz, Build-Dauer und Change Failure Rate.',
    naechsterSchritt: 'Eine Pipeline-Vorlage für alle Java-Module; Messung der Kennzahlen T03–T05 automatisieren.',
    bezug: [IST, KPI('T03–T05')],
  },
  {
    nr: 12, name: 'Observability (Prometheus + Grafana)', quadrant: 'plattform', ring: 'einsetzen',
    begruendung: 'Misst die KPI-Baseline automatisch statt per Tabelle und macht Service-Level sichtbar.',
    naechsterSchritt: 'Exporter für die 24 Baseline-KPIs; ein Dashboard je Produkt.',
    bezug: [IST, ROADMAP('P3 Orchestrierung'), REG(6, 'ISO/IEC 27001'), REG(1, 'DORA')],
  },
  {
    nr: 13, name: 'OpenTelemetry-Tracing', quadrant: 'plattform', ring: 'erproben',
    begruendung: 'Ende-zu-Ende-Sicht über Integration Hub, Core-Kern und Auskunfteien – dort, wo Latenz und Fehler heute schwer zuzuordnen sind.',
    naechsterSchritt: 'Tracing im Pilot über das Auskunftei-Gateway; MTTR vorher/nachher messen.',
    bezug: [P('Core Integration Hub', 'integration-hub'), KPI('R04')],
  },
  {
    nr: 14, name: 'API-Gateway und Single Sign-on', quadrant: 'plattform', ring: 'erproben',
    begruendung: 'Einheitlicher Zugang für Portale, Partner und neue Services; Voraussetzung für das Strangler-Routing.',
    naechsterSchritt: 'Gateway vor dem Kundenportal der Welle 1 einführen; Routing alt/neu je Funktion.',
    bezug: [ZIEL, ADR(1)],
  },
  {
    nr: 15, name: 'GitOps', quadrant: 'plattform', ring: 'beobachten',
    begruendung: 'Deklarative, nachvollziehbare Deployments; lohnt sich, sobald mehrere Teams auf Kubernetes ausliefern.',
    naechsterSchritt: 'Nach Welle 1 anhand der Deploy-Kennzahlen bewerten.',
    bezug: [ROADMAP('P3 Orchestrierung')],
  },
  {
    nr: 16, name: 'Service Mesh', quadrant: 'plattform', ring: 'beobachten',
    begruendung: 'Nur bei nachgewiesenem Bedarf (mTLS, Traffic-Steuerung) – ein typischer Fall von „Mode oder Trend?“.',
    naechsterSchritt: 'Anforderungen aus Welle 2 sammeln; kein Einsatz ohne Messwert.',
    bezug: [ZIEL],
  },
  {
    nr: 17, name: 'Manuelle Deployments auf VM und Bare-Metal', quadrant: 'plattform', ring: 'zurueckfahren',
    begruendung: 'Fehleranfällig, schwer nachvollziehbar und nicht messbar.',
    naechsterSchritt: 'Mit der Containerisierung (P1) für jedes migrierte Modul abschalten.',
    bezug: [ROADMAP('P1 Containerisierung'), KPI('T05')],
  },

  // ---------------------------------------------------------------- Data & AI
  {
    nr: 18, name: 'Oracle / MS SQL im Bestand', quadrant: 'daten', ring: 'einsetzen', annahme: true,
    begruendung: 'Geringstes Migrationsrisiko: Schemata und gespeicherte Prozeduren bleiben, bis belastbare Migrationskosten vorliegen.',
    naechsterSchritt: 'Schema- und Prozeduren-Inventar als Grundlage der Langfrist-Entscheidung.',
    bezug: [ADR(3)],
  },
  {
    nr: 19, name: 'Erklärbare Ausfallprognose (Gradient Boosting)', quadrant: 'daten', ring: 'einsetzen',
    begruendung: 'Bewährt für tabellarische Zahlungsdaten; jede Prognose zeigt, welche Merkmale sie treiben.',
    naechsterSchritt: 'Merkmalsbeiträge in allen Oberflächen anzeigen, die Prognosen verwenden.',
    bezug: [P('Default Risk AI', 'default-scoring'), REG(11, 'EU AI Act'), REG(2, 'KWG & MaRisk')],
  },
  {
    nr: 20, name: 'MLOps (Modellregister, Monitoring)', quadrant: 'daten', ring: 'einsetzen',
    begruendung: 'Versionierte Modelle, reproduzierbares Training und Drift-Überwachung sind Voraussetzung für Nachweise gegenüber Kunden und Aufsicht.',
    naechsterSchritt: 'Modellregister und Drift-Monitoring für Default Risk AI; Freigabeprozess je Modellversion.',
    bezug: [P('Default Risk AI', 'default-scoring'), ROADMAP('P4 Daten & KI'), REG(11, 'EU AI Act'), REG(2, 'KWG & MaRisk')],
  },
  {
    nr: 21, name: 'PostgreSQL für neue SaaS-Dienste', quadrant: 'daten', ring: 'erproben', annahme: true,
    begruendung: 'Kostengünstig und cloud-nativ; Erfahrung zuerst dort sammeln, wo kein Altschema migriert werden muss.',
    naechsterSchritt: 'Pilot in einem neuen Statement Analytics- oder Partner Screening-Dienst; Betriebsaufwand messen.',
    bezug: [ADR(3), P('Statement Analytics', 'statement-analytics')],
  },
  {
    nr: 22, name: 'LLM-gestützte Dokumentextraktion', quadrant: 'daten', ring: 'erproben',
    begruendung: 'Bilanzen und Jahresabschlüsse aus PDF in Minuten statt Stunden erfassen (Statement Analytics, Default Risk AI).',
    naechsterSchritt: 'Genauigkeit je Bilanzposition gegen manuell erfasste Abschlüsse messen; Abweichungen prüft ein Mensch.',
    bezug: [P('Statement Analytics', 'statement-analytics'), P('Default Risk AI', 'default-scoring')],
  },
  {
    nr: 23, name: 'RAG auf Produkt- und Fachwissen', quadrant: 'daten', ring: 'erproben',
    begruendung: 'Support und Entwicklung finden Konfigurationswissen der Core-Plattform schneller – mit Quellenangabe.',
    naechsterSchritt: 'Pilot mit Produktdokumentation, ohne Kundendaten; Trefferquote und Zeitersparnis messen.',
    bezug: [{ label: 'Support und Entwicklung' }],
  },
  {
    nr: 24, name: 'GraphRAG für Konzernverflechtungen', quadrant: 'daten', ring: 'beobachten',
    begruendung: 'Verflechtungen sind ein Graph; vielversprechend für Recherche und Erklärung, aber noch ohne Nutzennachweis.',
    naechsterSchritt: 'Prototyp auf synthetischen Konzerndaten; Vergleich mit klassischer Graphabfrage.',
    bezug: [P('Core Trade Credit', 'trade-credit')],
  },
  {
    nr: 25, name: 'Agentic AI und Model Context Protocol', quadrant: 'daten', ring: 'beobachten',
    begruendung: 'Agenten mit Werkzeugzugriff können Abläufe automatisieren – aber erst mit Governance: Rechte, Protokollierung, menschliche Freigabe.',
    naechsterSchritt: 'Leitplanken definieren; interner Prototyp ohne Produktivdaten.',
    bezug: [{ label: 'KI-Governance', to: '/default-scoring' }],
  },
  {
    nr: 26, name: 'Event-Streaming für die Integration Hub', quadrant: 'daten', ring: 'beobachten',
    begruendung: 'Entkoppelt Produkte und Partner; das Zielbild sieht die Integration Hub optional als Eventbus.',
    naechsterSchritt: 'Ereignisgetriebene Anbindung an einem Gateway in Welle 2 prototypisch prüfen.',
    bezug: [ZIEL, P('Core Integration Hub', 'integration-hub')],
  },
  {
    nr: 27, name: 'Black-Box-Modelle ohne Erklärung', quadrant: 'daten', ring: 'zurueckfahren',
    begruendung: 'Für Kredit- und Bonitätsentscheidungen nicht vertretbar: Kunden, Prüfer und Aufsicht brauchen nachvollziehbare Gründe.',
    naechsterSchritt: 'Erklärbarkeit als Abnahmekriterium für jedes Modell festschreiben.',
    bezug: [P('Default Risk AI', 'default-scoring'), ZIEL, REG(11, 'EU AI Act'), REG(2, 'KWG & MaRisk')],
  },

  // ---------------------------------------------------------------- Methods & quality
  {
    nr: 28, name: 'Strangler-Fig-Migration', quadrant: 'methoden', ring: 'einsetzen',
    begruendung: 'Jederzeit auslieferbar, geringes Risiko, kontinuierlicher Nutzen statt eines riskanten Neubaus.',
    naechsterSchritt: 'Blaupause im Pilot der Welle 1; Routing alt/neu über Gateway und Integration Hub.',
    bezug: [ADR(1)],
  },
  {
    nr: 29, name: 'Architecture Decision Records', quadrant: 'methoden', ring: 'einsetzen',
    begruendung: 'Entscheidungen bleiben nachvollziehbar – für Teams, Kunden-Audits und Nachfolger.',
    naechsterSchritt: 'Jede Entscheidung der Architektenrunde endet als ADR im Repository.',
    bezug: [ZIEL],
  },
  {
    nr: 30, name: 'KPI-Baseline mit DevOps-Kennzahlen', quadrant: 'methoden', ring: 'einsetzen',
    begruendung: 'Macht den Migrationsfortschritt objektiv messbar: 24 KPIs, wöchentlich, mit Ampel.',
    naechsterSchritt: 'Messung automatisieren; Verantwortliche je Produkt benennen.',
    bezug: [IST],
  },
  {
    nr: 31, name: 'SBOM und Dependency-Scanning', quadrant: 'methoden', ring: 'einsetzen', annahme: true,
    begruendung: 'Kritische CVEs und veraltete Abhängigkeiten früh erkennen. Der EU Cyber Resilience Act verlangt für ausgelieferte Software eine Stückliste (Meldepflichten ab 09/2026, volle Anwendung ab 12/2027).',
    naechsterSchritt: 'SBOM in jeder Pipeline erzeugen; kritische CVEs blockieren die Auslieferung.',
    bezug: [KPI('S01'), KPI('S02'), REG(9, 'CRA')],
  },
  {
    nr: 32, name: 'Secrets-Management', quadrant: 'methoden', ring: 'einsetzen',
    begruendung: 'Zugangsdaten gehören in einen Tresor, nicht in Code oder Konfigurationsdateien (Sollwert KPI S04: 0).',
    naechsterSchritt: 'Zentralen Secrets-Store einführen; Secret-Scanner in der Pipeline.',
    bezug: [KPI('S04'), REG(6, 'ISO/IEC 27001'), REG(1, 'DORA')],
  },
  {
    nr: 33, name: 'Testcontainers', quadrant: 'methoden', ring: 'erproben',
    begruendung: 'Integrationstests gegen echte Datenbanken und Broker im Container – reproduzierbar auf jedem Rechner.',
    naechsterSchritt: 'Im Pilotmodul einsetzen; Integration-Test-Coverage (T02) messen.',
    bezug: [KPI('T02')],
  },
  {
    nr: 34, name: 'AI-Assisted Coding mit Leitplanken', quadrant: 'methoden', ring: 'erproben',
    begruendung: 'Steigert die Produktivität messbar, wenn Review-Pflicht, Lizenz- und Datenschutzregeln gelten.',
    naechsterSchritt: 'Pilotteam mit Richtlinie; Durchlaufzeit und Fehlerrate vorher/nachher.',
    bezug: [KPI('T03'), KPI('T05')],
  },
  {
    nr: 35, name: 'Big-Bang-Rewrite', quadrant: 'methoden', ring: 'zurueckfahren',
    begruendung: 'Gefährdet Funktionsumfang, regulatorische Nachweise und Kundenvertrauen.',
    naechsterSchritt: 'Neubau-Vorschläge an den Kriterien von ADR-0001 messen.',
    bezug: [ADR(1)],
  },
]

/** Assessment criteria per technology. */
export const KRITERIEN: { titel: string; frage: string }[] = [
  { titel: 'Nutzen für Produkt und Kunde', frage: 'Welches Kundenversprechen oder welchen KPI verbessert die Technologie messbar?' },
  { titel: 'Reife und Ökosystem', frage: 'Herstellerunterstützung, Lebensdauer, Community und verfügbare Fachkräfte.' },
  { titel: 'Betrieb, Sicherheit und Regulatorik', frage: 'Betreibbar on-premise und im Hosting? Vereinbar mit ISO 27001, den Anforderungen der Kunden aus MaRisk und DORA-Verordnung sowie dem EU AI Act?' },
  { titel: 'Kompetenz und Kosten im Team', frage: 'Kann das Team sie entwickeln und betreiben? Lizenz-, Schulungs- und Wechselkosten über den Lebenszyklus.' },
]

/** Path of every technology from proposal to standard. */
export const PFAD: { schritt: string; text: string }[] = [
  { schritt: 'Bewerten', text: 'Kriterien anlegen, Alternativen vergleichen, Annahmen offenlegen.' },
  { schritt: 'Prototyp', text: 'Technische Machbarkeit in Tagen statt Monaten zeigen.' },
  { schritt: 'Pilot mit Messwert', text: 'Ein Team, ein Modul, ein KPI – vorher und nachher.' },
  { schritt: 'Akzeptanz im Team', text: 'Schulung, Pairing, Erfahrungen teilen; Bedenken in die Bewertung aufnehmen.' },
  { schritt: 'Standard', text: 'Entscheidung in der Architektenrunde, als ADR dokumentiert, Ring im Radar aktualisiert.' },
]
