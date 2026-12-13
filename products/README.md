# Algorithmus-Mockups

Die `products/`-Ordner enthalten **Python-Mockups**, die das fachliche Verhalten der
Plattform-Produkte simulieren (ohne Produktionsdaten oder echte Auskunftei-/KI-Zugriffe).

## Ausführen

```bash
python3 products/trade-credit/credit_limit.py
python3 products/loan-origination/stp_decision.py
# ... usw. je Produkt
```

## Testen

```bash
python3 -m pytest tests/ -q
```

## Übersicht

| Produkt | Mockup | Simulierte Funktion |
|---------|--------|---------------------|
| Core Trade Credit | `credit_limit.py` | Bonität + Kreditlimit (Echtzeit); Ablehnung → Limit 0 |
| Core POS Credit | `pos_check.py` | POS-Bonitätsprüfung gegen das freie Baustellenlimit |
| Core Loan Origination | `stp_decision.py` | STP-Kreditentscheidung (BPMN) mit Audit-Trail |
| Core Credit Underwriting | `underwriting.py` | Underwriting/Policen, Dunkelverarbeitung bis zur Zeichnungsgrenze |
| Core Surety Bonds | `surety_lifecycle.py` | Bürgschafts-Lebenszyklus mit Avalrahmen-Prüfung |
| Core Integration Hub | `integration.py` | SAP-IDoc → Core Risk + Auskunftei (Score aus dem Namen abgeleitet) |
| Statement Analytics | `balance_analysis.py` | EK-Quote, Liquidität 3. Grades, Zinsdeckung + Rating |
| Partner Screening | `screening.py` | Sanktions-/PEP-Screening mit unscharfem Abgleich (Levenshtein) |
| Default Risk AI | `predict_default.py` | Kalibrierte Ausfallprognose in Log-Odds (erklärbar) |
| Multi-Insurer Desk | `multi_insurer.py` | Verteilung proportional zur freien Kapazität, max. 50 % je Versicherer |

## Bezug zum Backend
Jedes Mockup ist fachlich äquivalent zum Service des jeweiligen Backend-Pakets
(`backend/src/main/java/io/riskplatform/products/<produkt>/*Service.java`). `tests/test_mockups.py`
prüft dieselben Referenzwerte wie die JUnit-Tests des Backends.

## Hinweis
Diese Mockups sind **illustrativ** (Faustformeln, fiktive Gewichte) und bilden die
**Architektur-Idee** ab, nicht die reale Produktionslogik von Risk Platform.
