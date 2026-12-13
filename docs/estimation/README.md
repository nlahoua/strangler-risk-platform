# Kosten- & Aufwandsschätzung (kostenlose Indikation)

> **Hinweis:** Dies ist eine **kostenlose, grobe Schätzung** zur Orientierung — keine verbindliche
> Angebotskalkulation. Annahmen sind transparent markiert. Grundlage: typisches
> B2B-FinTech-Referenzportfolio (10 Produkte, mehrjähriges Plattform-Modernisierungsprogramm).

Die Zahlen dieser Schätzung stehen maschinenlesbar in `analysis/budget_model.py`; Präsentation und Dashboard lesen sie
von dort. Ein Test (`tests/test_baseline.py`) prüft, dass die Summen hier mit dem Modell übereinstimmen.

## 1. Annahmen

| Annahme | Wert |
|---------|------|
| Interner Verrechnungssatz (Entwickler/Architekt, DE) | ~110 €/h *(Annahme)* |
| Teamgröße Kern-Migration | 6–10 Personen |
| Projektlaufzeit | 18–24 Monate |
| Produktive Personentage/Jahr | ~210 PT |
| Lizenzkosten Oracle/MS SQL | signifikant *(Annahme: 15–25 % der Infra-Kosten)* |

## 2. Grobschätzung nach Phasen

| Phase | Aufwand (PT) | Aufwand (€) | Anteil |
|-------|-------------|-------------|--------|
| P0 Ist-Aufnahme | 40–60 PT | 35–55 k€ | 5 % |
| P1 Containerisierung (Lift & Shift) | 200–300 PT | 175–265 k€ | 20 % |
| P2 Strangler-Fig (neue Services) | 400–600 PT | 350–530 k€ | 40 % |
| P3 Orchestrierung (K8s/Observability) | 150–250 PT | 130–220 k€ | 15 % |
| P4 Daten & KI | 150–250 PT | 130–220 k€ | 15 % |
| P5 Konsolidierung & Legacy-Ablösung | 60–100 PT | 50–90 k€ | 5 % |
| **Summe** | **1.000–1.560 PT** | **~0,87–1,38 M€** | 100 % |

## 3. Zusätzliche Kostenblöcke (nicht in PT enthalten)

| Block | Schätzung |
|-------|-----------|
| Infrastruktur (K8s-Cluster, Observability) | 100–250 k€/Jahr |
| Datenbank-Lizenzen (Oracle/MS SQL) | 100–300 k€/Jahr |
| Schulung/Enablement (Container, K8s, KI) | 30–80 k€ |
| Sicherheit/Compliance (ISO 27001, BaFin) | 50–150 k€ |

## 4. Zusammenfassung

- **Gesamtaufwand Kern-Migration:** ~1.000–1.560 Personentage (≈ 0,87–1,38 M€ interne Kosten).
- **Gesamtbild (inkl. Infrastruktur, Lizenzen, Schulung und Compliance über 2 Jahre):** rund
  **1,4–2,7 M€** — Summe der Bandbreiten: 0,87–1,38 M€ Kern-Migration + 0,2–0,5 M€ Infrastruktur
  + 0,2–0,6 M€ Datenbank-Lizenzen + 0,03–0,08 M€ Schulung + 0,05–0,15 M€ Sicherheit/Compliance.
- **Nicht enthalten:** Risikopuffer, Parallelbetrieb von Alt- und Neusystem sowie Aufwand der
  Fachbereiche (Abnahmen, Regressionstests). Für Puffer und Fachbereichsaufwand ist ein zusätzlicher Rahmen einzuplanen.

## 5. Was die Schätzung noch genauer machen würde
1. Echte Abhängigkeits-/Code-Analyse der Core-Plattform (Komplexität, Testabdeckung).
2. Datenbank-Schema- und Prozeduren-Inventar (für ADR-0003).
3. Lizenzverträge & Betriebskosten (Oracle/MS SQL).
4. Team-Kapazität & Parallelisierung (verkürzt Laufzeit, nicht unbedingt Aufwand).
