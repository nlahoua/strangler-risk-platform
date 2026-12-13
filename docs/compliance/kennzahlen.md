# Legals — Regulatorik-Radar, Kennzahlen L01–L09 und Regeln

> **Zweck:** Der Bereich „Legals“ zeigt, welche aufsichts-, datenschutz-, sicherheits- und fachrechtlichen Regelwerke für
> die Software in den Containern dieses Demonstrators gelten, wie weit jedes Regelwerk umgesetzt ist und was bis wann
> fehlt. Seiten im Dashboard: **Regulatorik-Radar** (`/regulatorik-radar`) und **Umsetzungsstand**
> (`/regulatorik-umsetzung`); Verknüpfungen in **Netzwerk** (`/netzwerk?ansicht=regulatorik`), den Produkt-Cockpits, dem
> Technologie-Radar und dem Überblick.
>
> **Arbeitsmappe:** [`Regulatorik_Tracking.xlsx`](Regulatorik_Tracking.xlsx) — erzeugt mit
> `analysis/build_compliance_workbook.py`, neu berechnet mit `analysis/recalc_excel.ps1`, ausgewertet mit
> `analysis/analyze_compliance.py` → `frontend/public/data/compliance.json`.
>
> **Illustrativ:** Alle Umsetzungsstände, Nachweise und Audit-Feststellungen sind **synthetisch** (Seed 2026). Ob ein
> Regelwerk zutrifft, ist eine Modellannahme für die Container dieses Demonstrators – keine Rechtsberatung und keine
> Aussage über den tatsächlichen Stand eines unabhängigen B2B-FinTech-Referenzportfolios. Fristen und Fundstellen sind an amtlichen Quellen
> geprüft (Stand 18.11.2026, Spalte „Stand“ im Katalog).

---

## 1. Systemgrenze

Bewertet wird **ausschließlich** die Software, Konfiguration und Datenverarbeitung in den **26 Containern** und **13 Netzen**
aus [`docker-compose.yml`](../../docker-compose.yml) (Projekt `risk-platform`, Seite `/netzwerk`):

| Schicht (`io.riskplatform.group`) | Container | Merkmale im Stack |
|---|---|---|
| `gateway` – Zugang & Gateway | `frontend` | Nginx: Dashboard und API-Gateway, einziger veröffentlichter Port, Netze `edge` + `backend`; liefert auch die Legals-Seiten aus |
| `monolith` – Ist-Monolith | `backend` | alle zehn Produktmodule in einem Prozess, ohne Datenbank (Rückfall im Strangler-Muster) |
| `product` – Produkt-Container | `trade-credit` … `syndicate-desk` (10) | eigener Prozess je Produkt mit REST-API und App unter `/apps/<slug>/` (ADR-0005) |
| `database` – Datenbank-Container | `db-<produkt>` (10) | PostgreSQL 17 je Produkt im 1:1-Paar-Netz `db-<produkt>` (`internal: true`, kein Port, ADR-0006) |
| `monitoring` – Betrieb & Monitoring | `prometheus`, `grafana`, `traffic`, `ki-auditor` | Actuator-Metriken auf Port 8081 nur im Netz `backend`; der KI-Auditor (Telemetrie-Airlock, nur Metadaten) erreicht Online-LLMs ausschließlich über das Netz `llm-egress` |

**Hosting-Klassen** (`PLATFORM_DB_HOSTING`): On-Premises (`sslmode=disable`) für Core Trade Credit, Core POS Credit,
Core Loan Origination, Core Surety Bonds, Core Integration Hub; Cloud-Hosting (`DB_TLS=required`, `sslmode=require`) für Core Credit Underwriting, Statement Analytics,
Partner Screening, Default Risk AI, Multi-Insurer Desk. Cloud-Regelwerke (BSI C5, EU Data Act) betreffen genau diese fünf Paare.

Organisatorische Pflichten außerhalb der Container (Registrierung beim BSI, Schulungsnachweise, Register) erscheinen nur
als Kontext: Status `nicht_anwendbar` mit Pflichtbegründung, sie zählen in keiner Kennzahl.

**Architektur:** Es gibt **keinen eigenen Legals-Container** und keine Verbindung zu den Paar-Netzen der Datenbanken
(ADR-0005, ADR-0006). Soll-Stände, Nachweise und Kennzahlen kommen aus der Excel-Kette; der **Live-Abgleich** im Browser
nutzt dieselben Abfragen über das Gateway wie die Seite Netzwerk (`/api/<produkt>/service-info`, `/api/platform/info`,
`/prometheus/api/v1/query`, `/grafana/api/health`). Ohne laufendes Backend zeigen die Seiten einen ruhigen Hinweis und den
Stand der Arbeitsmappe.

---

## 2. Datenmodell und Arbeitsmappe

| Blatt | Inhalt | Eingabe / Formel |
|---|---|---|
| `Info` | Systemgrenze, Regeln, Erzeugung | – |
| `Regelwerke` | 19 Regelwerke: Quadrant, Betroffenheit, Produkte, Container-Schichten, Hosting-Scope, amtliche Quelle mit Stand, Annahme/Beobachten, Nachweis-Gültigkeit, Begründung, nächster Schritt, Rolle, Bezug zum Technologie-Radar | Eingabe; berechnet L01–L05, Ring, Status |
| `Pflichtenpakete` | 30 Pakete mit eigenem Anwendungsdatum (`Gilt_ab`, leer = Beobachten), Meldepflicht, Meldefrist, Prozess, Übungsdatum | Eingabe; berechnet Restaufwand, Bedarf, Puffer, Meldefähigkeit |
| `Anforderungen` | 124 Anforderungen (121 anwendbar) an **konkrete Container** (Spalte `Container`, Dienstnamen wie in `docker-compose.yml`) mit `Container_Ziel` (Endpunkt, Konfiguration), Kritikalität, Roh-Status, Nachweisart, Umsetzungsdaten, Restaufwand, Rolle, KPI-Bezug, Live-Prüfung | Eingabe; berechnet effektiven Status, Gewicht, Erfüllung, L03/L04, Schicht- und Produktzuordnung, Nachweisgültigkeit je Verlaufsmonat |
| `Nachweise` | Log aller Nachweise (Erstnachweis und jährliche Wiederholungen) | Eingabe; maßgeblich ist der jüngste Nachweis am oder vor dem Stichtag |
| `Audit_Feststellungen` | Feststellungen aus ISO-27001-, BSI-C5-/ISAE-3402- und Kundenaudits (DORA, MaRisk) an Containern und Netzen | Eingabe; berechnet „offen am Stichtag“ und Alter |
| `Kennzahlen` | Parameter (B4 Stichtag, B5 Kapazität 15 PT/Monat, B6 Tagessatz 880 €/PT, B7 Fristfenster 180 Tage, B8 Puffer-Schwelle 30 Tage), L01–L09 gesamt, je Quadrant, je Container-Schicht, je Produkt-Container und die Matrix Regelwerk × Produkt | nur Formeln |
| `Verlauf` | L01–L04 an zwölf Monatsständen bis zum Stichtag (SUMPRODUCT über Nachweis-Log und Umsetzungsdaten) und der Soll-Pfad | Formeln; Soll-Pfad aus `compliance_model.verlauf()` |

Formeln sind mit englischen Funktionsnamen gespeichert (`_xlfn.XLOOKUP`, `_xlfn.MINIFS`, `_xlfn.MAXIFS`, `SUMIFS`,
`COUNTIFS`, `SUMPRODUCT`, `EDATE`). Ein anderer Stichtag in `Kennzahlen!B4` rechnet die gesamte Mappe neu.

---

## 3. Effektiver Status und Nachweisablauf

- **Erfüllung** je effektivem Status: `nachgewiesen` 1,0 · `umgesetzt_ohne_nachweis` 0,5 · `in_umsetzung` 0,25 · `offen` 0.
- **Gewicht** je Kritikalität: hoch 3 · mittel 2 · niedrig 1. `nicht_anwendbar` zählt weder im Zähler noch im Nenner.
- **Nachweisablauf:** Ein Nachweis gilt `nachweis_gueltigkeit_monate` (Standard 12 = 365 Tage; HGB/GoBD und eIDAS 24 =
  730 Tage). Ist der Roh-Status `nachgewiesen`, der jüngste Nachweis am oder vor dem Stichtag aber älter oder fehlt er,
  ist der **effektive Status** `umgesetzt_ohne_nachweis` (0,5) mit Restaufwand `max(restaufwand_pt; 2)` PT.
- Die Regel wirkt auf alle Kennzahlen L01–L09 und auf den Status je Regelwerk.

---

## 4. Kennzahlen

| ID | Kennzahl | Berechnung | Einheit | Soll | Ampel (grün · gelb · rot) |
|---|---|---|---|---|---|
| **L01** | Umsetzungsgrad (gewichtet) | Σ(Gewicht × Erfüllung) / Σ Gewicht über alle anwendbaren Anforderungen – gesamt, je Quadrant, Regelwerk, Paket, Produkt-Container (inkl. Datenbank), Container-Schicht | % | 100 % | ≥ 95 % · 80–< 95 % · < 80 % |
| **L02** | Nachweisquote | effektiv nachgewiesen / (nachgewiesen + umgesetzt ohne Nachweis); Nenner 0 → 0 % | % | 100 % | ≥ 95 % · 80–< 95 % · < 80 % |
| **L03** | Überfällige Pflichten | anwendbare Anforderungen, deren Paket am Stichtag gilt (`Gilt_ab ≤ Stichtag`) und die effektiv nicht nachgewiesen sind | Anzahl | 0 | 0 · – · ≥ 1 |
| **L04** | Fristkritische Lücken | effektiv nicht nachgewiesen und Paket gilt in 1–180 Tagen; bereits geltende Pakete zählen nur in L03 | Anzahl | 0 | 0 · 1–3 · > 3 |
| **L05** | Zeitpuffer bis zur Frist | je offenem Paket mit Frist: (Gilt_ab − Stichtag) − RUNDEN(Restaufwand / Kapazität × 30); L05 = Minimum der Pakete mit künftiger Frist; Pakete ohne Termin ohne Wert | Tage | ≥ 30 | ≥ 30 · 0–29 · < 0 |
| **L06** | Restaufwand bis zur Konformität | Σ effektiver Restaufwand der nicht nachgewiesenen Anforderungen; Euro mit 8 × `VERRECHNUNGSSATZ_EUR_H` = 880 €/PT aus `analysis/budget_model.py` (Budget bleibt unverändert) | PT, € | – | Information |
| **L07** | Offene Audit-Feststellungen | offen am Stichtag (festgestellt ≤ Stichtag, nicht geschlossen), getrennt nach schwer/leicht, Alter = Stichtag − Feststellungsdatum | Anzahl, Tage | 0 schwer, leichte < 90 Tage | 0 schwer und alle leichten < 90 Tage · 0 schwer, eine leichte ≥ 90 Tage · ≥ 1 schwer |
| **L08** | Meldefähigkeit | Anteil der Meldepflicht-Pakete (DSGVO Art. 33, NIS-2, CRA Art. 14, DORA-Vorfälle) mit dokumentiertem Prozess **und** Übung ≤ 365 Tage vor dem Stichtag | % | 100 % | ≥ 95 % · 80–< 95 % · < 80 % |
| **L09** | Konforme Produkte | Produkt-Container (inkl. `db-<produkt>`), deren L01 über alle zutreffenden Regelwerke ≥ 95 % und L03 = 0 ist | x von 10 | 10 | 10 · 8–9 · < 8 |

**Lesart L09:** Künftige Pflichten zählen bereits mit (z. B. SBOM nach CRA ab 11.12.2027). Am Standard-Stichtag ist daher
kein Produkt vollständig konform; zusätzlich zeigt das Dashboard, wie viele Produkte ohne überfällige Pflicht sind.

---

## 5. Status, Ring und Stichtags-Vorschau

**Status je Regelwerk** – Prüfreihenfolge, die erste zutreffende Regel gilt:

1. **überfällig** (rot): L03 des Regelwerks ≥ 1.
2. **gefährdet** (gelb): ein offenes Paket hat Puffer < 30 Tage **oder** L04 ≥ 1 bei L01 < 80 %.
3. **erfüllt** (grün): L01 ≥ 95 % und nicht „beobachten“.
4. **im Plan** (blau): alle übrigen.

**Ring** am Stichtag: `beobachten = WAHR` → Beobachten. Sonst ist das **früheste noch offene Pflichtenpaket** maßgeblich
(sind alle nachgewiesen: das jüngste geltende): Frist erreicht → **Gilt**, in ≤ 365 Tagen → **Gilt bald**, später →
**Später**; ohne Termin → Beobachten.

**Stichtags-Vorschau:** `compliance.json` enthält drei Szenarien – Ist (18.11.2026), +6 Monate (18.05.2027) und +12 Monate
(18.11.2027) – jeweils **ohne weitere Maßnahmen**: Pakete rücken in innere Ringe, Nachweise laufen ab, Audit-Feststellungen
altern. Die Seiten schalten über `?stichtag=+6m` bzw. `+12m` um.

**Verlauf und Soll-Pfad:** L01–L04 an zwölf Monatsständen. Der Soll-Pfad lässt jedes Paket von seinem Stand im ersten
Monat linear bis zu seiner Frist auf 100 % steigen; bereits geltende Pakete sollen von Beginn an erfüllt sein, Pakete ohne
Termin folgen dem Ist.

---

## 6. Live-Abgleich mit dem laufenden Stack

| Prüfung | Quelle | Bedeutung |
|---|---|---|
| `cloud_db_tls` | Service-Info der fünf Cloud-Produkte | Datenbankverbindung mit TLS → dokumentierter Nachweis bestätigt; ohne TLS → Abweichung |
| `onprem_db_tls_gap` | Service-Info der fünf On-Prem-Produkte | ohne TLS (`sslmode=disable`) → dokumentierte Lücke live bestätigt; mit TLS → Nachweis nachziehen |
| `service_isolation` | Service-Info aller Produkte | eigener Container mit eigener Datenbank oder Strangler-Rückfall im Monolithen |
| `db_availability` | Datenbankblock der Service-Info | alle gestarteten Produktdatenbanken melden UP; `docker compose stop db-partner-compliance` schlägt sofort auf Warnung um |
| `monitoring_active` | Prometheus `up`, Grafana-Health | beide antworten im Netz `backend`; Profil „monitoring“ nicht gestartet → nicht prüfbar |

Anforderungen mit einer Live-Prüfung (Spalte `Live_Check`) zeigen im Radar und in der Lückenliste ein Live-Badge.

---

## 7. Katalog am Standard-Stichtag 18.11.2026

⚠ = Rechtsstand oder Betroffenheit beruhen auf einer Annahme (Hinweis im Detailbereich und in der Arbeitsmappe).

| Nr. | Regelwerk | Quadrant | Betroffenheit | Pakete (gilt ab) | Ring · Status · L01 | Stand der amtlichen Quelle |
|---|---|---|---|---|---|---|
| 1 | DORA | Finanzaufsicht | indirekt über Kunden | P1: 17.01.2025 | Gilt · überfällig · L01 62 % | [ABl. L 333 vom 27.12.2022 · anwendbar seit 17.01.2025](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) |
| 2 | KWG & MaRisk | Finanzaufsicht | indirekt über Kunden | P1: 01.01.2024 | Gilt · erfüllt · L01 100 % | [Fassung vom 29.06.2023, anzuwenden seit 01.01.2024 · überarbeitet durch RS 06/2024 (BA)](https://www.bafin.de/SharedDocs/Downloads/DE/Rundschreiben/dl_rs_05_2023_MaRisk_pdf_BA.pdf?__blob=publicationFile&v=2) |
| 3 | EBA/GL/2020/06 ⚠ | Finanzaufsicht | Produktfunktion | P1: 30.06.2021<br>P2: 11.01.2027 | Gilt bald · gefährdet · L01 62 % | [anwendbar seit 30.06.2021 · ESG: EBA/GL/2025/01 vom 08.01.2025](https://www.eba.europa.eu/activities/single-rulebook/regulatory-activities/credit-risk/guidelines-loan-origination-and-monitoring) |
| 4 | VAG & Solvency II | Finanzaufsicht | indirekt über Kunden | P1: 01.01.2016<br>P2: 30.01.2027 | Gilt bald · im Plan · L01 83 % | [in Kraft seit 28.01.2025 · Umsetzung bis 29.01.2027 · anwendbar ab 30.01.2027](https://eur-lex.europa.eu/eli/dir/2025/2/oj) |
| 5 | BAIT/VAIT ⚠ | Finanzaufsicht | indirekt über Kunden | P1: ohne Termin | Beobachten · im Plan · L01 45 % | [Fassung vom 16.12.2024 · vollständige Aufhebung mit Ablauf des 31.12.2026](https://www.bafin.de/SharedDocs/Veroeffentlichungen/DE/Rundschreiben/2017/rs_1710_ba_BAIT.html) |
| 6 | ISO/IEC 27001 ⚠ | Cyber | direkt | P1: 31.10.2025<br>P2: 31.05.2027 | Gilt bald · im Plan · L01 66 % | [ISO/IEC 27001:2022 · Übergangsfrist der Fassung 2013 endete am 31.10.2025](https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Standards-und-Zertifizierung/Zertifizierung-und-Anerkennung/Zertifizierung-von-Managementsystemen/ISO-27001-Basis-IT-Grundschutz/iso-27001-basis-it-grundschutz_node.html) |
| 7 | BSI C5 & ISAE 3402 ⚠ | Cyber | indirekt über Kunden | P1: 17.01.2025<br>P2: 01.06.2027 | Gilt bald · im Plan · L01 62 % | [C5:2026 · Typ-2-Prüfzeiträume ab 01.06.2027](https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Informationen-und-Empfehlungen/Empfehlungen-nach-Angriffszielen/Cloud-Computing/Kriterienkatalog-C5/C5_2025/C5_2025_node.html) |
| 8 | NIS-2 ⚠ | Cyber | direkt | P1: 06.12.2025 | Gilt · erfüllt · L01 100 % | [NIS2UmsuCG in Kraft seit 06.12.2025 · Registrierung bis 06.03.2026](https://eur-lex.europa.eu/eli/dir/2022/2555/oj) |
| 9 | CRA | Cyber | direkt | P1: 11.09.2026<br>P2: 11.12.2027 | Gilt · überfällig · L01 24 % | [in Kraft seit 10.12.2024 · Meldepflichten ab 11.09.2026 · vollständig ab 11.12.2027](https://eur-lex.europa.eu/eli/reg/2024/2847/oj) |
| 10 | DSGVO & BDSG | Daten & KI | direkt | P1: 25.05.2018 | Gilt · erfüllt · L01 100 % | [DSGVO anwendbar seit 25.05.2018 · Verhältnis von § 31 BDSG zu Art. 22 DSGVO nach EuGH C-634/21 offen](https://www.gesetze-im-internet.de/bdsg_2018/__31.html) |
| 11 | EU AI Act ⚠ | Daten & KI | Produktfunktion | P1: 02.02.2025<br>P2: 02.12.2027 | Später · im Plan · L01 59 % | [geändert durch VO (EU) 2026/1744 (Digital-Omnibus) · Anhang III ab 02.12.2027](https://eur-lex.europa.eu/eli/reg/2024/1689/oj) |
| 12 | EU Data Act | Daten & KI | direkt | P1: 12.09.2025<br>P2: 12.01.2027 | Gilt bald · gefährdet · L01 58 % | [anwendbar seit 12.09.2025 · Wechselentgelte entfallen ab 12.01.2027 (Art. 29)](https://eur-lex.europa.eu/eli/reg/2023/2854/oj) |
| 13 | HGB/IFRS & GoBD | Daten & KI | Produktfunktion | P1: 14.07.2025<br>P2: 31.12.2027 | Später · im Plan · L01 59 % | [GoBD vom 28.11.2019 i. d. F. vom 14.07.2025 · IFRS 18 für Geschäftsjahre ab 01.01.2027](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Weitere_Steuerthemen/Abgabenordnung/2025-07-14-GoBD-2-aenderung.html) |
| 14 | GwG & AMLR | RegTech | Produktfunktion | P1: 26.06.2017<br>P2: 10.07.2027 | Gilt bald · im Plan · L01 69 % | [GwG seit 26.06.2017 · AMLR anwendbar ab 10.07.2027](https://eur-lex.europa.eu/eli/reg/2024/1624/oj) |
| 15 | Sanktionslisten | RegTech | Produktfunktion | P1: 01.09.2013 | Gilt · erfüllt · L01 100 % | [AWG vom 06.06.2013 · EU-Finanzsanktionen unmittelbar anwendbar · OFAC vertraglich](https://www.gesetze-im-internet.de/awg_2013/) |
| 16 | LkSG & CSDDD ⚠ | RegTech | Produktfunktion | P1: 01.01.2023<br>P2: 26.07.2029 | Später · im Plan · L01 64 % | [LkSG seit 01.01.2023 · CSDDD (RL (EU) 2024/1760) nach RL (EU) 2026/470 ab 26.07.2029](https://www.gesetze-im-internet.de/lksg/) |
| 17 | eIDAS 2.0 ⚠ | RegTech | Produktfunktion | P1: 01.07.2016<br>P2: 24.12.2027 | Später · im Plan · L01 50 % | [eIDAS seit 01.07.2016 · EUDI-Wallet-Akzeptanz ab 24.12.2027 (berechnet)](https://eur-lex.europa.eu/eli/reg/2024/1183/oj) |
| 18 | BFSG ⚠ | RegTech | Produktfunktion | P1: ohne Termin | Beobachten · im Plan · L01 64 % | [anwendbar seit 28.06.2025 (Verbraucherprodukte und -dienstleistungen)](https://www.gesetze-im-internet.de/bfsg/) |
| 19 | CSRD/ESRS ⚠ | RegTech | Produktfunktion | P1: ohne Termin | Beobachten · im Plan · L01 0 % | [geändert durch RL (EU) 2025/794 und RL (EU) 2026/470](https://eur-lex.europa.eu/eli/dir/2022/2464/oj) |

**Verteilung am Standard-Stichtag:** Ringe 6 Gilt · 6 Gilt bald · 4 Später · 3 Beobachten; Status 4 erfüllt · 11 im Plan ·
2 gefährdet · 2 überfällig.

### An amtlichen Quellen geprüfte Fristen (Abweichungen vom Anforderungsentwurf)

| Regelwerk | Entwurf | Übernommen | Grund |
|---|---|---|---|
| NIS-2 | Nachweispflichten bis 31.03.2027 (Gilt bald) | in Kraft seit 06.12.2025, ohne Übergangsfrist (Gilt) | NIS2UmsuCG ist am 06.12.2025 in Kraft getreten; Registrierung war bis 06.03.2026 fällig |
| EU AI Act, Paket 2 | 02.08.2027 (Gilt bald) | 02.12.2027 (Später) | Digital-Omnibus VO (EU) 2026/1744 (in Kraft seit 27.07.2026) verschiebt die Anhang-III-Pflichten |
| eIDAS 2.0, Paket 2 | 21.12.2027 | 24.12.2027 | 36 Monate nach Inkrafttreten der Durchführungsrechtsakte am 24.12.2024 (berechnetes Datum) |
| LkSG & CSDDD, Paket 2 | 26.07.2028 | 26.07.2029 | Omnibus I (RL (EU) 2026/470): Umsetzung bis 26.07.2028, Anwendung ab 26.07.2029 |
| BSI C5, Paket 2 | 30.06.2027 | 01.06.2027 | C5:2026 gilt für Typ-2-Prüfzeiträume ab 01.06.2027 |
| EBA, Paket 2 (ESG) | 30.06.2027 | 11.01.2027 | EBA/GL/2025/01: kleine und nicht komplexe Institute spätestens ab 11.01.2027 |
| GoBD | BMF 28.11.2019 / 11.03.2024 | Fassung vom 14.07.2025 | 2. Änderungsschreiben des BMF |
| BAIT/VAIT | Ablösung durch DORA | VAIT aufgehoben mit Ablauf 16.01.2025; BAIT vollständig mit Ablauf 31.12.2026 | BaFin-Ablösung der xAIT |

---

## 8. Prüfung und Erzeugung

```
python analysis/build_compliance_workbook.py                       # Arbeitsmappe aus compliance_model.py
powershell -ExecutionPolicy Bypass -File analysis/recalc_excel.ps1  # Excel rechnet, prüft auf 0 Formelfehler, speichert Werte
python analysis/analyze_compliance.py                               # compliance.json (Ist, +6 M, +12 M, Verlauf)
python scripts/publish_assets.py                                    # Download der Arbeitsmappe im Dashboard
python -m pytest tests/test_compliance.py                           # Formeln, Regeln, Systemgrenze, Quellen, Excel-Parität
```

`tests/test_compliance.py` prüft L01–L09 an einem Mini-Datensatz und je Sicht, den Nachweisablauf, die
Stichtags-Verschiebung, Vorrangregeln und Ampeln, die Verteilung am Standard-Stichtag, die Übereinstimmung aller
Container, Hosting-Klassen und Schichten mit `docker-compose.yml` und `network.json`, die amtlichen Domains der Quellen,
die Querverweise zum Technologie-Radar sowie die Parität der von Excel berechneten Werte mit `compliance.json`.
