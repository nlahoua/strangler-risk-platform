# ADR-0002: Container-first (Docker/Kubernetes)

**Status:** Vorgeschlagen
**Datum:** 2026-11-14

## Kontext
Die Rolle „Head of Technologie" nennt Container-Technologie als Schwerpunkt. Statement Analytics/Partner Screening sind
bereits containerisiert; der Core-Kern läuft historisch On-Prem (teils Bare-Metal/VM).

## Entscheidung
Jedes neue oder zu migrierende Modul wird **Container-first** entwickelt: Docker-Image als
Artefakt, Kubernetes als Orchestrierung (On-Prem und/oder Cloud).

## Konsequenzen
- **Positiv:** reproduzierbare Builds, einfaches Testen/Deployment, Skalierung.
- **Negativ:** Tooling-/Know-how-Aufbau, Betriebsmodell (Monitoring, Secrets) nötig.
