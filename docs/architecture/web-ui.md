# Architektur & Web-UI — pro Produkt

Angenommener Tech-Stack (Quelle: Technologie-Stack, Drive):
- **Backend:** Java 17 (Ziel 21 LTS) · Spring Boot 3.x · REST
- **Frontend:** TypeScript · React (Vite)
- **Betrieb:** Docker, Kubernetes (On-Prem/Cloud)
- **DB:** Oracle/MS SQL (im Mock durch In-Memory-Daten ersetzt)

## Prinzip

- **Modularer Monolith als Startpunkt** (spiegelt den Core Risk-Ist-Zustand; Strangler-Fig-Migration
  ist als Ziel dokumentiert — siehe ADR-0001).
- Jedes Produkt = ein klar abgegrenztes **Backend-Paket** (`io.riskplatform.products.<produkt>`):
  schlanker REST-Controller (nur Mapping), `@Service` mit der Fachlogik (portiert aus den
  Python-Mockups in `products/`, ohne Spring testbar) und Records für alle JSON-Strukturen (`*Dtos`).
- **Demo-Daten entstehen durch die Fachlogik:** feste Eingaben laufen durch dieselben Funktionen wie
  die Rechen-Endpunkte, Daten und Logik können sich daher nicht widersprechen (deterministisch, ohne Zufall).
- **Fehlerbehandlung zentral** (`io.riskplatform.common.ApiExceptionHandler`): ungültige Parameter → HTTP 400,
  unbekannte Entität oder Pfad → HTTP 404, jeweils `{"error": "<deutsche Meldung>"}`, nie ein Stacktrace.
- Jedes Produkt = eine **React-Seite** (`frontend/src/pages/<Produkt>.tsx`), die die
  Mock-Endpoints abruft und Simulationsdaten darstellt.
- **Mock-Daten** ersetzen echte DB-/Auskunftei-/KI-Zugriffe (keine Produktionsdaten).

## Struktur

Jedes Produkt ist ein eigenes **Maven-Modul**. Aus denselben Modulen entstehen zwei Betriebsformen: der
modulare Monolith (Ist) und je Produkt ein eigenständiger Service (Ziel). Welche Produkte ein Prozess bedient,
bestimmt allein der Klassenpfad – der Code der Produkte ist in beiden Formen identisch.

```
backend/                                  # Maven-Reactor, Spring Boot 3.5, Java 17
  pom.xml                                 # Eltern-POM: Module, Versionen
  common/                                 # PlatformApplication (gemeinsame Einstiegsklasse + CORS),
                                          # Validierung (Params), Rundung (Num), deutsche Formate (De),
                                          # ApiExceptionHandler (400/404 als {"error": …}),
                                          # Betriebsdaten: /api/platform/info, /api/<produkt>/service-info
  products/<produkt>/                     # je Produkt: XxxController · XxxService · XxxDtos + Unit-Tests
                                          #   target/<produkt>.jar       → Bibliothek für den Monolithen
                                          #   target/<produkt>-exec.jar  → eigenständiger Service
    trade-credit/ pos-credit/ loan-origination/ credit-underwriting/ surety-bonds/
    integration-hub/ statement-analytics/ partner-compliance/ default-scoring/ syndicate-desk/
  monolith/                               # bindet alle zehn Produkt-Module ein → target/app.jar;
                                          # ApiIntegrationTest (MockMvc) über alle Endpunkte
  Dockerfile                              # ein Rezept; Build-Argument JAR wählt Monolith oder Produkt-Service

frontend/                                 # React 18 + TypeScript + Vite, ausgeliefert von Nginx
  nginx.conf                              # API-Gateway: je Produkt eine Upstream-Gruppe, Container zuerst,
                                          # Monolith als Backup (Strangler-Fig, ADR-0001)
  src/
    App.tsx                               # Rahmen + Routing (Seiten per React.lazy, Fehlergrenze je Route, Tastenkürzel)
    shell/                                # App-Shell: nav.ts (Gruppen, Seiten, Leitfragen, Story), Sidebar, Topbar
                                          # (Brotkrumen, „Auf dieser Seite“, Live-Anzeige), CommandPalette (Strg + K),
                                          # StoryNav (Seitenfuß), Präsentationsmodus, shell.css
    api.ts · serviceMap.ts                # Fetch-Client; Live-Abfrage aller Produkte (Service-Landkarte)
    compliance.ts · legalLive.ts          # Legals: Typen und Laden von compliance.json; Live-Abgleich über das Gateway
    components/RadarPlot.tsx              # gemeinsames Radar (Technologie- und Regulatorik-Radar), tastaturbedienbar
    components/LiveAbgleich.tsx           # Karte „Technischer Live-Abgleich mit dem Docker-Netzwerk“
    pages/                                # je Produkt ein Cockpit + Querschnittsseiten (u. a. Plattform-Betrieb, Netzwerk,
                                          # RegulatorikRadar, RegulatorikUmsetzung)

docker-compose.yml                        # Gateway + Monolith; Profil „services“: ein Container je Produkt
                                          # und je Produkt eine PostgreSQL-Datenbank im eigenen Netz (ADR-0006)
deploy/db/                                # Image der Produkt-Datenbanken: PostgreSQL 17, App-Rolle, TLS (Cloud-Hosting)
deploy/docker-compose.direct.yml          # nur lokal: Direktzugriff auf die Apps über Ports 8101–8110

frontend/src/products/<Produkt>.tsx       # Fachbausteine je Produkt (Übersicht, Tabellen, Rechner) – von Cockpit und App
frontend/src/products/meta/<slug>.json    # Stammdaten je Produkt; die App liest nur ihre eigene Datei
frontend/src/app/                         # Rahmen der eigenständigen Apps (ADR-0005): Kopfzeile, vier Bildschirme,
                                          # Arbeitsliste, Betrieb mit Datenbank- und Simulationskarte, Live-Aktivität
frontend/src/apps/<slug>.tsx              # App-Definition je Produkt; scripts/build-apps.mjs baut je Produkt ein Bündel
                                          # (dist-apps/<slug>/), scripts/check-app-isolation.mjs prüft die Trennung
```

**Netze:** `edge` (nur das Gateway, veröffentlichter Port) und `backend` (intern, ohne Internetzugang) für Monolith
und Produkt-Container. **Routing:** Nginx löst die Container-Namen alle 2 s im Hintergrund neu auf (`resolve`,
Open-Source-Nginx ab 1.27.3); läuft der Container eines Produkts, bekommt er die Anfragen, sonst der Monolith – ohne
Neustart des Gateways. Eine Anfrage, die noch an einen gerade gestoppten Container geht, wartet höchstens 250 ms
(Connect-Timeout), dann antwortet der Monolith; keine Anfrage schlägt fehl (geprüft im Docker-Job der CI).
`GET /api/<produkt>/service-info` meldet, welcher Prozess (Instanz-Kennung) das Produkt gerade bedient –
seit ADR-0006 auch seine Datenbank (Container, Hosting-Klasse, Zustand, TLS, Schema-Version, Zeilen) und den Stand der
Simulation. `GET /api/<produkt>/activity` liefert die jüngsten simulierten Geschäftsvorfälle.

**Eigenständige Apps (ADR-0005):** `/apps/<produkt>/` leitet das Gateway ohne Rückfall an den Container des Produkts; der
Spring-Boot-Prozess liefert die App aus `SPRING_WEB_RESOURCES_STATIC_LOCATIONS=file:/app/ui/` aus (nur Image-Ziel
`service`). Routing in der App über den Hash (`#/liste`), damit dasselbe Bündel unter `/` und `/apps/<produkt>/` läuft.

**Datenbank je Produkt (ADR-0006):** Speicher-Schnittstelle je Produkt (`XxxStore`) mit zwei Umsetzungen – im Speicher
(Monolith, Startbestand) und JDBC (Produkt-Container, `platform.db.enabled=true`). Flyway-Migrationen unter
`db/migration/common` und `db/migration/<produkt>`; der Startbestand (`XxxStartbestand`) ist eine versionierte
Java-Migration aus derselben Quelle wie der Speicher. Die Simulation (`XxxSimulation`) ist eine reine Funktion
„Bestand → neuer Bestand plus Ereignisse“; `SimulationEngine` ruft sie alle 10 s in einer Transaktion auf.
Im Dauerbetrieb (8.640 Takte am Tag) bleibt sie stationär: Kennzahlen kehren zu den Werten des Startbestands zurück
(Zahlungsverhalten in Default Risk AI, Auskunftei-Scores in Core Trade Credit und Core Credit Underwriting, Limitbedarf in Multi-Insurer Desk), Kalender
laufen in festen Fenstern (Beginn neuer Bürgschaften in Core Surety Bonds, Geschäftsjahre bis 2026 in Statement Analytics), und Warteschlangen
werden schneller abgearbeitet als befüllt. Langlauf-Tests über 20.000 Takte sichern diese Grenzen ab (`longRun…` in den
Simulationstests der sechs Produkte).

**Monitoring** (Profil `monitoring`, Konfiguration in `deploy/monitoring/`): Jeder Prozess liefert Metriken über Spring Boot
Actuator auf Port 8081 (nicht über das Gateway erreichbar), getaggt mit `application` = `monolith` oder Produkt-Kennung.
Prometheus erfasst sie alle 5 s; Grafana zeigt das vorinstallierte Dashboard unter `/grafana/` (nur lesend); die Seite
Plattform-Betrieb fragt Prometheus über das Gateway ab (`/prometheus/api/v1/query|query_range`, nur GET). Ein
synthetischer Lastgenerator (`deploy/monitoring/traffic.sh`) sorgt für Messwerte.

**Netzwerk** (`/netzwerk`, `pages/Network.tsx`): Diagramm aller Container in logischen Ebenen (Zugang, Gateway, Ist und
Betrieb, Produkt-Container, Datenbanken, weitere Container), Netze als Flächen, Verbindungen nach Art (Gateway-Routen,
Datenbank, Messwerte, Datenquelle, Last, Startreihenfolge). Die Struktur liegt in `public/data/network.json`, erzeugt von
`scripts/build_network_map.py` aus `docker-compose.yml` (Gruppe über das Label `io.riskplatform.group`, Titel über
`io.riskplatform.title`), `nginx.conf`, `deploy/monitoring/prometheus.yml`, der Grafana-Datenquelle und dem Overlay.
Container ohne Label landen unter „Weitere Container“; `tests/test_network_map.py` schlägt fehl, solange die Karte nicht
neu erzeugt wurde. Den Live-Zustand liefert `networkLive.ts` über das Gateway (Service-Info je Produkt mit Datenbankblock,
`/api/platform/info`, Prometheus `up` und Anfragerate, `/grafana/api/health`); Container ohne messbare Quelle stehen auf
„ohne direkte Prüfung“ – Docker selbst ist nicht erreichbar. Die Ansicht „Regulatorik (Legals)“ (`?ansicht=regulatorik`,
optional `&regelwerk=<nr>`) färbt jeden Container nach dem Stand seiner Anforderungen; `?schicht=<gruppe>` hebt eine
Container-Schicht hervor, `?container=<dienst>` öffnet ihr Detail mit dem Regulatorik-Block.

**Legals** (`/regulatorik-radar`, `/regulatorik-umsetzung`; `pages/RegulatorikRadar.tsx`, `pages/RegulatorikUmsetzung.tsx`):
Regulatorik-Radar und Umsetzungsstand für die 26 Container und 13 Netze aus `docker-compose.yml`. Kein eigener Container und
keine Verbindung zu den Paar-Netzen der Datenbanken (ADR-0005, ADR-0006): Die Seiten laufen im Container `frontend`.
Soll-Stände, Nachweise, Kennzahlen L01–L09, die Stichtags-Vorschau (Ist, +6, +12 Monate ohne Maßnahmen) und der Verlauf
kommen aus `public/data/compliance.json` (Kette: `analysis/compliance_model.py` → `build_compliance_workbook.py` →
`recalc_excel.ps1` → `analyze_compliance.py`). Der Live-Abgleich (`legalLive.ts`) nutzt dieselben Gateway-Abfragen wie die
Netzwerkkarte: TLS der Cloud-Datenbanken, bestätigte TLS-Lücke der On-Prem-Datenbanken, Isolation je Produkt,
Datenbank-Verfügbarkeit und Monitoring; ohne Backend erscheint ein ruhiger Hinweis. Filter, Auswahl und Stichtag stehen in
der URL (`?quadrant=finanzaufsicht&status=ueberfaellig&betroffenheit=direkt&produkt=partner-compliance&schicht=database&stichtag=+6m&nr=1`).
Das Regulatorik-Schild in den Produkt-Cockpits sitzt nur im Dashboard-Rahmen `ProductPage.tsx`;
`scripts/check-app-isolation.mjs` verbietet `compliance.json` in den Bündeln der eigenständigen Apps.

## Bedienung & Vorführung (App-Shell)

Ziel: jede Seite in Sekunden einordnen können und den Demonstrator ohne Suchen vorführen – sachlich, im
Design-System der Management-Präsentation (Navy, Georgia, Statusfarben nur für Status).

- **Seitenleiste:** vier Gruppen mit Symbolen; die zehn Produkt-Cockpits sind einklappbar (aufgeklappt, sobald ein
  Produkt offen ist, Wahl im Browser gemerkt) und tragen je einen Punkt für den Handlungsdruck aus der Ist-Analyse.
  Unter 960 px als Schublade hinter dem Menü-Knopf (Esc schließt).
- **Kopfzeile (sticky):** Brotkrumen (Gruppe › Seite), Suche, Live-Anzeige (Erreichbarkeit der zehn Produkt-APIs über das
  Gateway alle 15 s, Median-Antwortzeit; Klick → Plattform-Betrieb) und „Präsentieren“. Darunter **„Auf dieser Seite“**:
  die Abschnitte (h2) werden automatisch aus der Seite gesammelt, der aktuelle ist hervorgehoben, ein Klick springt
  dorthin; ein Balken zeigt den Lesefortschritt. Kurznamen über `data-nav` bzw. die Section-Prop `nav`, sonst die
  Überschrift bis zum ersten Doppelpunkt, Mittelpunkt, Gedankenstrich oder zur ersten Klammer.
- **Suchen & springen (Strg + K):** Abschnitte der aktuellen Seite, alle Seiten mit Leitfrage, Produkt-Cockpits,
  19 Regelwerke (→ Regulatorik-Radar `?nr=`), 35 Technologien (→ Technologie-Radar `?nr=`) und Aktionen
  (Präsentationsmodus, Downloads). Wird erst beim ersten Öffnen geladen.
- **Story:** feste Reihenfolge Überblick → Ist-Analyse → KPI-Verlauf → Technologie-Radar → Zielarchitektur →
  Roadmap & Budget → Plattform-Betrieb → Netzwerk → Regulatorik-Radar → Umsetzungsstand → Präsentation (`shell/nav.ts`).
  Jede Seite endet mit „Zurück / Weiter“ samt Leitfrage; Produkt-Cockpits blättern durch die Produkte.
- **Präsentationsmodus:** Vollbild, ohne Seitenleiste, Story-Fortschritt in der Kopfzeile; Pfeiltasten links/rechts
  wechseln die Seite (nicht in Eingabefeldern und Diagrammen, die Pfeile selbst nutzen), Esc beendet.
- **Überblick** als Einstieg: Kernaussage mit Live-Leiste (Erreichbarkeit, Container und Netze, Antwortzeit, Anteil im
  eigenen Container), vier Kennzahlen mit Sprung zur Quelle, die Story in fünf Schritten und alle Produkt-Cockpits mit
  Handlungsdruck auf einen Blick.
- **Präsentationen** (`/praesentation`): zwei Reiter – Management-Präsentation für die Geschäftsführung und Technische
  Perspektive für die technische Leitung (`?deck=technik`), je mit Folien und Downloads. Beide Decks entstehen aus
  denselben Ergebnisdateien (`presentation/build_deck.js`, `presentation/build_tech_deck.js`, gemeinsames Design-System
  in `presentation/lib/design.js`); `presentation/export.ps1 -SlidesDir slides-tech` exportiert die Folienbilder des
  zweiten Decks, `scripts/publish_assets.py` veröffentlicht beide nach `frontend/public/slides` bzw. `slides-tech`.
- **Lange Listen** zeigen zuerst das Dringendste: die Lückenliste im Umsetzungsstand die zwölf dringendsten Lücken,
  „Alle anzeigen“ blendet den Rest ein.
- **Barrierefreiheit:** Sprunglink zum Inhalt, sichtbarer Fokus, Kürzel nur mit Modifikator bzw. im Präsentationsmodus;
  Bewegung (Einblenden, Hochzählen der Kennzahlen, Puls der Live-Anzeige) entfällt bei „Bewegung reduzieren“.

## API-Übersicht (REST, alle GET — Simulation)

Lese-Endpunkte liefern Demo-Daten, Rechen-Endpunkte (mit Query-Parametern) wenden dieselbe Fachlogik auf
eigene Eingaben an. Beträge in €, Quoten 0..1 (4 Nachkommastellen), Geldbeträge mit 2 Nachkommastellen.

| Produkt | Endpoint | Liefert (Simulation) |
|---------|----------|----------------------|
| Core Trade Credit | `/api/trade-credit/credit-limits` | Kreditentscheidung je Debitor (bestehend) |
| Core Trade Credit | `/api/trade-credit/portfolio` | Debitorenportfolio: Kennzahlen, Limitauslastung, Altersstruktur |
| Core Trade Credit | `/api/trade-credit/evaluate?revenue=&score=&daysOverdue=` | Kreditlimit in Echtzeit mit Faktoren |
| Core POS Credit | `/api/pos-credit/pos` | POS-Beispielentscheidungen (bestehend) |
| Core POS Credit | `/api/pos-credit/sites` | Baustellenlimite, POS-Anfragen je Stunde |
| Core POS Credit | `/api/pos-credit/check?site=&amount=` | Prüfung an der Warenausgabe (unbekannte Baustelle → 404) |
| Core Loan Origination | `/api/loan-origination/decisions` | STP-Entscheidungen mit Audit-Trail (bestehend) |
| Core Loan Origination | `/api/loan-origination/pipeline` | Antragsstrecke: STP-Quote, Entscheidungen je Ratingklasse |
| Core Loan Origination | `/api/loan-origination/decide?amount=&rating=&collateral=` | eine STP-Entscheidung mit Entscheidungspfad |
| Core Credit Underwriting | `/api/credit-underwriting/policies` | Underwriting/Policen (bestehend) |
| Core Credit Underwriting | `/api/credit-underwriting/underwriting` | Limitanträge, Dunkelverarbeitung je Score-Band |
| Core Credit Underwriting | `/api/credit-underwriting/underwrite?requestedLimit=&buyerScore=` | Underwriting eines Limitantrags |
| Core Surety Bonds | `/api/surety-bonds/sureties` | Bürgschaften (bestehend) |
| Core Surety Bonds | `/api/surety-bonds/portfolio` | Lebenszyklus, Avalrahmen, Fälligkeitsprofil |
| Core Surety Bonds | `/api/surety-bonds/issue?principal=&amount=&termMonths=` | Bürgschaft ausstellen (unbekannter Auftraggeber → 404) |
| Core Integration Hub | `/api/integration-hub/integrations` | SAP-IDoc → Core Risk + Auskunftei (bestehend) |
| Core Integration Hub | `/api/integration-hub/topology` | Konnektoren mit Volumen, Fehlerquote, P95-Latenz, Status |
| Core Integration Hub | `/api/integration-hub/transform?debtorNo=&name=&amount=&provider=` | IDoc → kanonisches Modell → Auskunftei-Antwort |
| Statement Analytics | `/api/statement-analytics/analyses` | Bilanzkennzahlen + Rating (bestehend; `liquidity` = Alias) |
| Statement Analytics | `/api/statement-analytics/portfolio` | Kennzahlen je Unternehmen, Peer-Median, Rating-Verteilung |
| Statement Analytics | `/api/statement-analytics/analyze?equity=&totalAssets=&ebit=&interest=&currentAssets=&currentLiab=` | Analyse eines Jahresabschlusses mit Rating-Schwellen |
| Partner Screening | `/api/partner-compliance/screenings` | Screening-Ergebnisse (bestehend) |
| Partner Screening | `/api/partner-compliance/monitoring` | Partnerüberwachung: Treffer je Liste, LkSG-Risikoklassen |
| Partner Screening | `/api/partner-compliance/screen?name=&country=` | unscharfer Abgleich gegen die (fiktive) Sanktions-/PEP-Liste |
| Default Risk AI | `/api/default-scoring/predictions` | Ausfallprognose je Unternehmen (bestehend) |
| Default Risk AI | `/api/default-scoring/portfolio` | Modellsteckbrief, Prognosen, 12-Wochen-Verlauf |
| Default Risk AI | `/api/default-scoring/predict?daysPastDue=&cancellations=&lateRatio=` | erklärbare Prognose (Beiträge, Modellversion) |
| Multi-Insurer Desk | `/api/syndicate-desk/allocations` | Limitverteilung je Kunde (bestehend) |
| Multi-Insurer Desk | `/api/syndicate-desk/portfolio` | Kapazität und Auslastung je Versicherer, Deckung je Kunde |
| Multi-Insurer Desk | `/api/syndicate-desk/allocate?totalLimit=` | Verteilung eines zusätzlichen Limits auf die freie Kapazität |
| Plattform | `/api/platform/info` | Java-/Spring-Boot-Version, Laufzeit, Heap, Anzahl Endpunkte |
