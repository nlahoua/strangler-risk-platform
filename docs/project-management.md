# Projektmanagement auf GitHub

Dieses Repository nutzt die GitHub-Projektmanagement-Werkzeuge vollständig.

## 1. Issues & Labels

| Label | Farbe | Zweck |
|-------|-------|-------|
| `epic` | purple | Übergeordnete Vorhaben |
| `architecture` | blue | Architektur-/ADR-Arbeit |
| `migration` | orange | Migrations-/Modernisierungs-Arbeit |
| `mockup` | green | Algorithmus-Mockups |
| `documentation` | gray | Doku/README |
| `ci` | yellow | Build-/Test-Pipeline |
| `good first issue` | teal | Einsteiger-Themen |

## 2. Milestones (vorgeschlagen)

| Milestone | Titel | Ziel |
|-----------|-------|------|
| M0 | Ist-Aufnahme | Architektur & Produktkatalog vollständig |
| M1 | Containerisierung | Core-Kern läuft in Docker |
| M2 | Strangler-Fig | Erster Service produktiv |
| M3 | Orchestrierung | K8s + Observability |
| M4 | Daten & KI | DB-Strategie + Default Risk AI produktiv |
| M5 | Konsolidierung | Legacy abgelöst |

## 3. Projects (Kanban)

Board **„Migration & Modernisierung"** mit Spalten:
`Backlog → In Progress → Review → Done`.

## 4. GitHub Actions

CI-Pipeline `.github/workflows/ci.yml`:
- Checkout + JDK 17 Setup
- Build `apps/hello-world` (Maven)
- Test Python-Mockups (pytest)

## 5. Templates

- Issue-Vorlagen: `feature`, `bug`, `adr`.
- Pull-Request-Template (Beschreibung, Tests, Checkliste).
