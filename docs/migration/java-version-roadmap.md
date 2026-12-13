# Java-Versions-Migration — Roadmap

Gestufter Pfad: **Java 17 → Java 21 (LTS)** für alle Produkte.
(Details & Begründung: [ADR-0004](../architecture/adr/0004-java-version-migration.md))

## 1. Ausgangslage

Alle Produkte stehen einheitlich auf **Java 17 (LTS)** — der aktuellen Plattform-Baseline.
Ziel ist der Wechsel auf eine **zukunftssichere LTS (Java 21)**.

| Produktgruppe | Aktuelle Java-Version |
|---------------|------------------------|
| Core Risk-Monolith (Trade Credit, POS Credit, Loan Origination, Credit Underwriting, Surety Bonds, Multi-Insurer Desk) | Java 17 |
| Statement Analytics, Partner Screening (SaaS) | Java 17 |
| Default Risk AI (KI) | — (Python, MLOps) |

## 2. Ziel — Java 21 (LTS)

| Aktion | Beschreibung |
|--------|--------------|
| Build-Inventar | Je Modul Build-Tool (Maven/Gradle) und Dependencies erfassen |
| JDK 21-Setup | Temurin JDK 21 in CI + lokale Dev-Umgebung (IntelliJ) |
| Dependency-Updates | Spring Boot auf aktuelle 3.x, Jakarta-EE, veraltete Libs ersetzen |
| Sprach-Features | Neu in 21: Pattern Matching für `switch`, Record Patterns, Virtual Threads; Records (seit 16) konsequent nutzen |
| Kompatibilität | Oracle-JDBC, SOAP-/JAXB-Stack, GWT/Angular-Build prüfen |
| Regressionstests | Vollständige Testläufe je Modul vor/nach Migration |
| Laufzeit | JRE 21-Basis-Images (z. B. `eclipse-temurin:21-jre`) |

**Beobachtung:** Java 25 (LTS) im Auge behalten, aber erst nach Ökosystem-Reife.

**Exit-Kriterium:** Ziel-Architektur läuft vollständig auf Java 21 LTS.

## 3. Beispiel: pom.xml-Anpassung

```xml
<properties>
    <java.version>17</java.version>   <!-- Ist -->
    <!-- <java.version>21</java.version>  Ziel -->
</properties>
```

Docker-Basis-Image (Multi-Stage):

```dockerfile
FROM maven:3.9-eclipse-temurin-17 AS build   # Ist
# FROM maven:3.9-eclipse-temurin-21 AS build # Ziel
```

## 4. Abhängigkeit zur Gesamt-Roadmap

Dieser Pfad ist **Querschnittsthema** und läuft parallel zu P0–P5 (siehe
[`docs/migration/README.md`](README.md)). Der Wechsel auf Java 21 wird in P4–P5 abgeschlossen.
