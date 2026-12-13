# ADR-0004: Java-Versions-Migration (Java 17 → 21 LTS)

**Status:** Vorgeschlagen
**Datum:** 2026-11-14
**Betrifft:** Alle Produkte (Core-Familie, Statement Analytics, Partner Screening, Multi-Insurer Desk)

## Kontext
Alle Produkte stehen einheitlich auf **Java 17 (LTS)** — der aktuellen Plattform-Baseline.
Ziel ist eine **zukunftssichere Java-LTS** für alle Produkte, ohne Big-Bang-Risiko.

## Entscheidung
Gestufter Versionspfad:

```
Java 17 (Ist, LTS)  ──►  Java 21 (zukunftssicher, LTS)
```

1. **Ist-Zustand:** alle Produkte auf Java 17 (LTS) — Voraussetzung für Spring Boot 3.x
   und das aktuelle Ökosystem.
2. **Ziel — Java 21 (LTS):** die verbreitete Mainstream-LTS (Oracle Premier Support bis 09/2028,
   Extended Support bis 09/2031; für Java 17 endete der Premier Support im September 2026);
   **Java 25 (LTS, Sept. 2025)** wird als nächster Kandidat beobachtet, aber nicht vorausgesetzt.

## Begründung
- **Java 21 als Ziel:** LTS-Sicherheit, neue Sprach- und Laufzeitfeatures (Pattern Matching für
  `switch`, Record Patterns, Sequenced Collections, Virtual Threads), Spring-Boot-3.x-Support,
  langfristige Herstellerunterstützung.
- **Kein Sprung direkt auf 25:** abwartend, bis das Ökosystem (Frameworks, Betrieb, Zulieferer)
  Java 25 breit trägt.

## Konsequenzen
- **Positiv:** einheitliche Toolchain, Sicherheits-/Support-Garantie, modernere APIs.
- **Negativ:** Aufwand je Modul (Build-Migration, Dependency-Updates, Regressionstests,
  ggf. Oracle-JDBC-/SOAP-Stack-Anpassungen).
- **Abhängigkeit:** erfordert Build-/Dependency-Inventar je Produkt (siehe Roadmap).

## Umsetzung im Demonstrator
Der erste Schritt ist umgesetzt und wird bei jedem Build geprüft: Der Code wird einmal für Java 17 kompiliert. Der
Monolith (Ist) läuft auf der Java-17-Laufzeit, jeder herausgelöste Produkt-Container führt denselben Bytecode auf der
Java-21-Laufzeit aus (`backend/Dockerfile`, Ziele `monolith` und `service`). Die CI testet das Backend auf JDK 17 und
JDK 21 und prüft im Docker-Job die Laufzeit jedes Produkt-Containers über `GET /api/<produkt>/service-info`.
