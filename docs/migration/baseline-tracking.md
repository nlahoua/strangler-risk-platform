# Ist-Analyse (Baseline-Messung) — Konzept & Excel-Tracking

> **Zweck:** Vor der Migration des Software-Portfolios wird eine strukturierte Baseline
> gemessen und über die Zeit verfolgt, um den Migrationsfortschritt objektiv zu belegen.
>
> **Projektkontext (Risk Platform):** 10 Produkte · ca. 30 Module ·
> Migration **Java 17 / modularer Monolith / On-Premise → Java 21 LTS / containerisiert cloud-native (Kubernetes)**.
> Messzeitraum: **6 Monate, wöchentlich** (KW 01–KW 26).
>
> **Arbeitsmappe:** [`Ist-Analyse_Baseline_Tracking.xlsx`](Ist-Analyse_Baseline_Tracking.xlsx) — befüllt mit
> einer **synthetischen Baseline** (30 Module × 24 KPIs × KW 39–46/2026, Seed 2026), erzeugt mit
> `analysis/build_workbook.py`. In der Datei sind die Formeln mit Zeilenbezügen (`$D2`) und
> `XLOOKUP` gespeichert; die unten gezeigte Schreibweise `[@Spalte]` ist die gleichwertige Eingabe in der Excel-Oberfläche.

---

## 1. Metrik-Übersicht (kompakt)

| Kategorie | KPI | Metrik | Einheit | Soll | Messmethode/Tool |
|-----------|-----|--------|---------|------|------------------|
| **Performance** | P01 | Antwortzeit P95 | ms | < 200 | APM (Dynatrace / Prometheus+Grafana) |
| | P02 | Durchsatz | req/s | > 500 | Load-Test (k6 / JMeter) |
| | P03 | CPU-Auslastung Ø | % | < 70 | Prometheus / Node Exporter |
| | P04 | Heap-Verbrauch Ø | MB | < 1536 | Micrometer / JVM-Metrics |
| | P05 | DB-Query-Zeit Ø | ms | < 50 | DB-Profiler (Oracle AWR) |
| **Security** | S01 | Kritische CVEs (Critical+High) | Anzahl | 0 | Snyk / Dependabot / OWASP DC |
| | S02 | Veraltete Dependencies | Anzahl | < 5 | Snyk / Renovate |
| | S03 | SAST-Findings (Blocker) | Anzahl | 0 | SonarQube / SpotBugs |
| | S04 | Secrets im Code | Anzahl | 0 | GitGuardian / truffleHog |
| | S05 | OWASP-Top-10-Abdeckung | % | 100 | OWASP ZAP / Pentest |
| **Safety/Zuverlässigkeit** | R01 | Verfügbarkeit | % | ≥ 99,9 | Uptime-Monitoring |
| | R02 | Fehlerrate | % | < 0,5 | APM |
| | R03 | MTBF | h | > 720 | Incident-Management |
| | R04 | MTTR | min | < 30 | PagerDuty / Incident-Mgmt |
| **Code-Qualität** | Q01 | Zyklomatische Komplexität Ø | Wert | < 10 | SonarQube |
| | Q02 | Technical Debt Ratio | % | < 5 | SonarQube |
| | Q03 | Code-Duplikation | % | < 3 | SonarQube |
| | Q04 | Maintainability Rating | A–E | A | SonarQube |
| | Q05 | Bugs (Blocker+Critical) | Anzahl | 0 | SonarQube |
| **Test & DevOps** | T01 | Unit-Test-Coverage | % | ≥ 80 | JaCoCo / SonarQube |
| | T02 | Integration-Test-Coverage | % | ≥ 60 | JaCoCo / Testcontainers |
| | T03 | Deployment-Frequenz | Deploys/Woche | ≥ 2 | GitHub Actions |
| | T04 | Build-Dauer Ø | min | < 10 | GitHub Actions |
| | T05 | Change Failure Rate | % | < 5 | CI/CD + Incident |

> **Norm-Konformität (statt ISO 26262/IEC 61508):** Für Risk Platform gilt die regulatorische
> Compliance: **ISO 27001, MaRisk, KWG, LkSG, EU AI Act (Default Risk AI)**. Diese fließt als
> eigenes Audit-Kriterium in die Security-Kategorie ein (S05 + jährliches Audit).
>
> **Kategorie L (Legal/Regulatorik):** Den Umsetzungsstand der 19 Regelwerke für die Container des Docker-Stacks messen
> die Kennzahlen **L01–L09** (Umsetzungsgrad, Nachweisquote, überfällige und fristkritische Pflichten, Puffer,
> Restaufwand, Audit-Feststellungen, Meldefähigkeit, konforme Produkte) in einer eigenen Arbeitsmappe
> [`docs/compliance/Regulatorik_Tracking.xlsx`](../compliance/Regulatorik_Tracking.xlsx). Definitionen, Formeln und
> Ampeln: [`docs/compliance/kennzahlen.md`](../compliance/kennzahlen.md). Anforderungen dort verweisen auf die
> technischen KPIs dieses Katalogs (z. B. S01, S02, S04, R01, R04, T02), die Kürzel P, S, R, Q und T bleiben unverändert.

---

## 2. Tabellenblatt 1 — `Products_Modules` (Stammdaten)

**Spaltenköpfe:**
`Produkt_ID · Produktname · Modul_ID · Modulname · Kritikalität · Verantwortliches_Team · Tech_Stack_IST · Tech_Stack_ZIEL`

| Produkt_ID | Produktname | Modul_ID | Modulname | Kritikalität | Verantwortliches_Team | Tech_Stack_IST | Tech_Stack_ZIEL |
|------------|-------------|----------|-----------|--------------|----------------------|----------------|-----------------|
| P01 | Core Trade Credit | M0101 | Credit-Limit-Engine | Hoch | Team Core Risk | Java 17, Spring, Oracle | Java 21, Spring Boot 3, PostgreSQL |
| P07 | Statement Analytics | M0702 | Bilanz-Analyse | Mittel | Team SaaS | Java 17, React, K8s | Java 21, React, K8s |
| P09 | Default Risk AI | M0901 | Ausfallprognose | Hoch | Team KI | Python, XGBoost | Python, MLOps, LLM |

---

## 3. Tabellenblatt 2 — `KPI_Definitions` (Metrik-Katalog)

**Spaltenköpfe:**
`KPI_ID · Kategorie · Metrik · Einheit · Besser · Sollwert · Schwelle_Gruen · Schwelle_Gelb · Schwelle_Rot · Messintervall · Messmethode_Tool`

> `Besser` = `"Hoch"` (höher ist besser) oder `"Niedrig"` (niedriger ist besser) — steuert die Ampel-Logik.

| KPI_ID | Kategorie | Metrik | Einheit | Besser | Sollwert | Schwelle_Gruen | Schwelle_Gelb | Schwelle_Rot | Messintervall | Messmethode_Tool |
|--------|-----------|--------|---------|--------|----------|----------------|---------------|--------------|---------------|------------------|
| P01 | Performance | Antwortzeit P95 | ms | Niedrig | 200 | ≤ 200 | ≤ 400 | > 400 | wöchentlich | APM |
| T01 | Test & DevOps | Unit-Test-Coverage | % | Hoch | 80 | ≥ 80 | ≥ 60 | < 60 | wöchentlich | JaCoCo |
| S01 | Security | Kritische CVEs | Anzahl | Niedrig | 0 | 0 | ≤ 5 | > 5 | wöchentlich | Snyk |

---

## 4. Tabellenblatt 3 — `Measurements_Log` (Zeitreihen, Flat Table)

**Spaltenköpfe:**
`Datum · KW · Modul_ID · KPI_ID · Ist_Wert · Soll_Wert · Abweichung_% · Ampel_Status · Kommentar`

| Datum | KW | Modul_ID | KPI_ID | Ist_Wert | Soll_Wert | Abweichung_% | Ampel_Status | Kommentar |
|-------|-----|----------|--------|----------|-----------|--------------|--------------|-----------|
| 2026-11-09 | 46 | M0101 | P01 | 185 | 200 | -7,5 % | GRÜN | Latenz stabil |
| 2026-11-09 | 46 | M0101 | T01 | 72 | 80 | -10,0 % | GELB | Coverage gesunken |
| 2026-11-09 | 46 | M0101 | S01 | 3 | 0 | +3 (abs.) | GELB | 3 High-CVEs offen |

### Deutsche Excel-Formeln (automatisierter Soll-Ist-Abgleich)

**Sollwert per KPI nachschlagen (XVERWEIS):**
```excel
=XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Sollwert];0)
```

**Abweichung in Prozent (für „Hoch"-KPIs, z. B. Coverage):**
```excel
=WENNFEHLER(([@Ist_Wert]-[@Soll_Wert])/[@Soll_Wert];0)
```

**Ampel-Status (universal, berücksichtigt Richtung „Hoch"/„Niedrig"):**
```excel
=WENN(
  ODER(
    UND(XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Besser];0)="Hoch";
        [@Ist_Wert]>=XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Schwelle_Gruen];0));
    UND(XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Besser];0)="Niedrig";
        [@Ist_Wert]<=XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Schwelle_Gruen];0))
  );"GRÜN";
  WENN(
    ODER(
      UND(XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Besser];0)="Hoch";
          [@Ist_Wert]>=XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Schwelle_Gelb];0));
      UND(XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Besser];0)="Niedrig";
          [@Ist_Wert]<=XVERWEIS([@KPI_ID];KPI_Definitions[KPI_ID];KPI_Definitions[Schwelle_Gelb];0))
    );"GELB";"ROT"
  )
)
```

**Ampel-Zähler je Modul (für das Dashboard):**
```excel
=ZÄHLENWENNS(Measurements_Log[Modul_ID];[@Modul_ID];Measurements_Log[Ampel_Status];"ROT")
```

---

## 5. Tabellenblatt 4 — `Dashboard` (Management-Sicht)

**Aufbau (Pivot + Slicer + Diagramme):**

1. **Pivot „Ø Ist-Wert je KPI × Produkt"**
   - Zeilen = Produktname, Spalten = KPI_ID, Werte = Mittelwert von Ist_Wert.
2. **Pivot „Ampel-Verteilung je Modul"**
   - Zeilen = Modul_ID, Spalten = Ampel_Status, Werte = Anzahl.
   - → identifiziert die **kritischsten Migrations-Kandidaten** (meiste ROT).
3. **Slicer (Datenschnitte):** `Produktname`, `Kategorie`, `KW` (Zeitraumfilter).
4. **Diagramme:**
   - **Trend-Liniendiagramm:** Ist_Wert über KW (je KPI) → Fortschritt sichtbar.
   - **Ampel-Balkendiagramm:** Anteil GRÜN/GELB/ROT je Kategorie.
   - **Heatmap:** Modul × KPI (bedingte Formatierung: grün/gelb/rot).
5. **Top-Migrationskandidaten:** Modul-Ranking nach `Anzahl ROT` absteigend (Formel oben).

**Empfohlene bedingte Formatierung:** `Ampel_Status`-Spalte → Grün/Gelb/Rot als Füllfarbe,
damit Ausreißer sofort sichtbar sind.

---

## 6. Verlauf und Zielpfad (Tracking ab Migrationsstart)

Die Auswertung (`analysis/analyze_baseline.py`) schreibt zusätzlich die Zeitreihen je Dimension, Welle, KPI und
Modul sowie den Zielpfad nach `baseline_results.json`. Zwei Regeln machen die Aussagen belastbar:

| Regel | Bedeutung |
|-------|-----------|
| **Rauschband** | Mittelwert ± 2 Standardabweichungen der Baseline. Veränderungen innerhalb des Bands sind Messrauschen, kein Fortschritt. In der synthetischen Baseline liegt das Band bei ± 1,5 Prozentpunkten. Das Band wird nur über die Baseline-Wochen bis KW 46/2026 berechnet (`BASELINE_BIS_KW` in `analysis/roadmap_model.py`) und danach eingefroren — sonst wanderte es mit den Messungen der Migration mit und verdeckte genau die Wirkung, die es sichtbar machen soll. Jedes Produkt hat ein eigenes Band; kleine Produkte schwanken stärker als das Portfolio. |
| **Bestätigte Statuswechsel** | Ein Ampelwechsel zählt erst, wenn er auch in der Folgewoche hält. Roh wechseln je Woche 59–71 von 720 Messungen die Ampel, rund die Hälfte davon springt zurück. |

**Zielpfad:** Aus den Migrationswellen (`analysis/roadmap_model.py`) und dem Exit-Kriterium ergibt sich, welchen
Rot-Anteil das Portfolio nach jedem Meilenstein erreichen muss. Die wöchentliche Messung läuft als Ist-Linie
dagegen — so ist in Projektmonat 9 erkennbar, ob die Migration auf Kurs ist, statt es erst am Ende zu merken.

**Stand gegen Plan:** Die jüngste Messung wird mit dem Planwert ihres Projektmonats verglichen, gesamt und je Welle.
Sie ist **im Plan**, solange sie höchstens 2 Standardabweichungen der Baseline vom Plan abweicht, darüber
**hinter Plan** (mehr Rot als geplant) beziehungsweise **vor Plan**. Wochen bis zum Ende der Baseline gehören zu Monat 0.

**Seltene Befunde:** Je KPI wird zusätzlich gezählt, wie viele Module das Soll verfehlen. Der Median allein
verdeckt Befunde in wenigen Modulen — etwa Secrets im Code in 3 von 30 Modulen.

Sichtbar im Dashboard unter **KPI-Verlauf**, **Roadmap & Budget** und in den Produkt-Cockpits sowie auf Folie 13 der
Präsentation.

## 7. Hinweise zur Erfassung

- **Wöchentlicher Rhythmus:** fester Termin (z. B. Mo 09:00), ein Verantwortlicher je Produkt.
- **Automatisierung:** KPIs nach Möglichkeit aus CI/CD, APM und SonarQube/Snyk **per API in
  die Tabelle ziehen** (Power Query / Skript) statt manuell zu pflegen.
- **Datenqualität:** `Measurements_Log` bleibt flach & normalisiert (keine Zeilen/Spalten
  je Woche), damit Pivot & Formeln zuverlässig funktionieren.
