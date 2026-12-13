"""
Roadmap: phases, migration waves and cross-cutting topics - one source for the presentation, the web dashboard and
the calculation of the target path.

Times are project months (M1 = January 2027, assumption). The analysis writes this definition to
`baseline_results.json` (key `roadmap`); `presentation/build_deck.js` and the dashboard read it from there,
so that Gantt chart, target path and slides cannot drift apart.

Sources: docs/migration/README.md (phases P0-P5), docs/architecture/adr/0004 (Java path),
docs/migration/baseline-tracking.md (exit criterion).
"""
from __future__ import annotations

START_JAHR = 2027
MONATE = 24

#: Exit criterion per wave - decisive for the target path and the progress measurement.
EXIT_KRITERIUM = ("Exit-Kriterium je Welle: alle KPIs der migrierten Module mindestens Gelb, "
                  "Test & DevOps vollständig Grün.")

PHASEN = [
    {"id": "P0", "label": "P0 Ist-Aufnahme", "von": 1, "bis": 1,
     "inhalt": "Produkt-, Architektur- und Datenbestand erfassen",
     "kriterium": "Architektur-Dokumentation und Abhängigkeitskarte"},
    {"id": "P1", "label": "P1 Containerisierung", "von": 2, "bis": 4,
     "inhalt": "Bestandsmodule in Container verpacken, Build- und Test-Pipeline",
     "kriterium": "Core-Kern läuft im Container (Test)"},
    {"id": "P2", "label": "P2 Strangler-Fig", "von": 4, "bis": 12,
     "inhalt": "Neue Services (React/TS) neben dem Altkern, Integration Hub als Brücke",
     "kriterium": "Erste Funktion produktiv im neuen Service"},
    {"id": "P3", "label": "P3 Orchestrierung", "von": 6, "bis": 14,
     "inhalt": "Kubernetes (On-Prem/Cloud), Observability, Secrets",
     "kriterium": "HA-Deployment, automatische Skalierung"},
    {"id": "P4", "label": "P4 Daten & KI", "von": 12, "bis": 18,
     "inhalt": "Datenbank-Strategie, KI in Default Risk AI und Statement Analytics ausbauen",
     "kriterium": "Erklärbare KI produktiv, Datenbank-Entscheidung getroffen"},
    {"id": "P5", "label": "P5 Konsolidierung", "von": 18, "bis": 24,
     "inhalt": "Altkern ausdünnen, Legacy-Oberflächen (Angular/GWT) ablösen",
     "kriterium": "Monolith stillgelegt oder stark reduziert"},
]

#: `welle` links the row to the wave assignment of the modules (analyze_baseline.py).
WELLEN = [
    {"id": "W1", "welle": "Welle 1 · Pilot", "label": "Welle 1 · Pilot", "von": 2, "bis": 6,
     "meilenstein": "Pilot produktiv",
     "inhalt": "React/TS-Frontend vor dem GWT-Portal (Strangler), Mahnwesen als eigener Service; "
               "CI/CD-Pipeline als Blaupause"},
    {"id": "W2", "welle": "Welle 2 · Kritischer Kern", "label": "Welle 2 · Kritischer Kern", "von": 6, "bis": 14,
     "meilenstein": "Kritischer Kern migriert",
     "inhalt": "Integration-Gateways auf REST/Events und API-Gateway; WKV, POS und Rating über den Integration Hub entkoppeln; "
               "HA-Betrieb auf Kubernetes"},
    {"id": "W3", "welle": "Welle 3 · Breite Migration", "label": "Welle 3 · Breite Migration", "von": 12, "bis": 24,
     "meilenstein": None,
     "inhalt": "Übrige Core-Kern-Module nach Blaupause; eine Datenbank je Produkt-Service (ADR-0006), Technologie nach "
               "ADR-0003"},
]

QUERSCHNITT = [
    {"id": "JAVA", "label": "Java 17 → 21 LTS", "von": 2, "bis": 20,
     "meilenstein": "Java 21 auf allen Modulen",
     "inhalt": "Modulweiser Umstieg auf Java 21 (ADR-0004), Laufzeit auf JRE-21-Basis-Images"},
]

#: Modules of this group are already containerized and are not migrated.
STABILISIEREN = "Stabilisieren"

#: Last baseline week before the start of migration (CW 46/2026). Noise band and tolerance of the target path are
#: computed over the weeks up to and including this CW and frozen afterwards - otherwise the band would drift along
#: with the measurements of the migration and hide exactly the impact it is meant to make visible.
BASELINE_BIS_KW = 46


def wellen_spanne() -> dict[str, tuple[int, int]]:
    """Duration per wave in project months, e.g. {'Welle 1 · Pilot': (2, 6), ...}."""
    return {w["welle"]: (w["von"], w["bis"]) for w in WELLEN}


def as_dict() -> dict:
    """Definition for the result file (presentation and dashboard read exactly this structure)."""
    return {
        "start_jahr": START_JAHR,
        "monate": MONATE,
        "exit_kriterium": EXIT_KRITERIUM,
        "phasen": PHASEN,
        "wellen": WELLEN,
        "querschnitt": QUERSCHNITT,
        "baseline_bis_kw": BASELINE_BIS_KW,
    }
