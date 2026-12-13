# Migrations-Roadmap & Simulation

Ziel: vom Monolithen zur containerisierten Cloud-/KI-Architektur — Schritt für Schritt,
ohne Betriebsunterbrechung.

## Phasen

| Phase | Zeithorizont | Inhalt | Erfolgskriterium |
|-------|--------------|--------|------------------|
| **P0 — Ist-Aufnahme** | Woche 1–4 | Produkt-/Architektur-/Datenbestand erfassen | Architektur-Doku & Abhängigkeitskarte |
| **P1 — Containerisierung (Lift & Shift)** | Monat 2–4 | Bestandsmodelle in Docker verpacken, Build-/Test-Pipeline | Core-Kern läuft im Container (Test) |
| **P2 — Strangler-Fig** | Monat 4–12 | Neue Services (React/TS) neben Altkern, Integration Hub als Brücke | Erste Funktion produktiv im neuen Service |
| **P3 — Orchestrierung** | Monat 6–14 | Kubernetes (On-Prem/Cloud), Observability, Secrets | HA-Deployment, automatische Skalierung |
| **P4 — Daten & KI** | Monat 12–18 | DB-Strategie, Default Risk AI/Statement Analytics-KI ausbauen | Erklärbare KI produktiv, DB-Entscheidung getroffen |
| **P5 — Konsolidierung** | Monat 18–24 | Altkern ausdünnen, Legacy-UI (Angular/GWT) ablösen | Monolith stillgelegt / stark reduziert |

## Simulationslogik

Die `products/`-Ordner enthalten **Algorithmus-Mockups** (Python), die das fachliche Verhalten
simulieren, ohne echte Produktionsdaten zu benötigen:

| Produkt | Mockup simuliert |
|---------|------------------|
| Core Trade Credit | Bonitätsprüfung + Kreditlimit (Echtzeit-Scoring) |
| Core Loan Origination | STP-Kreditentscheidung (BPMN-Workflow) |
| Core Credit Underwriting | Underwriting/Policen-Dunkelverarbeitung |
| Core Surety Bonds | Bürgschafts-Lebenszyklus (Antrag → Urkunde) |
| Core Integration Hub | Daten-Transformation (SAP-IDoc → Core-Modell) |
| Statement Analytics | Bilanzkennzahlen (HGB/IFRS) + Rating |
| Partner Screening | Sanktionslisten-Screening (PEP/Watchlist) |
| Default Risk AI | ML-Ausfallprognose (Score + Erklärung) |

## Querschnittsthema: Java-Versions-Migration

Parallel zu P0–P5 läuft der gestufte Java-Pfad **17 → 21 (LTS)** für alle Produkte
(Details: [`java-version-roadmap.md`](java-version-roadmap.md), [ADR-0004](../architecture/adr/0004-java-version-migration.md)).
Schritt 1 (Java 17) startet in P1, Schritt 2 (Java 21) wird in P4–P5 abgeschlossen.

## Wie die Simulation „Migration" zeigt

1. Jedes Mockup läuft **standalone** (Python, keine DB).
2. Der Zustand `legacy` vs. `modern` wird über eine Schnittstellen-/Architektur-Kennzeichnung
   (`containerized: true/false`) abgebildet.
3. In P2–P4 werden Mockups schrittweise von „Monolith-Funktion" auf „Service" umgestellt.
