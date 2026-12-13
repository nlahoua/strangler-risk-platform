/**
 * Decision records (ADRs), guiding principles and working mode of the architecture board.
 *
 * Sources (deliberately keep the content in sync):
 *   docs/architecture/adr/0001-strangler-fig.md
 *   docs/architecture/adr/0002-container-first.md
 *   docs/architecture/adr/0003-db-strategy.md
 *   docs/architecture/adr/0004-java-version-migration.md
 *   docs/architecture/README.md (target principles) · docs/process/README.md (architecture board, stakeholders)
 */

export type AdrStatus = 'Vorgeschlagen' | 'Zur Diskussion' | 'Angenommen'

export interface Adr {
  /** e.g. "ADR-0001" */
  id: string
  /** Anchor on the page /zielarchitektur, e.g. "adr-0001" */
  anchor: string
  titel: string
  status: AdrStatus
  datum: string
  betrifft?: string
  kontext: string
  /** Decision as a paragraph; for open questions use `optionen` + `empfehlung` instead. */
  entscheidung?: string
  /** Staged decision (e.g. a version path) as numbered steps. */
  schritte?: string[]
  optionen?: { titel: string; text: string }[]
  empfehlung?: { text: string; annahme: boolean }
  begruendung?: string[]
  positiv: string[]
  negativ: string[]
  hinweis?: string
  quelle: string
}

export const ADRS: Adr[] = [
  {
    id: 'ADR-0001', anchor: 'adr-0001',
    titel: 'Migration per Strangler-Fig statt Big-Bang-Rewrite',
    status: 'Vorgeschlagen', datum: '14.11.2026', betrifft: 'Core-Plattform (alle Module)',
    kontext: 'Die Core-Plattform wird seit Jahrzehnten gepflegt und ist hochgradig konfigurierbar. Ein kompletter Neuaufbau (Big-Bang) birgt hohes Risiko: Funktionsumfang, regulatorische Nachweise (MaRisk/KWG) und Kundenvertrauen wären gefährdet.',
    entscheidung: 'Migration der Plattform nach dem Strangler-Fig-Pattern: neue Funktionalität in neuen, containerisierten Services; Bestandsfunktionen werden sukzessive ersetzt, bis der alte Kern ausgedünnt ist.',
    positiv: ['Jederzeit auslieferbar', 'Geringes Risiko', 'Kontinuierlicher Nutzen'],
    negativ: ['Temporär zwei Systemwelten', 'Höherer Integrationsaufwand (Integration Hub bleibt Bindeglied)'],
    quelle: 'docs/architecture/adr/0001-strangler-fig.md',
  },
  {
    id: 'ADR-0002', anchor: 'adr-0002',
    titel: 'Container-first (Docker/Kubernetes)',
    status: 'Vorgeschlagen', datum: '14.11.2026',
    kontext: 'Die Rolle „Head of Technologie“ nennt Container-Technologie als Schwerpunkt. Statement Analytics und Partner Screening sind bereits containerisiert; der Core-Kern läuft historisch On-Prem (teils Bare-Metal/VM).',
    entscheidung: 'Jedes neue oder zu migrierende Modul wird Container-first entwickelt: Docker-Image als Artefakt, Kubernetes als Orchestrierung (On-Prem und/oder Cloud).',
    positiv: ['Reproduzierbare Builds', 'Einfaches Testen und Deployment', 'Skalierung'],
    negativ: ['Tooling- und Know-how-Aufbau', 'Betriebsmodell (Monitoring, Secrets) nötig'],
    quelle: 'docs/architecture/adr/0002-container-first.md',
  },
  {
    id: 'ADR-0003', anchor: 'adr-0003',
    titel: 'Datenbank-Strategie (Oracle/MS SQL → PostgreSQL-Option)',
    status: 'Zur Diskussion', datum: '14.11.2026',
    kontext: 'Core Risk nutzt Oracle und MS SQL (Enterprise, revisionssicher, komplexe Datenmodelle). Eine Container-/Cloud-Migration wirft die Frage auf, ob die proprietären Datenbanken beibehalten oder durch PostgreSQL ersetzt werden.',
    optionen: [
      { titel: 'Oracle/MS SQL beibehalten', text: 'Managed, on-prem oder in der Cloud – geringstes Migrationsrisiko.' },
      { titel: 'PostgreSQL', text: 'Kostengünstiger, cloud-nativ, aber Schema- und Prozeduren-Migration nötig.' },
    ],
    empfehlung: {
      text: 'Zweistufig: zunächst Datenbank beibehalten (Lift & Shift), PostgreSQL als Pilot für neue SaaS-Dienste (Statement Analytics/Partner Screening), Langfrist-Entscheidung anhand belastbarer Migrationskosten.',
      annahme: true,
    },
    positiv: ['Kein Risiko für revisionssichere Bestandsdaten in der ersten Stufe', 'Erfahrung mit PostgreSQL ohne Altschema'],
    negativ: ['Entscheidung hängt an Schema-Komplexität, gespeicherten Prozeduren und Lizenzkosten'],
    quelle: 'docs/architecture/adr/0003-db-strategy.md',
  },
  {
    id: 'ADR-0004', anchor: 'adr-0004',
    titel: 'Java-Versions-Migration (Java 17 → 21 LTS)',
    status: 'Vorgeschlagen', datum: '14.11.2026', betrifft: 'Alle Produkte (Core-Familie, Statement Analytics, Partner Screening, Multi-Insurer Desk)',
    kontext: 'Alle Produkte stehen einheitlich auf Java 17 (LTS), der aktuellen Plattform-Baseline. Ziel ist eine zukunftssichere Java-LTS für alle Produkte, ohne Big-Bang-Risiko.',
    schritte: [
      'Ist-Zustand: alle Produkte auf Java 17 (LTS) – Voraussetzung für Spring Boot 3.x und das aktuelle Ökosystem.',
      'Ziel – Java 21 (LTS): die verbreitete Mainstream-LTS (Oracle Premier Support bis 09/2028, Extended Support bis 09/2031; für Java 17 endete der Premier Support im September 2026). Java 25 (LTS, 09/2025) wird als nächster Kandidat beobachtet, aber nicht vorausgesetzt.',
    ],
    begruendung: [
      'Java 21 als Ziel: LTS-Sicherheit, neue Sprach- und Laufzeitfeatures (Pattern Matching für switch, Record Patterns, Sequenced Collections, Virtual Threads), Spring-Boot-3.x-Support, langfristige Herstellerunterstützung.',
      'Kein Sprung direkt auf 25: abwarten, bis das Ökosystem (Frameworks, Betrieb, Zulieferer) Java 25 breit trägt.',
    ],
    positiv: ['Einheitliche Toolchain', 'Sicherheits- und Support-Garantie', 'Modernere APIs'],
    negativ: ['Aufwand je Modul: Build-Migration, Dependency-Updates, Regressionstests, ggf. Anpassungen am Oracle-JDBC- und SOAP-Stack'],
    hinweis: 'Abhängigkeit: erfordert ein Build- und Dependency-Inventar je Produkt (siehe Roadmap). Im Demonstrator ist der erste Schritt umgesetzt: Die herausgelösten Produkt-Container führen denselben, für Java 17 kompilierten Code auf der Java-21-Laufzeit aus; der Monolith bleibt auf Java 17.',
    quelle: 'docs/architecture/adr/0004-java-version-migration.md',
  },
  {
    id: 'ADR-0005', anchor: 'adr-0005',
    titel: 'Oberfläche und API je Produkt aus einem Container (Self-Contained Systems)',
    status: 'Vorgeschlagen', datum: '17.11.2026', betrifft: 'Alle zehn Produkte, Gateway, Dashboard',
    kontext: 'Im Zielbild läuft jedes Produkt in einem eigenen Container – bisher aber nur das Backend. Die Oberflächen aller Produkte stecken in einer gemeinsamen Web-Anwendung; damit bleiben die Produkte im Release gekoppelt (Annahme).',
    entscheidung: 'Jedes Produkt liefert seine Oberfläche aus seinem eigenen Container aus, zusammen mit seiner REST-API. Das Gateway leitet /apps/<produkt>/ ohne Rückfall auf den Monolithen an den Container; ein Bündel je Produkt enthält nur dessen Code. Das Dashboard bleibt Analyse- und Steuerungswerkzeug.',
    positiv: ['Unabhängige Releases je Produkt', 'Verantwortungsschnitt bis zur Oberfläche', 'Ein Ausfall betrifft nur ein Produkt'],
    negativ: ['Änderungen am Design-System bauen alle zehn Images neu', 'Mehr Abstimmung über gemeinsame Bausteine'],
    hinweis: 'Alternativen: zentrale Oberfläche (Ist), Micro-Frontends zur Laufzeit, eigener UI-Container je Produkt.',
    quelle: 'docs/architecture/adr/0005-self-contained-product-apps.md',
  },
  {
    id: 'ADR-0006', anchor: 'adr-0006',
    titel: 'Eine Datenbank je Produkt-Service (Database per Service)',
    status: 'Vorgeschlagen', datum: '17.11.2026', betrifft: 'Alle zehn Produkte im Zielbild, Betrieb',
    kontext: 'Ein Produkt ist erst eigenständig, wenn es auch seine Daten selbst verantwortet. Eine gemeinsame Datenbank würde die Produkte über das Schema wieder koppeln; die Technologiefrage ist in ADR-0003 offen (Annahme).',
    entscheidung: 'Jeder Produkt-Service bekommt genau eine eigene Datenbank (PostgreSQL im Demonstrator) in einem eigenen internen Netz, mit eigener Rolle ohne Administratorrechte und Flyway-Migrationen. Fünf Datenbanken sind als On-Premises, fünf als Cloud-Hosting simuliert; Cloud-Hosting erzwingt TLS. Fällt eine Datenbank aus, ist nur ihr Produkt betroffen (HTTP 503). Der Monolith bleibt ohne Datenbank.',
    positiv: ['Entkopplung auch in den Daten', 'Begrenzter Wirkungsbereich bei Ausfällen', 'Hosting je Produkt wählbar'],
    negativ: ['Keine Joins über Produktgrenzen – Auswertungen brauchen Ereignisse oder Replikation', 'Zehn Datenbanken bedeuten mehr Betrieb (Backups, Updates)'],
    hinweis: 'Alternativen: gemeinsame Datenbank mit Schema je Produkt, ein Server mit zehn Datenbanken, eingebettete Datenbank. Oracle/MS SQL werden nicht nachgebildet (ADR-0003).',
    quelle: 'docs/architecture/adr/0006-database-per-service.md',
  },
]

/** Target principles of the architecture (docs/architecture/README.md). */
export const LEITPRINZIPIEN: { titel: string; text: string; adr?: string }[] = [
  { titel: 'Strangler-Fig', text: 'Core-Kern schrittweise entflechten statt Big-Bang-Rewrite.', adr: 'adr-0001' },
  { titel: 'Container-first', text: 'Jedes Modul als Docker-Image, Orchestrierung über Kubernetes.', adr: 'adr-0002' },
  { titel: 'Stabile Schnittstellen', text: 'Die Integration Hub bleibt Single Point of Truth für ERP, Auskunfteien und Versicherer.' },
  { titel: 'Erklärbare KI', text: 'Default Risk AI bleibt hybrid (Regeln + ML) und auditierbar gegenüber BaFin-geprüften Kunden und nach EU AI Act.' },
]

/** Working mode of the architecture board (docs/process/README.md). */
export const ARCHITEKTENRUNDE: { schritt: string; text: string }[] = [
  { schritt: 'Themenliste', text: 'Offene Architekturfragen sammeln und priorisieren – sichtbar für alle Teams.' },
  { schritt: 'Entscheidungsvorlage', text: 'Je Thema: Kontext, Optionen, Bewertung, Empfehlung, Konsequenzen.' },
  { schritt: 'Diskussion', text: 'Bedenken aufnehmen und in die Bewertung einarbeiten – getrennt von der Entscheidung.' },
  { schritt: 'Entscheidung', text: 'In der Runde oder, bei Budget- und Grundsatzfragen, durch die Geschäftsführung.' },
  { schritt: 'Protokoll und ADR', text: 'Entscheidung mit Verantwortlichen dokumentieren; Radar und Roadmap aktualisieren.' },
]

/** Principles of the change process (docs/process/README.md). */
export const CHANGE_PRINZIPIEN: string[] = [
  'Früh einbeziehen, nicht verordnen.',
  'Nutzen in Zahlen belegen (Zeit, Kosten, Risiko).',
  'Piloten statt Grundsatzdebatten.',
]

/** Stakeholders and their involvement (docs/process/README.md). */
export const STAKEHOLDER: { wer: string; rolle: string; einbindung: string }[] = [
  { wer: 'Geschäftsführung', rolle: 'Entscheidung, Budget', einbindung: 'Entscheidungsvorlagen, Roadmap' },
  { wer: 'Leitung Zentrale Softwareentwicklung', rolle: 'Sparringspartner, Kapazität', einbindung: 'Gemeinsame Priorisierung' },
  { wer: 'Architektenrunde', rolle: 'Fachliche Entscheidungen', einbindung: 'ADRs, Review-Runden' },
  { wer: 'Entwicklungsteams', rolle: 'Umsetzung', einbindung: 'Piloten, Schulungen, Pair-Programming' },
  { wer: 'Betrieb/IT', rolle: 'Betrieb der Container-Plattform', einbindung: 'Von Beginn an (Build, Deploy)' },
  { wer: 'Fachbereiche und Kunden', rolle: 'Anforderungen, Akzeptanz', einbindung: 'Demo-Termine, Release-Notes' },
]
