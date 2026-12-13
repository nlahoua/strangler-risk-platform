# ADR-0003: Datenbank-Strategie (Oracle/MS SQL → PostgreSQL-Option)

**Status:** Zur Diskussion
**Datum:** 2026-11-14

## Kontext
Core Risk nutzt Oracle und MS SQL (Enterprise, revisionssicher, komplexe Datenmodelle). Eine
Container-/Cloud-Migration wirft die Frage auf, ob die proprietären DBs beibehalten oder
durch PostgreSQL ersetzt werden.

## Optionen
1. **Oracle/MS SQL beibehalten** (managed, on-prem oder Cloud) — geringstes Migrationsrisiko.
2. **PostgreSQL** — kostengünstiger, Cloud-nativ, aber Schema-/Prozeduren-Migration nötig.

## Empfehlung *(Annahme)*
Zweistufig: zunächst DB beibehalten (Lift & Shift), PostgreSQL als Pilot für neue SaaS-Dienste
(Statement Analytics/Partner Screening), Langfrist-Entscheidung anhand belastbarer Migrationskosten.

## Konsequenzen
- **Positiv:** kein Risiko für revisionssichere Bestandsdaten in der ersten Stufe; Erfahrung mit
  PostgreSQL ohne Altschema.
- **Negativ:** Die Entscheidung hängt an Schema-Komplexität, gespeicherten Prozeduren und Lizenzkosten.
