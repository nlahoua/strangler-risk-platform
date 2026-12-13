"""
Effort and budget of the core migration - one source for the presentation (slide "Aufwand und Budget") and the
web dashboard (Roadmap & Budget).

The analysis writes this definition including the totals to `baseline_results.json` (key `budget`).
Derivation and rationale: docs/estimation/README.md - a test checks that the totals there match.
All amounts in euros, effort in person-days (PT); ranges, indicative.
"""
from __future__ import annotations

#: Effort per roadmap phase (IDs as in roadmap_model.PHASEN).
PHASEN = [
    {"id": "P0", "phase": "P0 Ist-Aufnahme", "pt_min": 40, "pt_max": 60, "eur_min": 35_000, "eur_max": 55_000, "anteil": 0.05},
    {"id": "P1", "phase": "P1 Containerisierung", "pt_min": 200, "pt_max": 300, "eur_min": 175_000, "eur_max": 265_000, "anteil": 0.20},
    {"id": "P2", "phase": "P2 Strangler-Fig", "pt_min": 400, "pt_max": 600, "eur_min": 350_000, "eur_max": 530_000, "anteil": 0.40},
    {"id": "P3", "phase": "P3 Orchestrierung", "pt_min": 150, "pt_max": 250, "eur_min": 130_000, "eur_max": 220_000, "anteil": 0.15},
    {"id": "P4", "phase": "P4 Daten & KI", "pt_min": 150, "pt_max": 250, "eur_min": 130_000, "eur_max": 220_000, "anteil": 0.15},
    {"id": "P5", "phase": "P5 Konsolidierung", "pt_min": 60, "pt_max": 100, "eur_min": 50_000, "eur_max": 90_000, "anteil": 0.05},
]

#: Additional cost blocks, not included in the person-days. `pro_jahr` = running costs per year.
KOSTENBLOECKE = [
    {"block": "Infrastruktur (Kubernetes-Cluster, Observability)", "kurz": "Infrastruktur (K8s, Observability)",
     "min": 100_000, "max": 250_000, "pro_jahr": True},
    {"block": "Datenbank-Lizenzen (Oracle/MS SQL)", "kurz": "Datenbank-Lizenzen (Oracle/MS SQL)",
     "min": 100_000, "max": 300_000, "pro_jahr": True},
    {"block": "Schulung und Enablement (Container, Kubernetes, KI)", "kurz": "Schulung & Enablement",
     "min": 30_000, "max": 80_000, "pro_jahr": False},
    {"block": "Sicherheit und Compliance (ISO 27001, BaFin)", "kurz": "Sicherheit & Compliance (ISO 27001, BaFin)",
     "min": 50_000, "max": 150_000, "pro_jahr": False},
]

#: Period of the overall picture in years (running costs are multiplied by it).
LAUFZEIT_JAHRE = 2

VERRECHNUNGSSATZ_EUR_H = 110
PT_JE_JAHR = 210
TEAM = "6–10"

ANNAHMEN = [
    {"label": "Interner Verrechnungssatz (Entwicklung/Architektur)", "wert": f"ca. {VERRECHNUNGSSATZ_EUR_H} €/h"},
    {"label": "Teamgröße Kern-Migration", "wert": f"{TEAM} Personen"},
    {"label": "Projektlaufzeit", "wert": "18–24 Monate"},
    {"label": "Produktive Personentage je Person und Jahr", "wert": f"ca. {PT_JE_JAHR}"},
]

#: Budget frame of the pilot decision: phases P0 and P1.
PILOT_PHASEN = ["P0", "P1"]


def summen() -> dict:
    """Totals of the ranges. Overall picture = core migration + running costs × term + one-off blocks."""
    kern = {k: sum(p[k] for p in PHASEN) for k in ("pt_min", "pt_max", "eur_min", "eur_max")}
    faktor = lambda b: LAUFZEIT_JAHRE if b["pro_jahr"] else 1  # noqa: E731
    zusatz = {"min": sum(b["min"] * faktor(b) for b in KOSTENBLOECKE),
              "max": sum(b["max"] * faktor(b) for b in KOSTENBLOECKE)}
    pilot = [p for p in PHASEN if p["id"] in PILOT_PHASEN]
    return {
        "kern": kern,
        "zusatz": zusatz,
        "gesamt": {"min": kern["eur_min"] + zusatz["min"], "max": kern["eur_max"] + zusatz["max"]},
        "pilot": {"phasen": PILOT_PHASEN, "min": sum(p["eur_min"] for p in pilot), "max": sum(p["eur_max"] for p in pilot)},
    }


def as_dict() -> dict:
    """Definition for the result file (presentation and dashboard read exactly this structure)."""
    return {
        "phasen": PHASEN,
        "kostenbloecke": KOSTENBLOECKE,
        "laufzeit_jahre": LAUFZEIT_JAHRE,
        "verrechnungssatz_eur_h": VERRECHNUNGSSATZ_EUR_H,
        "pt_je_jahr": PT_JE_JAHR,
        "team": TEAM,
        "annahmen": ANNAHMEN,
        "summen": summen(),
    }
