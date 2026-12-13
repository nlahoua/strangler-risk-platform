# Produktkatalog — Risk Platform (10 Produkte)

Wo keine öffentlichen
Details vorliegen, sind Annahmen als solche gekennzeichnet *(Annahme)*.

## Überblick

| # | Produkt | Segment | Stack-Kern | Ziel-Kunden |
|---|---------|---------|-----------|-------------|
| 1 | Core Trade Credit | Enterprise | Java/Spring, React/TS (+Angular/GWT), Oracle/MS SQL, Docker/K8s | Industrie, Groß-/Energiehandel |
| 2 | Core POS Credit | Enterprise (Branche) | Core-Stack + POS (REST/SOAP) | Baustoffhandel |
| 3 | Core Loan Origination | Enterprise | Java/Spring, BPMN, K8s (HA), Oracle/MS SQL | Banken, Leasing, Factoring |
| 4 | Core Credit Underwriting | Enterprise | Java/Spring, Multi-Tenant, React/TS + Angular/GWT, REST/SOAP | Warenkreditversicherer |
| 5 | Core Surety Bonds | Enterprise | Java/Spring, BPMN, React/TS, digitale Urkunden | Kautions-/Bürgschaftsversicherer |
| 6 | Core Integration Hub | Integrationsschicht | REST, SOAP, XML, JSON, MQ, SAP-Konnektoren | Alle Plattform-Mandanten (ERP-Anbindung) |
| 7 | Statement Analytics | SaaS | Docker/K8s, Java/Spring, React/TS, KI (Default Risk AI) | KMU bis Konzern (Bilanzanalyse) |
| 8 | Partner Screening | SaaS | Docker/K8s, Java/Spring, React/TS, REST | Compliance/KYC |
| 9 | Default Risk AI | KI-Plattform | Python, MLOps, XGBoost, NN, LLM, REST | Alle (intern + Produkte) |
| 10 | Multi-Insurer Desk | Kooperation | Core-Stack, Multi-Mandanten-Hosting | WKV mit Konsortialmakler |

---

## 1) Core Trade Credit — Enterprise-Plattform
- **Aufgabe:** Zentrales Debitoren- & Kreditrisikomanagement: Bonitätsprüfung, Kreditlimits in
  Echtzeit, Konzernverflechtungen, Mahnwesen, Warenkreditversicherung (WKV).
- **Nutzen:** Minimiert Forderungsausfälle (verhindert ungedeckte Lieferungen).
- **Stack:** Java 17+/Spring · React/TypeScript (modernisiert, teils Angular/GWT) · Oracle, MS SQL · Docker, K8s.
- **Architektur-Schwerpunkt:** Monolith-Kern mit modernisierter UI-Schale.

## 2) Core POS Credit — Branchen-Edition
- **Aufgabe:** Bauobjekt-/Baustellenlimite, schnelle Bonitätsprüfung am POS.
- **Nutzen:** Sofortige Kreditentscheidung an der Warenausgabe.
- **Stack:** wie Core Trade Credit + POS-Schnittstellen (REST/SOAP) zu ERP.

## 3) Core Loan Origination — Banken, Leasing, Factoring
- **Aufgabe:** Vollautomatische Kredit-/Leasingentscheidung (STP), Rating, KWG-/MaRisk-konforme Risikosteuerung.
- **Nutzen:** Finanzierungszusage in <3 Sekunden, revisionssicher.
- **Stack:** Java, Spring, BPMN-Workflow-Engine · K8s-Cluster (HA) · Oracle/MS SQL.

## 4) Core Credit Underwriting — Warenkreditversicherer
- **Aufgabe:** Bestandsführung, Underwriting, Policen-Verwaltung inkl. Portale.
- **Nutzen:** Hohe Dunkelverarbeitungsquote (Millionen Limitanträge automatisch).
- **Stack:** Java, Spring, Multi-Tenant · React/TS (Portale), Angular/GWT · REST/SOAP.

## 5) Core Surety Bonds — Kautionsversicherer & Bürgen
- **Aufgabe:** Kompletter Bürgschafts-Lebenszyklus (Antrag → Policierung → Urkunde).
- **Nutzen:** Papierlose Sofort-Bürgschaft (digital in Minuten statt per Post).
- **Stack:** Java, Spring, BPMN · React/TS-Portale · digitale Urkunden.

## 6) Core Integration Hub — Core Integration Hub
- **Aufgabe:** Verbindet Core Risk in Echtzeit mit Kunden-ERP (SAP) + 45+ Auskunfteien (Schufa,
  Creditreform, D&B) + Versicherern (Allianz Trade, Coface, Atradius).
- **Nutzen:** Single Point of Truth — kein Systembruch.
- **Stack:** REST, SOAP, XML, JSON · Message Queues (MQ) · SAP-Konnektoren.

## 7) Statement Analytics — SaaS für Bilanzanalyse
- **Aufgabe:** Jahresabschluss-Analyse (HGB/IFRS), BWA, KDF, Liquiditätsvorschau, Peer-Group-Benchmarks.
- **Nutzen:** KI liest PDF-Bilanzen aus (Stunden → Minuten), sofort einsatzbereit.
- **Stack:** Docker, Kubernetes · Java/Spring · React/TypeScript · KI: Default Risk AI (LLMs & OCR).

## 8) Partner Screening — Partner Screening & Compliance (SaaS)
- **Aufgabe:** Compliance, KYC, Sanktionslisten-Screening (PEP/Watchlists), LkSG.
- **Nutzen:** Haftungsschutz & Gesetzeskonformität (automatisierte Überwachung).
- **Stack:** Docker, Kubernetes · Java, Spring, React, TypeScript · REST (Sanktionslisten).

## 9) Default Risk AI — KI-Plattform (Modul „Zahlungserfahrungen")
- **Aufgabe:** ML-Ausfallprognose aus Zahlungserfahrungen; LLM liest PDF-Bilanzen aus.
- **Nutzen:** Frühwarnung (Wochen vor Insolvenz) + erklärbare KI (EU AI Act/BaFin).
- **Stack:** Python, MLOps, Neuronale Netze, XGBoost, LLMs · hybride KI (Regeln+ML) · REST.

## 10) Multi-Insurer Desk — Syndicate Trade Credit Desk
- **Aufgabe:** Zentrale WKV-Steuerung über mehrere Versicherer (mit Konsortialmakler).
- **Nutzen:** Multi-Versicherer-Steuerung über ein Portal.
- **Stack:** Core-Stack (Java, Spring, Web-UI, Integration Hub) im Multi-Mandanten-Hosting.

---

## Tech-Stack auf einen Blick (Schichten)

| Schicht | Technologie |
|---------|-------------|
| Backend | Java 17 (Ziel: **21 LTS**), Spring Boot (Herzstück) |
| Frontend | TypeScript, React (neu/SaaS); Angular, GWT (Bestand) |
| Datenbank | Oracle, MS SQL |
| Infrastruktur | Docker, Kubernetes, Linux (On-Prem/Hosting/Multi-Tenant-SaaS) |
| Integration | REST, SOAP, MQ, JSON/XML — SAP + 45+ externe Datenprovider |
| KI | Python/MLOps, LLMs, XGBoost, Neuronale Netze — Default Risk AI + Statement Analytics |
| Dev-Tools | IntelliJ, Git, Maven/Gradle, Jira, Confluence |

## Annahmen & offene Punkte
- *(Annahme)* Die genaue Aufteilung „Monolith vs. Microservices" je Core-Produkt ist nicht
  öffentlich dokumentiert; modelliert als „modularer Monolith → strangler fig".
- *(Annahme)* DB-Migrationspfad (Oracle → PostgreSQL) wird als Option simuliert, nicht als Beschluss.
- **Java-Version:** Ziel ist eine zukunftssichere LTS (Java 21) für alle Produkte; Start-Baseline
  ist Java 17 (siehe [ADR-0004](../architecture/adr/0004-java-version-migration.md)
  und [Java-Roadmap](../migration/java-version-roadmap.md)).
