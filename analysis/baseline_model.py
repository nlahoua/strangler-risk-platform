"""
Master data + synthetic data generator for the as-is analysis (baseline tracking).

IMPORTANT: All measurements are SYNTHETIC (reproducible, seed 2026). They demonstrate
the methodology and contain NO real metrics of an independent B2B FinTech reference portfolio. Module split,
criticality and maturity levels are plausible assumptions based on public product information.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from datetime import date, timedelta

SEED = 2026
YEAR = 2026
WEEKS = list(range(39, 47))          # CW 39-46 / 2026 (8 weeks of baseline)
STICHTAG_KW = 46
M_GREEN, M_YELLOW = 0.66, 0.38   # calibration maturity → traffic-light thresholds

CATEGORIES = ["Performance", "Security", "Safety/Zuverlässigkeit", "Code-Qualität", "Test & DevOps"]
CAT_KEY = {"Performance": "perf", "Security": "sec", "Safety/Zuverlässigkeit": "rel",
           "Code-Qualität": "qual", "Test & DevOps": "devops"}


@dataclass(frozen=True)
class Kpi:
    kpi_id: str
    kategorie: str
    metrik: str
    einheit: str
    besser: str          # "Hoch" | "Niedrig" (high | low)
    soll: float
    gruen: float
    gelb: float
    rot: float
    tool: str
    decimals: int = 0
    lo: float = 0.0      # plausibility bounds
    hi: float = 1e9
    log: bool = False    # log-linear mapping (MTBF, deploy frequency)
    shift: float = 0.0   # calibration offset (rare events such as secrets)


# 24 KPIs - identical to the catalog in docs/migration/baseline-tracking.md
KPIS: list[Kpi] = [
    Kpi("P01", "Performance", "Antwortzeit P95", "ms", "Niedrig", 200, 200, 400, 600, "APM", 0, 60, 950),
    Kpi("P02", "Performance", "Durchsatz", "req/s", "Hoch", 500, 500, 300, 150, "k6 / JMeter", 0, 60, 1400),
    Kpi("P03", "Performance", "CPU-Auslastung Ø", "%", "Niedrig", 70, 70, 85, 95, "Prometheus", 0, 18, 97),
    Kpi("P04", "Performance", "Heap-Verbrauch Ø", "MB", "Niedrig", 1536, 1536, 2048, 2560, "Micrometer", 0, 380, 3400),
    Kpi("P05", "Performance", "DB-Query-Zeit Ø", "ms", "Niedrig", 50, 50, 100, 200, "Oracle AWR", 0, 8, 260),
    Kpi("S01", "Security", "Kritische CVEs (Critical+High)", "Anzahl", "Niedrig", 0, 0, 5, 10, "Snyk", 0, 0, 30, shift=0.12),
    Kpi("S02", "Security", "Veraltete Dependencies", "Anzahl", "Niedrig", 5, 5, 15, 30, "Renovate", 0, 0, 70),
    Kpi("S03", "Security", "SAST-Findings (Blocker)", "Anzahl", "Niedrig", 0, 0, 3, 10, "SonarQube", 0, 0, 20),
    Kpi("S04", "Security", "Secrets im Code", "Anzahl", "Niedrig", 0, 0, 1, 3, "GitGuardian", 0, 0, 5, shift=0.32),
    Kpi("S05", "Security", "OWASP-Top-10-Abdeckung", "%", "Hoch", 100, 100, 90, 70, "ZAP / Pentest", 0, 55, 100),
    Kpi("R01", "Safety/Zuverlässigkeit", "Verfügbarkeit", "%", "Hoch", 99.9, 99.9, 99.5, 99, "Uptime-Monitoring", 2, 98.5, 99.99),
    Kpi("R02", "Safety/Zuverlässigkeit", "Fehlerrate", "%", "Niedrig", 0.5, 0.5, 2, 5, "APM", 1, 0.1, 6.5),
    Kpi("R03", "Safety/Zuverlässigkeit", "MTBF", "h", "Hoch", 720, 720, 240, 100, "Incident-Mgmt", 0, 48, 2200, True),
    Kpi("R04", "Safety/Zuverlässigkeit", "MTTR", "min", "Niedrig", 30, 30, 60, 120, "PagerDuty", 0, 8, 240),
    Kpi("Q01", "Code-Qualität", "Zyklomatische Komplexität Ø", "Wert", "Niedrig", 10, 10, 20, 30, "SonarQube", 1, 3, 38),
    Kpi("Q02", "Code-Qualität", "Technical Debt Ratio", "%", "Niedrig", 5, 5, 10, 20, "SonarQube", 1, 0.5, 26),
    Kpi("Q03", "Code-Qualität", "Code-Duplikation", "%", "Niedrig", 3, 3, 10, 20, "SonarQube", 1, 0.3, 24),
    Kpi("Q04", "Code-Qualität", "Maintainability (A=1 … E=5)", "Score", "Niedrig", 1, 1, 2, 4, "SonarQube", 0, 1, 5),
    Kpi("Q05", "Code-Qualität", "Bugs (Blocker+Critical)", "Anzahl", "Niedrig", 0, 0, 3, 10, "SonarQube", 0, 0, 25),
    Kpi("T01", "Test & DevOps", "Unit-Test-Coverage", "%", "Hoch", 80, 80, 60, 40, "JaCoCo", 0, 12, 92),
    Kpi("T02", "Test & DevOps", "Integration-Test-Coverage", "%", "Hoch", 60, 60, 40, 25, "JaCoCo / Testcontainers", 0, 4, 80),
    Kpi("T03", "Test & DevOps", "Deployment-Frequenz", "Deploys/Woche", "Hoch", 2, 2, 1, 0.5, "GitHub Actions", 1, 0.1, 8, True),
    Kpi("T04", "Test & DevOps", "Build-Dauer Ø", "min", "Niedrig", 10, 10, 20, 30, "GitHub Actions", 0, 3, 48),
    Kpi("T05", "Test & DevOps", "Change Failure Rate", "%", "Niedrig", 5, 5, 15, 25, "CI/CD + Incident", 0, 1, 38),
]
KPI_BY_ID = {k.kpi_id: k for k in KPIS}


@dataclass(frozen=True)
class Modul:
    produkt_id: str
    produkt: str
    modul_id: str
    modul: str
    kritikalitaet: str       # Hoch | Mittel | Niedrig (high | medium | low)
    team: str
    stack_ist: str
    stack_ziel: str
    cluster: str             # Core-Kern | Integration | SaaS | KI-Plattform | Kooperation
    betrieb: str             # operating model as-is
    reife: tuple             # maturity 0..1 per category (perf, sec, rel, qual, devops)
    overrides: dict = field(default_factory=dict)   # KPI-specific maturity


MONO = "On-Prem · Monolith"
MIDDLEWARE = "On-Prem · Middleware"
CONTAINER = "Container · Kubernetes"
HOSTING = "Hosting · VM, mandantenfähig"

J17_ORA = "Java 17, Spring, Oracle"
J21_PG = "Java 21, Spring Boot 3, PostgreSQL"

MODULES: list[Modul] = [
    # P01 Core Trade Credit
    Modul("P01", "Core Trade Credit", "M0101", "Credit-Limit-Engine", "Hoch", "Team Core Risk", J17_ORA, J21_PG,
          "Core-Kern", MONO, (.62, .40, .55, .40, .30), {"P01": .68, "T01": .55, "S01": .37}),
    Modul("P01", "Core Trade Credit", "M0102", "Bonitäts-Scoring", "Hoch", "Team Core Risk", J17_ORA, J21_PG,
          "Core-Kern", MONO, (.50, .35, .50, .35, .25)),
    Modul("P01", "Core Trade Credit", "M0103", "Mahnwesen & Forderungen", "Mittel", "Team Core Risk",
          "Java 17, Spring, Oracle, Angular", "Java 21, Spring Boot 3, React/TS", "Core-Kern", MONO, (.45, .30, .45, .25, .18)),
    Modul("P01", "Core Trade Credit", "M0104", "Konzernverflechtung", "Mittel", "Team Core Risk", J17_ORA, J21_PG,
          "Core-Kern", MONO, (.35, .40, .50, .35, .22)),
    Modul("P01", "Core Trade Credit", "M0105", "WKV-Anbindung", "Hoch", "Team Core Risk",
          "Java 17, Spring, SOAP/JAXB", "Java 21, Spring Boot 3, REST/Events", "Core-Kern", MONO, (.45, .25, .40, .30, .20)),
    # P02 Core POS Credit
    Modul("P02", "Core POS Credit", "M0201", "POS-Bonitätsschnittstelle", "Hoch", "Team Core Verticals",
          "Java 17, Spring, REST/SOAP", "Java 21, Spring Boot 3, REST", "Core-Kern", MONO, (.40, .30, .38, .35, .22)),
    Modul("P02", "Core POS Credit", "M0202", "Bauobjekt-Limite", "Niedrig", "Team Core Verticals",
          "Java 17, Spring, GWT", "Java 21, Spring Boot 3, React/TS", "Core-Kern", MONO, (.45, .30, .55, .25, .20)),
    # P03 Core Loan Origination
    Modul("P03", "Core Loan Origination", "M0301", "STP-Entscheidungsengine", "Hoch", "Team Financial Services",
          "Java 17, Spring, BPMN, Oracle", "Java 21, Spring Boot 3, BPMN, K8s (HA)", "Core-Kern", MONO, (.55, .45, .62, .40, .32)),
    Modul("P03", "Core Loan Origination", "M0302", "Rating & MaRisk-Reporting", "Hoch", "Team Financial Services",
          "Java 17, Spring, Oracle, MS SQL", J21_PG, "Core-Kern", MONO, (.40, .42, .50, .32, .25)),
    Modul("P03", "Core Loan Origination", "M0303", "BPMN-Workflow-Engine", "Mittel", "Team Financial Services",
          "Java 17, BPMN-Engine, Oracle", "Java 21, BPMN (Container), PostgreSQL", "Core-Kern", MONO, (.38, .38, .45, .30, .22)),
    # P04 Core Credit Underwriting
    Modul("P04", "Core Credit Underwriting", "M0401", "Underwriting-Engine", "Hoch", "Team Credit Insurance",
          "Java 17, Spring, Multi-Tenant, Oracle", "Java 21, Spring Boot 3, Multi-Tenant, K8s", "Core-Kern", MONO, (.48, .38, .50, .35, .25)),
    Modul("P04", "Core Credit Underwriting", "M0402", "Policenverwaltung", "Mittel", "Team Credit Insurance", J17_ORA, J21_PG,
          "Core-Kern", MONO, (.42, .35, .50, .30, .20)),
    Modul("P04", "Core Credit Underwriting", "M0403", "Kundenportal (GWT)", "Mittel", "Team Credit Insurance",
          "Java 17, GWT, SOAP", "React/TS, REST, Java 21", "Core-Kern", MONO, (.30, .15, .40, .15, .15)),
    Modul("P04", "Core Credit Underwriting", "M0404", "Mandantenverwaltung", "Mittel", "Team Credit Insurance",
          "Java 17, Spring, Multi-Tenant", "Java 21, Spring Boot 3, K8s Namespaces", "Core-Kern", MONO, (.45, .40, .55, .40, .25)),
    # P05 Core Surety Bonds
    Modul("P05", "Core Surety Bonds", "M0501", "Antragsstrecke (Portal)", "Mittel", "Team Surety",
          "Java 17, Spring, React/TS", "Java 21, Spring Boot 3, React/TS", "Core-Kern", MONO, (.55, .50, .55, .50, .40)),
    Modul("P05", "Core Surety Bonds", "M0502", "Digitale Urkunden", "Hoch", "Team Surety",
          "Java 17, Spring, PDF/Signatur", "Java 21, Signatur-Service (Container)", "Core-Kern", MONO, (.45, .40, .50, .40, .30)),
    Modul("P05", "Core Surety Bonds", "M0503", "Avalverwaltung", "Niedrig", "Team Surety", J17_ORA, J21_PG,
          "Core-Kern", MONO, (.45, .38, .55, .35, .22)),
    # P06 Core Integration Hub
    Modul("P06", "Core Integration Hub", "M0601", "SAP-Konnektor", "Hoch", "Team Integration",
          "Java 17, SOAP/IDoc, MQ", "Java 21, Spring Integration, Kafka", "Integration", MIDDLEWARE, (.40, .22, .35, .30, .22)),
    Modul("P06", "Core Integration Hub", "M0602", "Auskunftei-Gateway (45+)", "Hoch", "Team Integration",
          "Java 17, REST/SOAP, XML", "Java 21, REST, API-Gateway", "Integration", MIDDLEWARE, (.35, .20, .32, .28, .25)),
    Modul("P06", "Core Integration Hub", "M0603", "Versicherer-Gateway", "Mittel", "Team Integration",
          "Java 17, SOAP, XML", "Java 21, REST, API-Gateway", "Integration", MIDDLEWARE, (.40, .28, .42, .32, .22)),
    Modul("P06", "Core Integration Hub", "M0604", "Message-Broker", "Hoch", "Team Integration",
          "IBM MQ / JMS", "Kafka (Container)", "Integration", MIDDLEWARE, (.50, .35, .45, .45, .30)),
    # P07 Statement Analytics
    Modul("P07", "Statement Analytics", "M0701", "PDF-/OCR-Import", "Mittel", "Team SaaS",
          "Java 17, Python-OCR, K8s", "Java 21, DocExtract-LLM, K8s", "SaaS", CONTAINER, (.55, .60, .70, .65, .78)),
    Modul("P07", "Statement Analytics", "M0702", "Bilanz-Analyse", "Mittel", "Team SaaS",
          "Java 17, React, K8s", "Java 21, React, K8s", "SaaS", CONTAINER, (.70, .65, .78, .70, .82)),
    Modul("P07", "Statement Analytics", "M0703", "Peer-Group-Benchmark", "Niedrig", "Team SaaS",
          "Java 17, React, K8s", "Java 21, React, K8s", "SaaS", CONTAINER, (.72, .65, .75, .72, .85)),
    # P08 Partner Screening
    Modul("P08", "Partner Screening", "M0801", "Sanktionslisten-Screening", "Hoch", "Team SaaS",
          "Java 17, Spring, React, K8s", "Java 21, Spring Boot 3, K8s", "SaaS", CONTAINER, (.62, .70, .72, .68, .80)),
    Modul("P08", "Partner Screening", "M0802", "LkSG-Monitoring", "Mittel", "Team SaaS",
          "Java 17, Spring, React, K8s", "Java 21, Spring Boot 3, K8s", "SaaS", CONTAINER, (.68, .62, .75, .70, .82)),
    # P09 Default Risk AI
    Modul("P09", "Default Risk AI", "M0901", "Ausfallprognose", "Hoch", "Team KI",
          "Python, XGBoost", "Python, MLOps, LLM", "KI-Plattform", CONTAINER, (.62, .48, .70, .55, .72)),
    Modul("P09", "Default Risk AI", "M0902", "LLM-Bilanzextraktion", "Mittel", "Team KI",
          "Python, LLM, OCR", "Python, MLOps, LLM (EU AI Act)", "KI-Plattform", CONTAINER, (.45, .45, .62, .55, .70)),
    # P10 Multi-Insurer Desk
    Modul("P10", "Multi-Insurer Desk", "M1001", "Multi-Versicherer-Portal", "Mittel", "Team Syndication",
          "Java 17, Spring, GWT", "Java 21, React/TS, K8s", "Kooperation", HOSTING, (.45, .32, .52, .32, .30)),
    Modul("P10", "Multi-Insurer Desk", "M1002", "Mandanten-Hosting", "Mittel", "Team Syndication",
          "Java 17, Spring, VM-Hosting", "Java 21, K8s Multi-Tenant", "Kooperation", HOSTING, (.50, .40, .55, .40, .35)),
]
MOD_BY_ID = {m.modul_id: m for m in MODULES}

# Fixed values from the original workbook (CW 46) - kept as they are.
FIXED = {
    ("M0101", "P01", 46): (185, "Latenz stabil"),
    ("M0101", "T01", 46): (72, "Coverage gesunken"),
    ("M0101", "S01", 46): (3, "3 High-CVEs offen"),
}

# Individual business comments (reference date CW 46) - illustrative.
COMMENTS = {
    ("M0403", "S01"): "GWT-Abhängigkeiten ohne Security-Patches",
    ("M0403", "Q02"): "Legacy-UI, Ablösung durch React/TS geplant",
    ("M0602", "S02"): "SOAP/JAXB-Stack veraltet",
    ("M0602", "R04"): "Störungen bei externen Auskunfteien schwer eingrenzbar",
    ("M0601", "S01"): "IDoc-Parser-Bibliothek mit offenen CVEs",
    ("M0105", "T05"): "Manuelle Release-Schritte",
    ("M0301", "R01"): "STP-Kernprozess — HA-Cluster geplant",
    ("M0302", "P05"): "Reporting-Abfragen auf Oracle ohne Index",
    ("M0103", "T03"): "Release nur im Quartalszyklus",
    ("M0702", "T03"): "Continuous Delivery über K8s",
    ("M0801", "S01"): "Dependabot aktiv, CVEs zeitnah geschlossen",
    ("M0901", "T03"): "MLOps-Pipeline automatisiert",
    ("M0902", "S05"): "LLM-spezifische Prüfungen (Prompt-Injection) ergänzen",
    ("M1001", "Q04"): "GWT-Frontend schwer wartbar",
}


def week_monday(kw: int, year: int = YEAR) -> date:
    return date.fromisocalendar(year, kw, 1)


def _value_from_reife(k: Kpi, m: float) -> float:
    """Calibrated mapping maturity → measurement.

    Maturity M_GREEN hits the green threshold, M_YELLOW the amber threshold (linear or log-linear).
    """
    if k.log:
        g, y = math.log(k.gruen), math.log(k.gelb)
    else:
        g, y = k.gruen, k.gelb
    span = (g - y) / (M_GREEN - M_YELLOW)   # change in value per unit of maturity (sign depends on the direction)
    v = g + (m - M_GREEN) * span
    if k.log:
        v = math.exp(v)
    return min(max(v, k.lo), k.hi)


def generate_measurements() -> list[dict]:
    """Generates measurements: 30 modules × 24 KPIs × 8 weeks (reproducible)."""
    rng = random.Random(SEED)
    rows = []
    for mod in MODULES:
        for k in KPIS:
            idx = CATEGORIES.index(k.kategorie)
            base = mod.overrides.get(k.kpi_id, mod.reife[idx])
            module_offset = rng.gauss(0, 0.07) if k.kpi_id not in mod.overrides else 0.0
            drift = rng.choice([-0.004, 0.0, 0.0, 0.004])   # slight weekly drift
            for i, kw in enumerate(WEEKS):
                m = base + module_offset + drift * i + rng.gauss(0, 0.025)
                v = round(_value_from_reife(k, m + k.shift), k.decimals)
                if k.decimals == 0:
                    v = int(v)
                comment = ""
                fixed = FIXED.get((mod.modul_id, k.kpi_id, kw))
                if fixed:
                    v, comment = fixed
                elif kw == 46:
                    comment = COMMENTS.get((mod.modul_id, k.kpi_id), "")
                rows.append({"datum": week_monday(kw), "kw": kw, "modul_id": mod.modul_id,
                             "kpi_id": k.kpi_id, "ist": v, "kommentar": comment})
    return rows


def ampel(k: Kpi, ist: float) -> str:
    """Same logic as the Excel formula in Measurements_Log[Ampel_Status]."""
    if k.besser == "Hoch":
        if ist >= k.gruen:
            return "GRÜN"
        return "GELB" if ist >= k.gelb else "ROT"
    if ist <= k.gruen:
        return "GRÜN"
    return "GELB" if ist <= k.gelb else "ROT"


def abweichung(k: Kpi, ist: float):
    """Same as the Excel formula: positive = better than target; target = 0 → None (Excel: "")."""
    if k.soll == 0:
        return None
    if k.besser == "Hoch":
        return (ist - k.soll) / k.soll
    return (k.soll - ist) / k.soll
