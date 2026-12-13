"""
Regulatory radar ("Legals" area): master data, synthetic data set and assessment logic.

System boundary: only the software, configuration and data processing in the 26 containers and 13 networks from
docker-compose.yml (project "risk-platform", page /netzwerk) is assessed. Organizational obligations outside the
containers appear only as context (status "nicht_anwendbar" with a reason).

Data chain (like the as-is analysis):
    compliance_model.py → build_compliance_workbook.py → recalc_excel.ps1 → analyze_compliance.py → compliance.json

IMPORTANT: All implementation states, evidence and audit findings are SYNTHETIC (reproducible, seed 2026) and
illustrative. Whether a regulation applies is a model assumption for the containers of this demonstrator - no legal
advice and no statement about the actual state of an independent B2B FinTech reference portfolio. Deadlines and references have been checked
against the official sources (as of: see field "stand_quelle").

The assessment logic at the end of this file is identical to the Excel formulas of the workbook
(docs/compliance/Regulatorik_Tracking.xlsx); tests/test_compliance.py checks that they match.
"""
from __future__ import annotations

import calendar
import math
import random
from dataclasses import dataclass
from datetime import date, timedelta

from budget_model import VERRECHNUNGSSATZ_EUR_H

# ---------------------------------------------------------------------------------------------------- Parameters

SEED = 2026
#: Default reference date (can be changed in the workbook: sheet Kennzahlen, cell B4)
STICHTAG = date(2026, 11, 18)
#: Implementation capacity for compliance work in person-days per month (buffer L05)
KAPAZITAET_PT_MONAT = 15
#: Default validity of a piece of evidence (12 months = 365 days)
NACHWEIS_GUELTIGKEIT_MONATE = 12
#: Window for deadline-critical gaps (L04)
FRISTFENSTER_TAGE = 180
#: A buffer below this limit makes a regulation "gefährdet" (at risk)
PUFFER_SCHWELLE_TAGE = 30
#: Daily rate for L06 - from budget_model.py (8 h × internal billing rate)
TAGESSATZ_EUR = 8 * VERRECHNUNGSSATZ_EUR_H
#: Monthly states in the history (backwards up to the reference date)
VERLAUF_MONATE = 12
#: Minimum remaining effort of an expired piece of evidence (re-verification)
REVERIFIKATION_PT = 2
#: Reference-date preview without further measures
VORSCHAU = [("ist", 0), ("+6m", 6), ("+12m", 12)]

DISCLAIMER = ("Illustrativ: synthetische Umsetzungsstände, Nachweise und Audit-Feststellungen (Seed 2026) für die "
              "Container dieses Demonstrators. Anwendbarkeit ist eine Modellannahme, keine Rechtsberatung und keine "
              "Aussage über den tatsächlichen Stand eines konkreten Unternehmens (Referenzarchitektur-Studie).")

# ---------------------------------------------------------------------------------------------------- System boundary

#: The ten products with the hosting class of their database (like PLATFORM_DB_HOSTING in docker-compose.yml)
PRODUKTE: list[dict] = [
    {"slug": "trade-credit", "name": "Core Trade Credit", "hosting": "on-premises"},
    {"slug": "pos-credit", "name": "Core POS Credit", "hosting": "on-premises"},
    {"slug": "loan-origination", "name": "Core Loan Origination", "hosting": "on-premises"},
    {"slug": "credit-underwriting", "name": "Core Credit Underwriting", "hosting": "cloud-hosting"},
    {"slug": "surety-bonds", "name": "Core Surety Bonds", "hosting": "on-premises"},
    {"slug": "integration-hub", "name": "Core Integration Hub", "hosting": "on-premises"},
    {"slug": "statement-analytics", "name": "Statement Analytics", "hosting": "cloud-hosting"},
    {"slug": "partner-compliance", "name": "Partner Screening", "hosting": "cloud-hosting"},
    {"slug": "default-scoring", "name": "Default Risk AI", "hosting": "cloud-hosting"},
    {"slug": "syndicate-desk", "name": "Multi-Insurer Desk", "hosting": "cloud-hosting"},
]
for _p in PRODUKTE:
    _p["db"] = f"db-{_p['slug']}"
    _p["db_container"] = ("CloudHosting_" if _p["hosting"] == "cloud-hosting" else "OnPremises_") + f"{_p['slug']}-db"
    _p["tls"] = _p["hosting"] == "cloud-hosting"

P = [p["slug"] for p in PRODUKTE]
CLOUD = [p["slug"] for p in PRODUKTE if p["hosting"] == "cloud-hosting"]
ONPREM = [p["slug"] for p in PRODUKTE if p["hosting"] == "on-premises"]
MON = ["prometheus", "grafana", "traffic", "ki-auditor"]


def db(slugs: list[str]) -> list[str]:
    return [f"db-{s}" for s in slugs]


def paar(slugs: list[str]) -> list[str]:
    """Product containers and their databases."""
    return [*slugs, *db(slugs)]


#: Container layers (group label io.riskplatform.group) in the order of the "Netzwerk" page
SCHICHTEN: list[dict] = [
    {"id": "gateway", "label": "Zugang & Gateway", "container": ["frontend"],
     "text": "Nginx als Dashboard und API-Gateway zwischen den Netzen edge und backend; liefert auch die Legals-Seiten aus."},
    {"id": "monolith", "label": "Ist-Monolith", "container": ["backend"],
     "text": "Spring-Boot-Prozess mit allen zehn Produktmodulen im Speicher; Rückfall, solange ein Produkt-Container fehlt."},
    {"id": "product", "label": "Produkt-Container", "container": list(P),
     "text": "Zehn eigenständige Produkt-Services inklusive eingebetteter Apps unter /apps/<produkt>/ (ADR-0005)."},
    {"id": "database", "label": "Datenbank-Container", "container": db(P),
     "text": "Zehn PostgreSQL-17-Container, je einer im isolierten 1:1-Paar-Netz ohne Port (ADR-0006)."},
    {"id": "monitoring", "label": "Betrieb & Monitoring", "container": list(MON),
     "text": "Prometheus, Grafana, Lastgenerator und KI-Auditor (Telemetrie-Airlock) im internen Netz backend."},
]
SCHICHT_IDS = [s["id"] for s in SCHICHTEN]
CONTAINER_SCHICHT = {c: s["id"] for s in SCHICHTEN for c in s["container"]}
CONTAINER = list(CONTAINER_SCHICHT)                       # 26 services from docker-compose.yml
NETZE = ["edge", "backend", "llm-egress", *db(P)]         # 13 networks from docker-compose.yml
IMAGES = ["frontend", "backend", "ki-auditor", *P, *db(P)]  # self-built images risk-platform/*

QUADRANTEN: list[dict] = [  # order = position in the radar: top right, bottom right, bottom left, top left
    {"id": "finanzaufsicht", "label": "Finanz- & Versicherungsaufsicht", "kurz": "Finanzaufsicht"},
    {"id": "cyber", "label": "Informationssicherheit & Cyber", "kurz": "Cyber"},
    {"id": "daten_ki", "label": "Daten, KI & Rechnungslegung", "kurz": "Daten & KI"},
    {"id": "regtech", "label": "RegTech, Produkt- & Lieferkettenpflichten", "kurz": "RegTech"},
]
RINGE: list[dict] = [  # from the inside out
    {"id": "gilt", "label": "Gilt", "regel": "Bereits anwendbar: Das maßgebliche Pflichtenpaket gilt am oder vor dem Stichtag."},
    {"id": "gilt_bald", "label": "Gilt bald", "regel": "Anwendbar in höchstens 12 Monaten ab Stichtag."},
    {"id": "spaeter", "label": "Später", "regel": "Anwendbar in mehr als 12 Monaten ab Stichtag."},
    {"id": "beobachten", "label": "Beobachten", "regel": "Anwendbarkeit oder Termin noch offen – beobachten, nicht umsetzen."},
]
BETROFFENHEIT: list[dict] = [
    {"id": "direkt", "label": "direkt",
     "text": "Unmittelbare Pflicht für Bau, Konfiguration und Betrieb der Container und Images."},
    {"id": "indirekt", "label": "indirekt über Kunden",
     "text": "Aufsichts- und Auslagerungspflichten regulierter Kunden an die Betriebsumgebung der Container."},
    {"id": "produktfunktion", "label": "Produktfunktion",
     "text": "Fachlogik und REST-API eines Containers helfen Kunden, ihre gesetzliche Pflicht zu erfüllen."},
]
STATUS: list[dict] = [  # precedence in the assessment: overdue > at risk > fulfilled > on plan
    {"id": "erfuellt", "label": "erfüllt", "ton": "ok"},
    {"id": "im_plan", "label": "im Plan", "ton": "info"},
    {"id": "gefaehrdet", "label": "gefährdet", "ton": "warn"},
    {"id": "ueberfaellig", "label": "überfällig", "ton": "bad"},
]
HOSTING_SCOPE = {"alle": "Alle Container", "cloud-hosting": "Nur Cloud-Hosting (TLS)", "on-premises": "Nur On-Premises"}

ANF_STATUS = ["nachgewiesen", "umgesetzt_ohne_nachweis", "in_umsetzung", "offen", "nicht_anwendbar"]
ANF_STATUS_LABEL = {"nachgewiesen": "nachgewiesen", "umgesetzt_ohne_nachweis": "umgesetzt, ohne Nachweis",
                    "in_umsetzung": "in Umsetzung", "offen": "offen", "nicht_anwendbar": "nicht anwendbar"}
ERFUELLUNG = {"nachgewiesen": 1.0, "umgesetzt_ohne_nachweis": 0.5, "in_umsetzung": 0.25, "offen": 0.0}
KRITIKALITAET = ["hoch", "mittel", "niedrig"]
GEWICHT = {"hoch": 3, "mittel": 2, "niedrig": 1}

#: Live checks in the browser (frontend/src/legalLive.ts) - the same requests as the "Netzwerk" page
LIVE_CHECKS: list[dict] = [
    {"id": "cloud_db_tls", "titel": "TLS der Cloud-Datenbanken", "bezug": "BSI C5 · ISO/IEC 27001 · DSGVO Art. 32",
     "regel": "Die fünf Produkte mit Hosting-Klasse CLOUD_HOSTING melden über /api/<produkt>/service-info eine "
              "TLS-Verbindung zu ihrer Datenbank."},
    {"id": "onprem_db_tls_gap", "titel": "TLS-Lücke der On-Prem-Datenbanken", "bezug": "ISO/IEC 27001 · DORA",
     "regel": "Die fünf ON_PREMISES-Produkte verbinden sich ohne TLS (sslmode=disable) – das bestätigt die "
              "dokumentierte Nachrüstung."},
    {"id": "service_isolation", "titel": "Isolation je Produkt", "bezug": "DORA · MaRisk AT 9 · ADR-0001",
     "regel": "Wie viele Produkte laufen als eigener Container mit eigener Datenbank, wie viele über den "
              "Strangler-Rückfall im Monolithen?"},
    {"id": "db_availability", "titel": "Verfügbarkeit der Produktdatenbanken", "bezug": "DORA Art. 11 · KPI R01",
     "regel": "Alle gestarteten Produktdatenbanken melden Status UP; ein gestoppter Container (z. B. db-partner-compliance) fällt "
              "sofort auf."},
    {"id": "monitoring_active", "titel": "Monitoring aktiv", "bezug": "NIS-2 · DORA · ISO/IEC 27001 A.8.16",
     "regel": "Prometheus (Messziele) und Grafana (Gesundheitsprüfung) antworten im internen Netz backend."},
]
LIVE_CHECK_IDS = [c["id"] for c in LIVE_CHECKS]

AMTLICHE_DOMAINS = ("eur-lex.europa.eu", "www.bafin.de", "www.eba.europa.eu", "www.bsi.bund.de",
                    "www.gesetze-im-internet.de", "www.bundesfinanzministerium.de")

# ---------------------------------------------------------------------------------------------------- Data structures


@dataclass(frozen=True)
class Regelwerk:
    nr: int
    id: str
    name: str
    kurzname: str
    quadrant: str
    betroffenheit: str
    produkte: tuple[str, ...]
    container_gruppen: tuple[str, ...]
    hosting_scope: str
    quelle_titel: str
    quelle_url: str
    stand_quelle: str
    begruendung: str
    naechster_schritt: str
    verantwortliche_rolle: str
    annahme: bool = False
    annahme_hinweis: str = ""
    beobachten: bool = False
    nachweis_gueltigkeit_monate: int = NACHWEIS_GUELTIGKEIT_MONATE
    tech_radar_nr: tuple[int, ...] = ()


@dataclass(frozen=True)
class Paket:
    paket_id: str
    regelwerk_nr: int
    titel: str
    gilt_ab: date | None
    meldepflicht: bool = False
    meldefrist_stunden: int | None = None
    prozess_dokumentiert: bool = False
    uebung_datum: date | None = None
    hinweis: str = ""


@dataclass(frozen=True)
class Anforderung:
    anforderung_id: str
    paket_id: str
    regelwerk_nr: int
    titel: str
    container_ziel: str
    container: tuple[str, ...]
    kritikalitaet: str
    status: str
    nachweis_art: str
    restaufwand_pt: int
    verantwortliche_rolle: str
    kpi_bezug: tuple[str, ...] = ()
    live_check: str | None = None
    nicht_anwendbar_grund: str = ""
    begonnen_am: date | None = None
    umgesetzt_am: date | None = None

    @property
    def schichten(self) -> tuple[str, ...]:
        return tuple(s for s in SCHICHT_IDS if any(CONTAINER_SCHICHT.get(c) == s for c in self.container))

    @property
    def produkte(self) -> tuple[str, ...]:
        return tuple(p for p in P if p in self.container or f"db-{p}" in self.container)


@dataclass(frozen=True)
class Nachweis:
    nachweis_id: str
    anforderung_id: str
    datum: date
    art: str            # Erstnachweis | Wiederholung (initial evidence | repetition)
    nachweisart: str
    pruefer_rolle: str


@dataclass(frozen=True)
class Feststellung:
    feststellung_id: str
    quelle: str
    audit_art: str      # iso27001 | c5_isae | kundenaudit_dora | kundenaudit_marisk
    regelwerk_nr: int
    titel: str
    container_ziel: str
    container: tuple[str, ...]
    schweregrad: str    # schwer | leicht (major | minor)
    festgestellt_am: date
    frist: date | None
    geschlossen_am: date | None
    verantwortliche_rolle: str
    massnahme: str


@dataclass(frozen=True)
class Parameter:
    """Input cells on the sheet Kennzahlen (B4-B8); default = the constants above."""
    stichtag: date = STICHTAG
    kapazitaet_pt_monat: int = KAPAZITAET_PT_MONAT
    tagessatz_eur: int = TAGESSATZ_EUR
    fristfenster_tage: int = FRISTFENSTER_TAGE
    puffer_schwelle_tage: int = PUFFER_SCHWELLE_TAGE


STANDARD = Parameter()


@dataclass
class Daten:
    regelwerke: list[Regelwerk]
    pakete: list[Paket]
    anforderungen: list[Anforderung]
    nachweise: list[Nachweis]
    audit: list[Feststellung]

    def __post_init__(self):
        self.rw = {r.nr: r for r in self.regelwerke}
        self.pk = {p.paket_id: p for p in self.pakete}
        self.proofs: dict[str, list[date]] = {}
        for n in self.nachweise:
            self.proofs.setdefault(n.anforderung_id, []).append(n.datum)
        for v in self.proofs.values():
            v.sort()


# ---------------------------------------------------------------------------------------------------- Catalog

_d = date.fromisoformat


def _katalog():
    """The 19 regulations with obligation packages and requirements (raw data without evidence data)."""
    rws: list[Regelwerk] = []
    pks: list[Paket] = []
    afs: list[dict] = []

    def rw(**kw):
        kw["produkte"] = tuple(p for p in P if p in kw["produkte"])
        kw["container_gruppen"] = tuple(s for s in SCHICHT_IDS if s in kw["container_gruppen"])
        kw["tech_radar_nr"] = tuple(kw.get("tech_radar_nr", ()))
        rws.append(Regelwerk(**kw))

    def pk(pid, titel, gilt_ab, **kw):
        pks.append(Paket(pid, rws[-1].nr, titel, _d(gilt_ab) if gilt_ab else None, **kw))

    def af(titel, ziel, container, krit, status, art, rolle, rest=0, kpi=(), live=None, grund="",
           seit=None, zuletzt=None, begonnen=None, umgesetzt=None):
        afs.append(dict(paket_id=pks[-1].paket_id, regelwerk_nr=rws[-1].nr, titel=titel, container_ziel=ziel,
                        container=tuple(container), kritikalitaet=krit, status=status, nachweis_art=art,
                        verantwortliche_rolle=rolle, restaufwand_pt=rest, kpi_bezug=tuple(kpi), live_check=live,
                        nicht_anwendbar_grund=grund, seit=seit, zuletzt=zuletzt, begonnen=begonnen, umgesetzt=umgesetzt))

    alle = ["gateway", "monolith", "product", "database", "monitoring"]
    pd = ["product", "database"]

    # ================================================================== Quadrant 1: financial & insurance supervision
    dora_p = ["loan-origination", "credit-underwriting", "surety-bonds", "integration-hub", "statement-analytics", "syndicate-desk"]
    rw(nr=1, id="dora", name="Digital Operational Resilience Act (DORA)", kurzname="DORA", quadrant="finanzaufsicht",
       betroffenheit="indirekt", produkte=dora_p, container_gruppen=alle, hosting_scope="alle",
       quelle_titel="Verordnung (EU) 2022/2554 (DORA)", quelle_url="https://eur-lex.europa.eu/eli/reg/2022/2554/oj",
       stand_quelle="ABl. L 333 vom 27.12.2022 · anwendbar seit 17.01.2025",
       begruendung="Banken und Versicherer unter den Kunden sind Finanzunternehmen im Sinne von DORA. Als "
                   "IKT-Drittdienstleister muss der Container-Stack ihre Pflichten aus Art. 28–30 (Prüf- und "
                   "Zugangsrechte, Ausstiegsstrategie) und ihre Resilienztests (Art. 24–26) tragen. Gateway-Rückfall, "
                   "Healthchecks und Prometheus-Metriken sind belegt; die Notfallübung „Datenbankausfall“ und die "
                   "Mitwirkung am TLPT fehlen, der Exporttest für die Ausstiegsstrategie ist abgelaufen.",
       naechster_schritt="Notfallübung mit „docker compose stop db-<produkt>“ für die vier Finanz- und "
                         "Versicherungsprodukte durchführen und protokollieren; TLPT-Umfang (Gateway und Produkt-APIs) "
                         "mit dem Pilotkunden festlegen; Exporttest wiederholen.",
       verantwortliche_rolle="Leitung Betrieb (SRE)", tech_radar_nr=[9, 12, 32])
    pk("R01-P1", "IKT-Risikomanagement, Resilienztests und Auslagerung (Art. 5–15, 24–30)", "2025-01-17",
       meldepflicht=True, meldefrist_stunden=4, prozess_dokumentiert=True, uebung_datum=_d("2025-09-30"),
       hinweis="Meldepflicht des Kunden für schwerwiegende IKT-Vorfälle (Erstmeldung binnen 4 Stunden nach "
               "Einstufung); der Dienstleister liefert Zeitraum, betroffene Container und Wiederanlauf zu.")
    af("Strangler-Rückfall: Fällt ein Produkt-Container aus, beantwortet der Monolith die API weiter",
       "frontend (nginx.conf: upstream <produkt> … backup → backend)", ["frontend", "backend"], "hoch",
       "nachgewiesen", "Ausfalltest „docker compose stop <produkt>“ (Plattform-Betrieb)", "Plattform-Architektur",
       kpi=["R01"], live="service_isolation")
    af("Gesundheitsprüfungen und Startreihenfolge für Produkt- und Datenbank-Container",
       "docker-compose.yml (healthcheck, depends_on: service_healthy)", paar(dora_p), "mittel", "nachgewiesen",
       "pytest tests/test_compose_databases.py", "Leitung Betrieb (SRE)", kpi=["R01"], live="db_availability")
    af("Betriebsmetriken aller Prozesse über Actuator (Port 8081), nur im internen Netz backend",
       "prometheus → backend:8081, <produkt>:8081 (/actuator/prometheus)", ["prometheus", "grafana", "backend", *dora_p],
       "mittel", "nachgewiesen", "Konfigurationsprüfung deploy/monitoring/prometheus.yml", "Leitung Betrieb (SRE)",
       kpi=["R04"], live="monitoring_active")
    af("Container-Protokolle mit fester Aufbewahrung für die Prüfrechte des Kunden (Art. 30)",
       "x-logging: json-file, max-size 10m, max-file 3", ["frontend", "backend", *paar(dora_p), *MON], "mittel",
       "nachgewiesen", "Konfigurationsprüfung docker-compose.yml", "Leitung Betrieb (SRE)")
    af("Ausstiegsstrategie: Datenexport je Produktdatenbank getestet (Art. 28 Abs. 8)",
       "db-loan-origination … db-syndicate-desk (pg_dump im Paar-Netz)", db(dora_p), "hoch", "nachgewiesen",
       "Exporttest-Protokoll", "Leitung Betrieb (SRE)", seit="2024-10-15", zuletzt="2025-10-07")
    af("Notfallübung „Datenbankausfall“ mit gemessener Wiederanlaufzeit (Art. 11, 24)",
       "docker compose stop db-loan-origination · db-credit-underwriting · db-surety-bonds · db-syndicate-desk",
       paar(["loan-origination", "credit-underwriting", "surety-bonds", "syndicate-desk"]), "hoch", "in_umsetzung",
       "geplant: Übungsprotokoll mit Wiederanlaufzeit", "Leitung Betrieb (SRE)", rest=6, kpi=["R04"],
       live="db_availability", begonnen="2026-08-24")
    af("Mitwirkung am bedrohungsgeleiteten Penetrationstest (TLPT, Art. 26) für Gateway und Produkt-APIs",
       "frontend (/api/*, /apps/*)", ["frontend"], "hoch", "offen", "geplant: TLPT-Bericht des Kunden",
       "Security Engineering", rest=8, kpi=["S05"])

    rw(nr=2, id="kwg-marisk", name="Kreditwesengesetz und MaRisk (AT 9, BTO 1.2)", kurzname="KWG & MaRisk",
       quadrant="finanzaufsicht", betroffenheit="indirekt",
       produkte=["trade-credit", "loan-origination", "default-scoring"], container_gruppen=pd, hosting_scope="alle",
       quelle_titel="BaFin-Rundschreiben 05/2023 (BA) – Mindestanforderungen an das Risikomanagement (MaRisk)",
       quelle_url="https://www.bafin.de/SharedDocs/Downloads/DE/Rundschreiben/dl_rs_05_2023_MaRisk_pdf_BA.pdf?__blob=publicationFile&v=2",
       stand_quelle="Fassung vom 29.06.2023, anzuwenden seit 01.01.2024 · überarbeitet durch RS 06/2024 (BA)",
       begruendung="Banken, Factoring- und Leasinggesellschaften treffen mit den Containern Kreditentscheidungen. "
                   "Nach § 25a KWG und MaRisk BTO 1.2 müssen Entscheidungen nachvollziehbar und risikoklassifiziert "
                   "sein und automatisierte Verfahren menschlich abgesichert werden; AT 9 verlangt eine klar "
                   "abgegrenzte Auslagerung. Alle Anforderungen an die drei Container sind nachgewiesen.",
       naechster_schritt="Nachweise jährlich mit dem Integrationstest der Kreditentscheidung erneuern; die "
                         "unveränderbare Ablage der Entscheidungsprotokolle folgt mit GoBD (Regelwerk 13).",
       verantwortliche_rolle="Product Owner Financial Services", tech_radar_nr=[19, 20, 27])
    pk("R02-P1", "MaRisk AT 4.3.2, AT 9 und BTO 1.2: Kreditprozesse und Auslagerung", "2024-01-01")
    af("Deterministischer STP-Entscheidungspfad mit Prüfpfad je Entscheidung",
       "loan-origination (/api/loan-origination/decide: trail)", ["loan-origination"], "hoch",
       "nachgewiesen", "MockMvc ApiIntegrationTest", "Product Owner Financial Services", kpi=["T02"])
    af("Entscheidungsprotokoll dauerhaft in der Produktdatenbank – übersteht Container-Neustarts",
       "db-loan-origination (Tabelle activity, Flyway V2)", paar(["loan-origination"]), "hoch",
       "nachgewiesen", "Testcontainers ProductDatabasesTest", "Product Owner Financial Services", kpi=["T02"])
    af("Risikoklassifizierung der Kreditnehmer im Entscheidungsergebnis",
       "loan-origination (/decide: Rating-Klasse)", ["loan-origination"], "mittel", "nachgewiesen",
       "JUnit LoanOriginationServiceTest", "Product Owner Financial Services")
    af("Limitentscheidung mit nachvollziehbaren Faktoren (Score, Zahlungsverzug, Umsatz)",
       "trade-credit (/api/trade-credit/evaluate)", ["trade-credit"], "mittel", "nachgewiesen",
       "JUnit TradeCreditServiceTest (Referenzwerte = Python-Mockup)", "Product Owner Financial Services",
       kpi=["T01"])
    af("Menschliche Prüfung ab 20 % Ausfallwahrscheinlichkeit (Vier-Augen-Prinzip)",
       "default-scoring (/api/default-scoring/predict: humanReview)", ["default-scoring"], "hoch", "nachgewiesen",
       "JUnit DefaultScoringServiceTest (REVIEW_THRESHOLD = 0,20)", "Product Owner KI (Default Risk AI)")
    af("Abgegrenzte Auslagerung: eigener Container und eigene Datenbank je Produkt (AT 9)",
       "trade-credit, loan-origination, default-scoring + db-* (ADR-0006)",
       paar(["trade-credit", "loan-origination", "default-scoring"]), "mittel", "nachgewiesen",
       "pytest tests/test_compose_databases.py", "Plattform-Architektur", live="service_isolation")

    rw(nr=3, id="eba-gl-2020-06", name="EBA-Leitlinien zur Kreditvergabe und -überwachung", kurzname="EBA/GL/2020/06",
       quadrant="finanzaufsicht", betroffenheit="produktfunktion",
       produkte=["loan-origination", "statement-analytics", "default-scoring"], container_gruppen=["product"], hosting_scope="alle",
       quelle_titel="EBA/GL/2020/06 – Leitlinien für die Kreditvergabe und Überwachung",
       quelle_url="https://www.eba.europa.eu/activities/single-rulebook/regulatory-activities/credit-risk/guidelines-loan-origination-and-monitoring",
       stand_quelle="anwendbar seit 30.06.2021 · ESG: EBA/GL/2025/01 vom 08.01.2025",
       annahme=True,
       annahme_hinweis="Die ESG-Erweiterung folgt den EBA-Leitlinien zum Management von ESG-Risiken (EBA/GL/2025/01): "
                       "anwendbar seit 11.01.2026, für kleine und nicht komplexe Institute spätestens ab 11.01.2027. "
                       "Annahme: Die Kunden der Plattform sind überwiegend kleine Institute.",
       begruendung="Die Leitlinien verlangen eine Kreditwürdigkeitsprüfung mit Kapitaldienstfähigkeit, "
                   "Sensitivitätsanalysen und laufender Überwachung – genau diese Funktionen liefern Statement Analytics, Core Loan Origination "
                   "und Default Risk AI. Offen ist die Berücksichtigung von ESG-Faktoren, die kleine Institute "
                   "ab 11.01.2027 nachweisen müssen.",
       naechster_schritt="ESG-Risikoscore im Entscheidungsergebnis von Core Loan Origination ergänzen und in der "
                         "Bilanzanalyse von Statement Analytics berechnen; der Puffer bis zur Frist liegt unter 30 Tagen.",
       verantwortliche_rolle="Product Owner Financial Services", tech_radar_nr=[19])
    pk("R03-P1", "Kreditwürdigkeitsprüfung und Überwachung (Abschnitte 5 und 8)", "2021-06-30")
    af("Kapitaldienstfähigkeit und Bilanzkennzahlen je Kreditnehmer", "statement-analytics (/api/statement-analytics/analyze)", ["statement-analytics"],
       "hoch", "nachgewiesen", "JUnit StatementAnalyticsServiceTest", "Product Owner SaaS")
    af("Sensitivitäts- und Faktorenanalyse in der Kreditentscheidung",
       "loan-origination (/api/loan-origination/decide)", ["loan-origination"], "mittel",
       "nachgewiesen", "MockMvc ApiIntegrationTest", "Product Owner Financial Services")
    af("Laufende Überwachung mit Frühwarnindikatoren (Abschnitt 8)", "default-scoring (/api/default-scoring/portfolio: earlyWarnings)",
       ["default-scoring"], "mittel", "nachgewiesen", "JUnit DefaultScoringServiceTest", "Product Owner KI (Default Risk AI)")
    af("Automatisierte Modelle erklärbar: Merkmalsbeiträge je Prognose", "default-scoring (/api/default-scoring/predict: contributions)",
       ["default-scoring"], "hoch", "nachgewiesen", "JUnit DefaultScoringServiceTest", "Product Owner KI (Default Risk AI)")
    pk("R03-P2", "ESG-Faktoren in der Kreditvergabe (EBA/GL/2025/01, kleine und nicht komplexe Institute)", "2027-01-11")
    af("ESG-Risikoscore als Feld im Ergebnis der Kreditentscheidung", "loan-origination (/decide: esgScore)",
       ["loan-origination"], "hoch", "offen", "geplant: MockMvc-Integrationstest", "Product Owner Financial Services",
       rest=8)
    af("ESG-Kennzahlen (CO₂-Intensität, Transitionsrisiko-Klasse) in der Bilanzanalyse", "statement-analytics (/api/statement-analytics/analyze)",
       ["statement-analytics"], "mittel", "in_umsetzung", "geplant: JUnit StatementAnalyticsServiceTest", "Product Owner SaaS", rest=5,
       begonnen="2026-10-12")
    af("ESG-Faktor als erklärter Beitrag in der Ausfallprognose", "default-scoring (/api/default-scoring/predict: contributions)", ["default-scoring"],
       "mittel", "offen", "geplant: JUnit DefaultScoringServiceTest", "Product Owner KI (Default Risk AI)", rest=3)

    vag_p = ["credit-underwriting", "surety-bonds", "syndicate-desk"]
    rw(nr=4, id="vag-solvency-ii", name="Versicherungsaufsichtsgesetz und Solvency II (inkl. Review)",
       kurzname="VAG & Solvency II", quadrant="finanzaufsicht", betroffenheit="indirekt", produkte=vag_p,
       container_gruppen=pd, hosting_scope="alle",
       quelle_titel="Richtlinie (EU) 2025/2 zur Änderung der Solvency-II-Richtlinie 2009/138/EG",
       quelle_url="https://eur-lex.europa.eu/eli/dir/2025/2/oj",
       stand_quelle="in Kraft seit 28.01.2025 · Umsetzung bis 29.01.2027 · anwendbar ab 30.01.2027",
       begruendung="Kredit- und Kautionsversicherer steuern mit Core Credit Underwriting, Core Surety Bonds und Multi-Insurer Desk Kapazitäten, Kumule "
                   "und Avalrahmen. Solvency II verlangt belastbare Daten und eine gesteuerte Auslagerung; der Review "
                   "ändert ab 30.01.2027 Melde- und Risikomanagementanforderungen, die über Exportschnittstellen der "
                   "Container bedient werden.",
       naechster_schritt="Exportschnittstelle für Meldedaten (Multi-Insurer Desk, Core Credit Underwriting) abnehmen und die abgelaufenen "
                         "Datenqualitätsprüfungen erneut nachweisen.",
       verantwortliche_rolle="Product Owner Credit Insurance")
    pk("R04-P1", "Solvency II und VAG: Kumul- und Kapazitätssteuerung, Datenqualität", "2016-01-01")
    af("Kapazitäts- und Kumulsteuerung je Versicherer", "syndicate-desk (/api/syndicate-desk/portfolio)", ["syndicate-desk"], "hoch", "nachgewiesen",
       "JUnit SyndicateDeskServiceTest", "Product Owner Credit Insurance")
    af("Quotenaufteilung auf mehrere Versicherer nachvollziehbar", "syndicate-desk (/api/syndicate-desk/allocate)", ["syndicate-desk"], "hoch",
       "nachgewiesen", "JUnit SyndicateDeskServiceTest", "Product Owner Credit Insurance")
    af("Avalrahmen und Auslastung je Avalkunde", "surety-bonds (/api/surety-bonds/portfolio)", ["surety-bonds"], "mittel",
       "nachgewiesen", "JUnit SuretyBondsServiceTest", "Product Owner Surety")
    af("Underwriting-Entscheidung mit Limit und Begründung", "credit-underwriting (/api/credit-underwriting/underwrite)", ["credit-underwriting"],
       "hoch", "nachgewiesen", "JUnit CreditUnderwritingServiceTest", "Product Owner Credit Insurance")
    af("Datenqualität: Plausibilitätsprüfung aller Eingaben (HTTP 400 mit Meldung)",
       "credit-underwriting, surety-bonds, syndicate-desk (Validierung der REST-API)", vag_p, "mittel", "nachgewiesen",
       "MockMvc ApiIntegrationTest", "Product Owner Credit Insurance")
    pk("R04-P2", "Solvency-II-Review (RL (EU) 2025/2): Melde- und Datenanforderungen", "2027-01-30")
    af("Exportschnittstelle für Solvency-II-Meldedaten (Exposures je Käufer und Land)",
       "syndicate-desk, credit-underwriting (REST-Export, JSON)", paar(["credit-underwriting", "syndicate-desk"]), "mittel", "umgesetzt_ohne_nachweis",
       "geplant: Abnahmetest mit Pilotkunde", "Product Owner Credit Insurance", rest=2, umgesetzt="2026-10-28")
    af("Nachhaltigkeits- und Liquiditätsrisiko-Kennzeichen in den Policenstammdaten",
       "db-credit-underwriting (Schema-Erweiterung, Flyway V4)", paar(["credit-underwriting"]), "mittel", "in_umsetzung",
       "geplant: Testcontainers-Test", "Product Owner Credit Insurance", rest=4, begonnen="2026-09-28")
    af("Datenqualitätsregeln für Meldedaten automatisiert prüfen", "db-syndicate-desk, db-surety-bonds (Prüfregeln, Testcontainers)",
       paar(["surety-bonds", "syndicate-desk"]), "niedrig", "nachgewiesen", "Testcontainers ProductDatabasesTest",
       "Product Owner Credit Insurance", seit="2025-08-20", zuletzt="2025-08-20")

    bait_p = ["loan-origination", "credit-underwriting", "surety-bonds", "syndicate-desk"]
    rw(nr=5, id="bait-vait", name="Aufsichtliche Anforderungen an die IT (BAIT / VAIT)", kurzname="BAIT/VAIT",
       quadrant="finanzaufsicht", betroffenheit="indirekt", produkte=bait_p, container_gruppen=pd,
       hosting_scope="alle", annahme=True, beobachten=True,
       annahme_hinweis="Die VAIT sind mit Ablauf des 16.01.2025 aufgehoben; die BAIT gelten nicht mehr für Institute im "
                       "Anwendungsbereich von DORA und werden mit Ablauf des 31.12.2026 vollständig aufgehoben. Ob "
                       "Kunden außerhalb von DORA bis dahin Anforderungen weitergeben, ist offen.",
       quelle_titel="BaFin-Rundschreiben 10/2017 (BA) – Bankaufsichtliche Anforderungen an die IT (BAIT)",
       quelle_url="https://www.bafin.de/SharedDocs/Veroeffentlichungen/DE/Rundschreiben/2017/rs_1710_ba_BAIT.html",
       stand_quelle="Fassung vom 16.12.2024 · vollständige Aufhebung mit Ablauf des 31.12.2026",
       begruendung="Mit DORA werden die nationalen IT-Rundschreiben abgelöst. Bis zur vollständigen Aufhebung prüft das "
                   "Team, ob Berechtigungs- und Protokollierungsanforderungen aus den BAIT für die vier Finanz- und "
                   "Versicherungs-Container noch vertraglich weitergegeben werden.",
       naechster_schritt="Zuordnung BAIT-Kapitel → DORA-Artikel abschließen; nach dem 31.12.2026 aus dem Radar nehmen.",
       verantwortliche_rolle="Compliance-Verantwortliche")
    pk("R05-P1", "Restanforderungen bis zur Aufhebung (Abgleich mit DORA)", None)
    af("Berechtigungskonzept: eigene App-Rolle „app“ statt Superuser in jeder Produktdatenbank",
       "db-loan-origination, db-credit-underwriting, db-surety-bonds, db-syndicate-desk (deploy/db/init/10-app-role.sh)", db(bait_p),
       "mittel", "nachgewiesen", "Code-Review deploy/db/init/10-app-role.sh", "Plattform-Architektur")
    af("Protokollierung administrativer Datenbankzugriffe", "db-loan-origination … db-syndicate-desk (log_statement für postgres)",
       db(bait_p), "mittel", "offen", "geplant: Konfigurationsprüfung", "Leitung Betrieb (SRE)", rest=3)
    af("Zuordnung BAIT-Kapitel → DORA-Artikel für die vier Produkt-Container",
       "loan-origination, credit-underwriting, surety-bonds, syndicate-desk", bait_p, "niedrig", "in_umsetzung",
       "geplant: Abgleichsliste (Freigabe)", "Compliance-Verantwortliche", rest=2, begonnen="2026-06-15")

    # ================================================================== Quadrant 2: information security & cyber
    rw(nr=6, id="iso-27001", name="ISO/IEC 27001:2022 – Informationssicherheits-Managementsystem",
       kurzname="ISO/IEC 27001", quadrant="cyber", betroffenheit="direkt", produkte=P, container_gruppen=alle,
       hosting_scope="alle", annahme=True,
       annahme_hinweis="Annahme: Das ISMS umfasst den Container-Betrieb und ist nach ISO/IEC 27001:2022 zertifiziert; "
                       "ob nativ oder auf Basis von IT-Grundschutz, ist offen. Die Übergangsfrist für Zertifikate nach "
                       "der Fassung 2013 endete am 31.10.2025.",
       quelle_titel="BSI – ISO 27001-Zertifizierung auf Basis von IT-Grundschutz",
       quelle_url="https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Standards-und-Zertifizierung/Zertifizierung-und-Anerkennung/Zertifizierung-von-Managementsystemen/ISO-27001-Basis-IT-Grundschutz/iso-27001-basis-it-grundschutz_node.html",
       stand_quelle="ISO/IEC 27001:2022 · Übergangsfrist der Fassung 2013 endete am 31.10.2025",
       begruendung="Das ISMS ist die direkte Pflicht für alle 26 Container und 13 Netze: Netzsegmentierung (edge, "
                   "backend intern, llm-egress nur für den KI-Auditor, zehn Paar-Netze), Ressourcengrenzen, Protokollierung und Verschlüsselung sind "
                   "belegt. Das Überwachungsaudit vom 15.09.2026 hat Nebenabweichungen festgestellt (TLS der On-Prem-"
                   "Datenbanken, Passwort-Vorgaben, Rate-Limit, anonymes Grafana); die Korrekturen laufen bis zum "
                   "Re-Zertifizierungsaudit.",
       naechster_schritt="TLS für die fünf On-Prem-Datenbanken aktivieren (DB_TLS=required, sslmode=require), "
                         "Passwort-Vorgaben in einen Secrets-Store überführen, Rate-Limit am Gateway setzen.",
       verantwortliche_rolle="ISMS-Verantwortliche", tech_radar_nr=[9, 12, 32])
    pk("R06-P1", "Anhang-A-Kontrollen der Fassung 2022 (Übergang bis 31.10.2025)", "2025-10-31")
    af("Netzsegmentierung: nur das Gateway im Netz edge, Netz backend intern ohne Internetzugang (A.8.20, A.8.22)",
       "Netze edge und backend (internal: true)", ["frontend", "backend", *P, *MON], "hoch", "nachgewiesen",
       "pytest tests/test_network_map.py", "Plattform-Architektur")
    af("Datenbanken nur im eigenen 1:1-Paar-Netz, ohne veröffentlichten Port (A.8.22)",
       "10 × db-<produkt> (internal: true, keine ports)", paar(P), "hoch", "nachgewiesen",
       "pytest tests/test_compose_databases.py", "Plattform-Architektur")
    af("Verschlüsselte Datenbankverbindungen der fünf Cloud-Paare (A.8.24)",
       "db-credit-underwriting … db-syndicate-desk (DB_TLS=required, sslmode=require)", paar(CLOUD), "hoch", "nachgewiesen",
       "Konfigurationsprüfung + Service-Info (TLSv1.3)", "ISMS-Verantwortliche", live="cloud_db_tls")
    af("Speichergrenzen je Container (A.8.6 Kapazitätsmanagement)", "docker-compose.yml (mem_limit je Dienst)",
       CONTAINER, "mittel", "nachgewiesen", "Konfigurationsprüfung docker-compose.yml", "Leitung Betrieb (SRE)")
    af("Protokollierung mit begrenzter Aufbewahrung (A.8.15)", "x-logging: json-file, max-size 10m, max-file 3",
       CONTAINER, "mittel", "nachgewiesen", "Konfigurationsprüfung docker-compose.yml", "Leitung Betrieb (SRE)")
    af("Sicherheits-Header und ausgeblendete Serverversion am Gateway (A.8.26)",
       "frontend (nginx-headers.conf: CSP, X-Frame-Options; server_tokens off)", ["frontend"], "mittel",
       "nachgewiesen", "Smoke-Test der CI-Pipeline (curl über das Gateway)", "Security Engineering")
    af("Überwachung aller Prozesse (A.8.16)", "prometheus, grafana (Profil monitoring)",
       ["prometheus", "grafana", "backend", *P], "mittel", "nachgewiesen", "Grafana-Dashboard „Plattform-Betrieb“",
       "Leitung Betrieb (SRE)", kpi=["R04"], live="monitoring_active")
    pk("R06-P2", "Korrekturmaßnahmen aus dem Überwachungsaudit 2026 und Re-Zertifizierung", "2027-05-31",
       hinweis="Frist aus dem Auditplan (Annahme): Re-Zertifizierungsaudit Anfang Juni 2027.")
    af("TLS-Nachrüstung der fünf On-Prem-Datenbanken (A.8.24, Nebenabweichung)",
       "db-trade-credit … db-integration-hub (DB_TLS=off, sslmode=disable)", paar(ONPREM), "hoch", "offen",
       "geplant: Konfigurationsprüfung + Service-Info", "Plattform-Architektur", rest=8, live="onprem_db_tls_gap")
    af("Passwort-Vorgaben aus docker-compose.yml und .env in einen Secrets-Store überführen (A.5.17)",
       "docker-compose.yml (${…_DB_PASSWORD:-local-demo-…})", paar(P), "hoch", "in_umsetzung",
       "geplant: Secret-Scan ohne Befund", "Security Engineering", rest=8, kpi=["S04"], begonnen="2026-10-05")
    af("Rate-Limit für /api/* am Gateway (A.8.20, Nebenabweichung)", "frontend (nginx.conf: limit_req fehlt)",
       ["frontend"], "mittel", "offen", "geplant: Lasttest über das Gateway", "Plattform-Architektur", rest=2,
       kpi=["R01"])
    af("Grafana nur mit Anmeldung statt anonymem Lesezugriff (A.5.15)", "grafana (GF_AUTH_ANONYMOUS_ENABLED=true)",
       ["grafana"], "mittel", "offen", "geplant: Konfigurationsprüfung", "Leitung Betrieb (SRE)", rest=1)

    rw(nr=7, id="bsi-c5-isae-3402", name="BSI C5 und ISAE 3402 – Testate für das Cloud-Hosting",
       kurzname="BSI C5 & ISAE 3402", quadrant="cyber", betroffenheit="indirekt", produkte=CLOUD,
       container_gruppen=["gateway", "product", "database", "monitoring"], hosting_scope="cloud-hosting", annahme=True,
       annahme_hinweis="Annahme: DORA-Kunden verlangen für das Cloud-Hosting ein C5-Testat bzw. einen ISAE-3402-Bericht. "
                       "C5:2026 löst C5:2020 ab und gilt für Typ-2-Prüfzeiträume, die am oder nach dem 01.06.2027 "
                       "beginnen; ab 28.02.2027 sind geplante Kontrollanpassungen in der Systembeschreibung anzugeben.",
       quelle_titel="BSI – Cloud Computing Compliance Criteria Catalogue (C5:2026)",
       quelle_url="https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Informationen-und-Empfehlungen/Empfehlungen-nach-Angriffszielen/Cloud-Computing/Kriterienkatalog-C5/C5_2025/C5_2025_node.html",
       stand_quelle="C5:2026 · Typ-2-Prüfzeiträume ab 01.06.2027",
       begruendung="Für die fünf Cloud-Hosting-Paare (Core Credit Underwriting, Statement Analytics, Partner Screening, Default Risk AI, Multi-Insurer Desk) erwarten Kunden ein "
                   "Testat zur Cloud-Sicherheit. Die C5:2020-Basiskriterien sind im Stack belegt (TLS-Pflicht, eigene "
                   "Datenbankrolle, Zugang nur über das Gateway); mit C5:2026 kommen unter anderem SBOM und "
                   "Schwachstellenmanagement hinzu.",
       naechster_schritt="Systembeschreibung auf C5:2026 umstellen und die Typ-2-Prüfperiode ab 01.06.2027 vorbereiten.",
       verantwortliche_rolle="ISMS-Verantwortliche", tech_radar_nr=[9, 31])
    pk("R07-P1", "C5:2020-Basiskriterien und Typ-1-Bericht für das Cloud-Hosting", "2025-01-17",
       hinweis="Kundenanforderung seit Anwendung von DORA (Annahme).")
    af("TLS-Pflicht für die Datenbankverbindungen der fünf Cloud-Paare",
       "db-credit-underwriting, db-statement-analytics, db-partner-compliance, db-default-scoring, db-syndicate-desk (DB_TLS=required)", paar(CLOUD), "hoch", "nachgewiesen",
       "Typ-1-Bericht, Prüfung Service-Info", "ISMS-Verantwortliche", live="cloud_db_tls")
    af("Eigene Datenbankrolle „app“ mit statement_timeout 5 s statt Superuser", "deploy/db/init/10-app-role.sh",
       db(CLOUD), "mittel", "nachgewiesen", "Typ-1-Bericht", "Plattform-Architektur")
    af("Zugang ausschließlich über das Gateway – keine veröffentlichten Ports der Cloud-Paare",
       "frontend (einziger veröffentlichter Port)", ["frontend", *CLOUD], "hoch", "nachgewiesen",
       "pytest tests/test_network_map.py", "Plattform-Architektur")
    af("Betriebsüberwachung der Cloud-Dienste (Kriterienbereich OPS)", "prometheus, grafana", ["prometheus", "grafana"],
       "mittel", "nachgewiesen", "Typ-1-Bericht", "Leitung Betrieb (SRE)", live="monitoring_active")
    pk("R07-P2", "Umstellung auf C5:2026 und ISAE-3402-Typ-2-Prüfperiode", "2027-06-01")
    af("Systembeschreibung C5:2026 mit geplanten Kontrollanpassungen (ab 28.02.2027)", "fünf Cloud-Container-Paare",
       paar(CLOUD), "mittel", "in_umsetzung", "geplant: Systembeschreibung (Freigabe)", "ISMS-Verantwortliche", rest=4,
       begonnen="2026-10-19")
    af("SBOM und Schwachstellenmanagement für die Cloud-Images (neue C5:2026-Kriterien)",
       "risk-platform/credit-underwriting, statement-analytics, partner-compliance, default-scoring, syndicate-desk (Build-Pipeline)", CLOUD, "hoch", "offen",
       "geplant: SBOM-Artefakte der Pipeline", "Security Engineering", rest=6, kpi=["S01", "S02"])
    af("Typ-2-Prüfperiode vorbereiten: Wirksamkeit der Kontrollen über mindestens drei Monate",
       "fünf Cloud-Paare, Gateway, Monitoring", ["frontend", *paar(CLOUD), "prometheus", "grafana"], "mittel", "offen",
       "geplant: Typ-2-Bericht", "ISMS-Verantwortliche", rest=5)

    rw(nr=8, id="nis-2", name="NIS-2-Richtlinie und NIS-2-Umsetzungsgesetz (BSIG)", kurzname="NIS-2", quadrant="cyber",
       betroffenheit="direkt", produkte=P, container_gruppen=alle, hosting_scope="alle", annahme=True,
       annahme_hinweis="Annahme: Als Anbieter von Cloud- und verwalteten Diensten oberhalb der Schwellenwerte ist das "
                       "Unternehmen „wichtige Einrichtung“. Das NIS2UmsuCG gilt seit 06.12.2025 ohne Übergangsfrist; "
                       "die Registrierung beim BSI war bis 06.03.2026 fällig.",
       quelle_titel="Richtlinie (EU) 2022/2555 (NIS-2), in Deutschland umgesetzt durch das NIS2UmsuCG",
       quelle_url="https://eur-lex.europa.eu/eli/dir/2022/2555/oj",
       stand_quelle="NIS2UmsuCG in Kraft seit 06.12.2025 · Registrierung bis 06.03.2026",
       begruendung="Die Pflichten aus §§ 30 und 32 BSIG (Risikomanagement, Erkennung, Kryptografie, Meldewege 24 h/72 h) "
                   "betreffen alle Container und sind im Stack belegt. Die TLS-Lücke der On-Prem-Paare ist in der "
                   "Risikoanalyse bewertet und im ISO-Maßnahmenplan (Regelwerk 6) bis 31.05.2027 terminiert.",
       naechster_schritt="Meldeübung jährlich wiederholen; die Nachweise vom Frühjahr 2026 vor ihrem Ablauf erneuern.",
       verantwortliche_rolle="ISMS-Verantwortliche", tech_radar_nr=[12])
    pk("R08-P1", "Risikomanagementmaßnahmen und Meldepflichten (§§ 30, 32, 33 BSIG)", "2025-12-06",
       meldepflicht=True, meldefrist_stunden=24, prozess_dokumentiert=True, uebung_datum=_d("2026-03-12"),
       hinweis="Frühwarnung binnen 24 Stunden, Meldung binnen 72 Stunden an das BSI.")
    af("Registrierung beim BSI (§ 33 BSIG)", "Organisation (BSI-Portal)", [], "niedrig", "nicht_anwendbar",
       "–", "ISMS-Verantwortliche",
       grund="Organisatorische Pflicht außerhalb der Systemgrenze (BSI-Portal); als Kontext erfasst, zählt nicht in "
             "L01–L04.")
    af("Erkennung von Sicherheitsvorfällen: Messwerte und Fehlerraten aller Prozesse zentral (§ 30 Abs. 2 Nr. 2)",
       "prometheus, grafana (Profil monitoring)", ["prometheus", "grafana", "backend", *P], "hoch", "nachgewiesen",
       "Grafana-Dashboard „Plattform-Betrieb“", "Leitung Betrieb (SRE)", kpi=["R02"], live="monitoring_active",
       seit="2026-01-14", zuletzt="2026-01-14")
    af("Meldeweg 24 h / 72 h: Vorfalldaten (Zeitraum, betroffene Container, Fehlerrate) abrufbar (§ 32)",
       "prometheus (feste Abfragen über /prometheus/api/v1/query)", ["prometheus", "frontend"], "hoch", "nachgewiesen",
       "Meldeübung vom 12.03.2026", "ISMS-Verantwortliche", seit="2026-03-12", zuletzt="2026-03-12")
    af("Kryptografiekonzept: TLS-Pflicht der Cloud-Paare, bewertete Lücke und Nachrüstplan der On-Prem-Paare "
       "(§ 30 Abs. 2 Nr. 8)", "10 × db-<produkt> (DB_TLS)", paar(P), "hoch", "nachgewiesen",
       "Risikoanalyse mit Freigabe der Geschäftsleitung", "ISMS-Verantwortliche", seit="2026-02-09", zuletzt="2026-02-09")
    af("Sicherheit der Lieferkette: feste Versionen der Fremd-Images",
       "prometheus (prom/prometheus:v3.5.0), grafana (grafana/grafana:12.1.0), traffic (alpine:3.22)", MON, "mittel",
       "nachgewiesen", "Konfigurationsprüfung docker-compose.yml", "Security Engineering", seit="2025-12-15",
       zuletzt="2026-06-30")
    af("Backup und Wiederherstellung der Produktdatenbanken (§ 30 Abs. 2 Nr. 3)",
       "Volumes db-<produkt>-data, Startbestand (Flyway V3)", paar(P), "hoch", "nachgewiesen",
       "Wiederherstellungstest (Protokoll)", "Leitung Betrieb (SRE)", kpi=["R04"], seit="2026-02-26",
       zuletzt="2026-09-03")
    af("Zugriffskontrolle: Datenbank nur aus dem eigenen Paar-Netz erreichbar", "db-<produkt> (Paar-Netz, keine Ports)",
       db(P), "mittel", "nachgewiesen", "pytest tests/test_compose_databases.py", "Plattform-Architektur",
       seit="2025-12-04", zuletzt="2026-07-21")

    rw(nr=9, id="cra", name="Cyber Resilience Act (CRA)", kurzname="CRA", quadrant="cyber", betroffenheit="direkt",
       produkte=P, container_gruppen=alle, hosting_scope="alle",
       quelle_titel="Verordnung (EU) 2024/2847 (Cyber Resilience Act)",
       quelle_url="https://eur-lex.europa.eu/eli/reg/2024/2847/oj",
       stand_quelle="in Kraft seit 10.12.2024 · Meldepflichten ab 11.09.2026 · vollständig ab 11.12.2027",
       begruendung="Die Images risk-platform/* (Gateway, Monolith, zehn Produkte, Datenbank) sind Produkte mit "
                   "digitalen Elementen. Seit 11.09.2026 sind aktiv ausgenutzte Schwachstellen binnen 24 Stunden zu "
                   "melden – der Meldekanal aus der Pipeline ist noch nicht getestet und betrifft alle Images. Ab "
                   "11.12.2027 folgen SBOM, CVE-Gate und koordinierte Offenlegung.",
       naechster_schritt="Meldekanal zur einheitlichen Meldeplattform aus der CI-Pipeline testen; SBOM-Erzeugung "
                         "(CycloneDX) und CVE-Gate in die Pipeline aufnehmen.",
       verantwortliche_rolle="Security Engineering", tech_radar_nr=[31])
    pk("R09-P1", "Meldepflichten für aktiv ausgenutzte Schwachstellen und schwerwiegende Vorfälle (Art. 14)",
       "2026-09-11", meldepflicht=True, meldefrist_stunden=24, prozess_dokumentiert=True, uebung_datum=None,
       hinweis="Frühwarnung binnen 24 Stunden, Meldung binnen 72 Stunden über die einheitliche Meldeplattform.")
    af("Meldeprozess für aktiv ausgenutzte Schwachstellen (24-h-Frühwarnung, 72-h-Meldung) beschrieben",
       "Images risk-platform/* (PSIRT-Prozess)", IMAGES, "hoch", "nachgewiesen", "Prozessbeschreibung PSIRT (Freigabe)",
       "Security Engineering", seit="2026-09-02", zuletzt="2026-09-02")
    af("Automatisierter Meldekanal zur einheitlichen Meldeplattform aus der CI-Pipeline getestet",
       "CI-Pipeline (.github/workflows/ci.yml) → ENISA-Meldeplattform", IMAGES, "hoch", "in_umsetzung",
       "geplant: Testmeldung mit Protokoll", "Security Engineering", rest=4, begonnen="2026-09-21")
    pk("R09-P2", "Grundlegende Anforderungen und Schwachstellenbehandlung (Anhang I)", "2027-12-11")
    af("Maschinenlesbare SBOM (CycloneDX) je Image in der CI-Pipeline",
       "backend/Dockerfile, frontend/Dockerfile, deploy/db/Dockerfile", IMAGES, "hoch", "offen",
       "geplant: SBOM-Artefakte der Pipeline", "Security Engineering", rest=6, kpi=["S01", "S02"])
    af("CVE-Gate: Auslieferung blockiert bei kritischen Schwachstellen", "CI-Pipeline (Images risk-platform/*)", IMAGES,
       "hoch", "offen", "geplant: Pipeline-Lauf mit Gate", "Security Engineering", rest=5, kpi=["S01"])
    af("Automatisierte Abhängigkeits-Updates für Maven, npm und Basis-Images",
       "backend/pom.xml, frontend/package.json, Dockerfiles", IMAGES, "mittel", "offen",
       "geplant: Update-Bot mit Merge-Statistik", "Leitung Entwicklung", rest=3, kpi=["S02"])
    af("Koordinierte Offenlegung: Richtlinie und security.txt am Gateway", "frontend (/.well-known/security.txt)",
       ["frontend"], "mittel", "offen", "geplant: Smoke-Test", "Security Engineering", rest=1)
    af("Sichere Standardkonfiguration: keine Passwort-Vorgaben in ausgelieferten Compose-Dateien",
       "docker-compose.yml (local-demo-…)", paar(P), "hoch", "in_umsetzung", "geplant: Secret-Scan ohne Befund",
       "Security Engineering", rest=1, kpi=["S04"], begonnen="2026-10-05")

    # ================================================================== Quadrant 3: data, AI & financial reporting
    rw(nr=10, id="dsgvo-bdsg", name="Datenschutz-Grundverordnung und BDSG (§ 31 Scoring)", kurzname="DSGVO & BDSG",
       quadrant="daten_ki", betroffenheit="direkt", produkte=P, container_gruppen=["monolith", "product", "database", "monitoring"],
       hosting_scope="alle",
       quelle_titel="§ 31 BDSG – Schutz des Wirtschaftsverkehrs bei Scoring und Bonitätsauskünften",
       quelle_url="https://www.gesetze-im-internet.de/bdsg_2018/__31.html",
       stand_quelle="DSGVO anwendbar seit 25.05.2018 · Verhältnis von § 31 BDSG zu Art. 22 DSGVO nach EuGH C-634/21 offen",
       begruendung="Bonitätsdaten, Zahlungserfahrungen und Gesellschafterstrukturen betreffen bei Einzelunternehmen, "
                   "Personengesellschaften und Bürgen natürliche Personen. Datenminimierung, Trennung je "
                   "Produktdatenbank, erklärte Score-Faktoren, Löschung und der 72-Stunden-Meldeweg sind in den "
                   "Containern belegt.",
       naechster_schritt="Nachweise jährlich erneuern; die Neuregelung des Scorings (§ 31 BDSG / Art. 22 DSGVO) "
                         "beobachten.",
       verantwortliche_rolle="Datenschutzbeauftragte", tech_radar_nr=[19])
    pk("R10-P1", "Grundsätze, Betroffenenrechte, Sicherheit und Meldung (Art. 5, 17, 22, 32, 33 DSGVO)", "2018-05-25",
       meldepflicht=True, meldefrist_stunden=72, prozess_dokumentiert=True, uebung_datum=_d("2026-04-22"),
       hinweis="Meldung einer Datenschutzverletzung binnen 72 Stunden an die Aufsichtsbehörde.")
    af("Datenminimierung: nur synthetische Unternehmensdaten in den Startbeständen", "10 × db-<produkt> (Startbestand V3)",
       db(P), "mittel", "nachgewiesen", "Code-Review der Startbestände", "Datenschutzbeauftragte")
    af("Trennung je Produkt: eigene Datenbank, kein Datenbankzugriff von Monolith, Gateway und KI-Auditor",
       "db-<produkt> im Paar-Netz; backend, frontend und ki-auditor ohne db-Netz (ADR-0006)", ["backend", "ki-auditor", *db(P)], "hoch", "nachgewiesen",
       "pytest test_monolith_and_gateway_have_no_database_access", "Plattform-Architektur", live="service_isolation")
    af("Transparenz beim Scoring: Score-Faktoren je Entscheidung ausgewiesen (§ 31 BDSG, Art. 22 DSGVO)",
       "trade-credit (/evaluate), credit-underwriting (/underwrite), default-scoring (/predict)",
       ["trade-credit", "credit-underwriting", "default-scoring"], "hoch", "nachgewiesen", "MockMvc ApiIntegrationTest",
       "Datenschutzbeauftragte")
    af("Löschung je Produktdatenbank auf Anforderung (Art. 17)", "Volumes db-<produkt>-data (Rücksetzen je Produkt)",
       db(P), "mittel", "nachgewiesen", "Löschtest (Protokoll)", "Leitung Betrieb (SRE)")
    af("Sicherheit der Verarbeitung: TLS der Cloud-Paare, isolierte Paar-Netze der On-Prem-Paare (Art. 32)",
       "10 × Paar-Netz db-<produkt>", paar(P), "hoch", "nachgewiesen", "Risikoanalyse, Service-Info",
       "Datenschutzbeauftragte", live="cloud_db_tls")
    af("Meldung von Datenschutzverletzungen binnen 72 Stunden mit Protokollen der betroffenen Container (Art. 33)",
       "x-logging, Tabelle activity je Produkt", ["backend", *paar(P)], "mittel", "nachgewiesen",
       "Meldeübung vom 22.04.2026", "Datenschutzbeauftragte", seit="2025-04-24", zuletzt="2026-04-22")

    ai_p = ["trade-credit", "loan-origination", "credit-underwriting", "statement-analytics", "default-scoring"]
    rw(nr=11, id="eu-ai-act", name="KI-Verordnung (EU AI Act)", kurzname="EU AI Act", quadrant="daten_ki",
       betroffenheit="produktfunktion", produkte=ai_p, container_gruppen=["product", "database", "monitoring"], hosting_scope="alle", annahme=True,
       annahme_hinweis="Bonitätsbewertung natürlicher Personen ist Hochrisiko-KI (Anhang III Nr. 5 b); im B2B-Geschäft "
                       "betrifft das Einzelunternehmer. Der Digital-Omnibus (VO (EU) 2026/1744) hat die Pflichten für "
                       "Anhang-III-Systeme auf 02.12.2027 verschoben. Annahme: Art. 9–15 gelten für Default Risk AI als Leitplanke.",
       quelle_titel="Verordnung (EU) 2024/1689 (KI-Verordnung)", quelle_url="https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
       stand_quelle="geändert durch VO (EU) 2026/1744 (Digital-Omnibus) · Anhang III ab 02.12.2027",
       begruendung="Default Risk AI erstellt Ausfallprognosen mit erklärten Merkmalsbeiträgen; die Prüfschwelle von 20 % sichert "
                   "menschliche Aufsicht. Für die Hochrisiko-Leitplanken fehlen eine unveränderbare Protokollierung in "
                   "db-default-scoring, Drift-Überwachung und eine Bias-Prüfung. Die Limitprüfungen der Core-Produkte sind "
                   "regelbasiert und kein KI-System.",
       naechster_schritt="Unveränderbare Protokollierung der Prognosen (Art. 12) gemeinsam mit GoBD umsetzen; Drift- "
                         "und Bias-Prüfung in die MLOps-Pipeline aufnehmen.",
       verantwortliche_rolle="Product Owner KI (Default Risk AI)", tech_radar_nr=[19, 20, 27])
    pk("R11-P1", "KI-Kompetenz und verbotene Praktiken (Art. 4, 5)", "2025-02-02")
    af("KI-Kompetenz des Produkt- und Betriebsteams (Art. 4)", "Organisation (Schulungsnachweise)", [], "niedrig",
       "nicht_anwendbar", "–", "Product Owner KI (Default Risk AI)",
       grund="Organisatorische Schulungspflicht außerhalb der Systemgrenze; im Personalbereich nachgewiesen und hier "
             "nicht bewertet.")
    af("Keine verbotenen Praktiken und Telemetrie-Airlock ohne personenbezogene Daten (Art. 5, Art. 50)",
       "default-scoring (Merkmale: Zahlungsverzug, Stornos), ki-auditor (nur technische Metadaten)", ["default-scoring", "ki-auditor"], "mittel", "nachgewiesen",
       "Merkmalsprüfung des Modellsteckbriefs & Airlock-Schema", "Product Owner KI (Default Risk AI)")
    af("Limitprüfungen der Core-Produkte als regelbasiert eingestuft – kein KI-System",
       "trade-credit, loan-origination, credit-underwriting (Regeln ohne Lernverfahren)",
       ["trade-credit", "loan-origination", "credit-underwriting"], "niedrig", "nachgewiesen",
       "Einstufungsvermerk (Code-Review)", "Product Owner KI (Default Risk AI)")
    pk("R11-P2", "Leitplanken nach Art. 9–15 für Prognosen über Einzelunternehmer (Anhang III Nr. 5 b)", "2027-12-02")
    af("Erklärbarkeit: Log-Odds-Beitrag je Merkmal bei jeder Prognose (Art. 13)",
       "default-scoring (/api/default-scoring/predict: contributions)", ["default-scoring"], "hoch", "nachgewiesen", "JUnit DefaultScoringServiceTest",
       "Product Owner KI (Default Risk AI)")
    af("Menschliche Aufsicht: manuelle Prüfung ab 20 % Ausfallwahrscheinlichkeit (Art. 14)",
       "default-scoring (humanReview, REVIEW_THRESHOLD 0,20)", ["default-scoring"], "hoch", "nachgewiesen", "JUnit DefaultScoringServiceTest",
       "Product Owner KI (Default Risk AI)")
    af("Unveränderbare Protokollierung jeder Prognose in db-default-scoring (Art. 12)",
       "db-default-scoring (Tabelle activity; Änderungsschutz fehlt)", paar(["default-scoring"]), "hoch", "in_umsetzung",
       "geplant: Testcontainers-Test (Trigger)", "Product Owner KI (Default Risk AI)", rest=5, begonnen="2026-09-14")
    af("Drift-Überwachung von Eingangsdaten und Prognosegüte (Art. 15)", "db-default-scoring (Wochenhistorie), default-scoring",
       paar(["default-scoring"]), "mittel", "offen", "geplant: Drift-Bericht", "Product Owner KI (Default Risk AI)", rest=6)
    af("Bias-Prüfung: Fehlerraten je Branche und Größenklasse (Art. 10)", "default-scoring (Validierungsdatensatz), db-default-scoring",
       paar(["default-scoring"]), "mittel", "offen", "geplant: Validierungsbericht", "Product Owner KI (Default Risk AI)", rest=5)
    af("Robustheit: Eingabevalidierung gegen unplausible Werte (Art. 15)", "default-scoring (/api/default-scoring/predict: HTTP 400)",
       ["default-scoring"], "mittel", "nachgewiesen", "MockMvc ApiIntegrationTest", "Product Owner KI (Default Risk AI)")
    af("Bilanzextraktion nur mit menschlicher Bestätigung (geplante LLM-Erweiterung)", "statement-analytics (PDF-/OCR-Import)",
       ["statement-analytics"], "mittel", "offen", "geplant: Abnahmetest", "Product Owner SaaS", rest=2)

    rw(nr=12, id="eu-data-act", name="EU-Datenverordnung (Data Act)", kurzname="EU Data Act", quadrant="daten_ki",
       betroffenheit="direkt", produkte=CLOUD, container_gruppen=pd, hosting_scope="cloud-hosting",
       quelle_titel="Verordnung (EU) 2023/2854 (Data Act)", quelle_url="https://eur-lex.europa.eu/eli/reg/2023/2854/oj",
       stand_quelle="anwendbar seit 12.09.2025 · Wechselentgelte entfallen ab 12.01.2027 (Art. 29)",
       begruendung="Die fünf Cloud-Hosting-Paare sind Datenverarbeitungsdienste. Offene JSON-Schnittstellen und "
                   "dokumentierte Schemata erfüllen den Wechselrahmen; ab 12.01.2027 müssen Wechselentgelte entfallen "
                   "und ein vollständiger Datenexport je Produktdatenbank automatisiert möglich sein – der Puffer reicht "
                   "dafür nicht.",
       naechster_schritt="Self-Service-Export je Cloud-Datenbank fertigstellen und mit einem Importtest (Testcontainers) "
                         "nachweisen; Kapazität vor dem 12.01.2027 erhöhen.",
       verantwortliche_rolle="Product Owner SaaS")
    pk("R12-P1", "Wechsel von Datenverarbeitungsdiensten: Schnittstellen und Portabilität (Kap. VI)", "2025-09-12")
    af("Offene JSON-REST-Schnittstellen für alle Fachobjekte", "credit-underwriting, statement-analytics, partner-compliance, default-scoring, syndicate-desk (/api/<produkt>/…)",
       CLOUD, "hoch", "nachgewiesen", "MockMvc ApiIntegrationTest", "Product Owner SaaS")
    af("Datenbankschemata als Exportbeschreibung dokumentiert (Flyway-Migrationen)", "db-<produkt> (db/migration, V2)",
       db(CLOUD), "mittel", "nachgewiesen", "Code-Review Flyway V2", "Plattform-Architektur")
    af("Export auf Anforderung je Kunde (pg_dump im Paar-Netz)", "db-credit-underwriting … db-syndicate-desk", paar(CLOUD), "mittel",
       "nachgewiesen", "Exporttest (Protokoll)", "Leitung Betrieb (SRE)")
    pk("R12-P2", "Wegfall der Wechselentgelte und vollständiger Datenexport (Art. 29)", "2027-01-12")
    af("Automatisierter Komplett-Datenexport je Produktdatenbank (Self-Service, maschinenlesbar)",
       "db-credit-underwriting, db-statement-analytics, db-partner-compliance, db-default-scoring, db-syndicate-desk", paar(CLOUD), "hoch", "in_umsetzung",
       "geplant: Exporttest je Produkt", "Product Owner SaaS", rest=9, begonnen="2026-09-07")
    af("Export einschließlich Metadaten und Verlauf (Tabelle activity)", "db-<produkt> (activity, simulation_state)",
       db(CLOUD), "mittel", "offen", "geplant: Exporttest", "Product Owner SaaS", rest=4)
    af("Preismodell ohne Wechselentgelte, Kostenaufstellung im Export", "credit-underwriting … syndicate-desk (Export-Endpunkt)", CLOUD,
       "niedrig", "offen", "geplant: Vertragsmuster + Endpunkt", "Product Owner SaaS", rest=2)
    af("Importtest des Exports in eine leere PostgreSQL-17-Instanz", "Testcontainers (PostgreSQL 17)", db(CLOUD),
       "mittel", "nachgewiesen", "Testcontainers-Importtest", "Plattform-Architektur", seit="2025-10-02",
       zuletzt="2025-10-02")

    hgb_p = ["trade-credit", "pos-credit", "loan-origination", "surety-bonds", "statement-analytics"]
    rw(nr=13, id="hgb-ifrs-gobd", name="HGB, IFRS und GoBD", kurzname="HGB/IFRS & GoBD", quadrant="daten_ki",
       betroffenheit="produktfunktion", produkte=hgb_p, container_gruppen=["monolith", "product", "database"],
       hosting_scope="alle", nachweis_gueltigkeit_monate=24,
       quelle_titel="BMF-Schreiben: GoBD, 2. Änderung vom 14.07.2025",
       quelle_url="https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Weitere_Steuerthemen/Abgabenordnung/2025-07-14-GoBD-2-aenderung.html",
       stand_quelle="GoBD vom 28.11.2019 i. d. F. vom 14.07.2025 · IFRS 18 für Geschäftsjahre ab 01.01.2027",
       begruendung="Statement Analytics analysiert Jahresabschlüsse nach HGB und IFRS; die Core-Produkte protokollieren Limit-, "
                   "Kredit- und Bürgschaftsentscheidungen. Nachvollziehbarkeit und Zeitstempel sind belegt; "
                   "Unveränderbarkeit (Append-only) und IFRS 18 fehlen noch. Nachweise gelten 24 Monate "
                   "(Verfahrensdokumentation).",
       naechster_schritt="Append-only-Trigger je Produktdatenbank (Flyway V4) einführen und das IFRS-18-Schema in der "
                         "Bilanzanalyse ergänzen.",
       verantwortliche_rolle="Fachexperten Rechnungslegung")
    pk("R13-P1", "HGB-Kennzahlen und GoBD-Grundprotokollierung", "2025-07-14")
    af("Bilanzkennzahlen nach HGB-Gliederung (§§ 266, 275 HGB)", "statement-analytics (/api/statement-analytics/analyze)", ["statement-analytics"], "hoch",
       "nachgewiesen", "JUnit StatementAnalyticsServiceTest", "Fachexperten Rechnungslegung")
    af("Nachvollziehbarkeit: jede Entscheidung und jeder Simulationsschritt mit Zeitstempel",
       "db-statement-analytics, db-trade-credit, db-pos-credit, db-loan-origination, db-surety-bonds (activity)",
       paar(hgb_p), "hoch", "nachgewiesen", "Testcontainers ProductDatabasesTest", "Plattform-Architektur")
    af("Verfahrensdokumentation der Datenflüsse je Produkt (GoBD Rz. 151 ff.)", "network.json, ADR-0006", db(hgb_p),
       "mittel", "nachgewiesen", "Verfahrensdokumentation (Freigabe)", "Fachexperten Rechnungslegung")
    af("Zeitgerechte Erfassung: die Simulation schreibt Geschäftsvorfälle fortlaufend alle 10 s",
       "Produkt-Container (Simulation)", hgb_p, "niedrig", "nachgewiesen", "JUnit *SimulationTest",
       "Leitung Entwicklung")
    pk("R13-P2", "IFRS 18 und unveränderbare Journale", "2027-12-31",
       hinweis="Erster Abschluss nach IFRS 18 zum 31.12.2027 (Geschäftsjahr ab 01.01.2027).")
    af("Append-only-Trigger: Änderungs- und Löschschutz für Entscheidungsjournale (GoBD Rz. 58 ff.)",
       "db-statement-analytics, db-trade-credit … db-surety-bonds (Trigger, Flyway V4)", paar(hgb_p), "hoch", "offen", "geplant: Testcontainers-Test",
       "Plattform-Architektur", rest=8)
    af("IFRS-18-Gliederung (betriebliche, Investitions-, Finanzierungskategorie) in der Bilanzanalyse",
       "statement-analytics (/api/statement-analytics/analyze)", ["statement-analytics"], "mittel", "offen", "geplant: JUnit StatementAnalyticsServiceTest",
       "Fachexperten Rechnungslegung", rest=6)
    af("Rückfallbetrieb: Monolith protokolliert Entscheidungen nur im Speicher – Ablösung durch Produkt-Container",
       "backend (InMemory-Store)", ["backend"], "mittel", "in_umsetzung", "geplant: Strangler-Abschluss (Roadmap)",
       "Plattform-Architektur", rest=4, begonnen="2026-05-18")

    # ================================================================== Quadrant 4: RegTech, product & supply chain obligations
    gwg_p = ["loan-origination", "credit-underwriting", "partner-compliance"]
    rw(nr=14, id="gwg-amlr", name="Geldwäschegesetz und EU-Geldwäscheverordnung (AMLR)", kurzname="GwG & AMLR",
       quadrant="regtech", betroffenheit="produktfunktion", produkte=gwg_p, container_gruppen=pd, hosting_scope="alle",
       quelle_titel="Verordnung (EU) 2024/1624 (AMLR)", quelle_url="https://eur-lex.europa.eu/eli/reg/2024/1624/oj",
       stand_quelle="GwG seit 26.06.2017 · AMLR anwendbar ab 10.07.2027",
       begruendung="Partner Screening automatisiert Identifizierung, Listenprüfung und laufendes Monitoring von Geschäftspartnern; "
                   "die GwG-Pflichten sind belegt. Die AMLR verlangt ab 10.07.2027 die Ermittlung wirtschaftlich "
                   "Berechtigter über mehrere Beteiligungsebenen und ein transaktionsbezogenes Monitoring.",
       naechster_schritt="UBO-Ermittlung über Beteiligungsketten in Partner Screening fertigstellen; Szenarioregeln für das "
                         "Transaktions-Monitoring mit den Kunden abstimmen.",
       verantwortliche_rolle="Product Owner RegTech")
    pk("R14-P1", "GwG: Sorgfaltspflichten, wirtschaftlich Berechtigte und Monitoring", "2017-06-26")
    af("Listenprüfung bei Partneranlage (KYC)", "partner-compliance (/api/partner-compliance/screen)", ["partner-compliance"], "hoch", "nachgewiesen",
       "JUnit PartnerComplianceServiceTest", "Product Owner RegTech")
    af("Laufendes Monitoring der Geschäftspartner mit Fallstatus", "partner-compliance (/api/partner-compliance/monitoring: openCases)",
       paar(["partner-compliance"]), "hoch", "nachgewiesen", "MockMvc ApiIntegrationTest", "Product Owner RegTech")
    af("Risikoklassen je Partner", "partner-compliance (/api/partner-compliance/monitoring), db-partner-compliance", paar(["partner-compliance"]), "mittel", "nachgewiesen",
       "JUnit PartnerComplianceServiceTest", "Product Owner RegTech")
    af("Aufbewahrung der Prüfergebnisse (§ 8 GwG)", "db-partner-compliance (Tabelle screenings)", paar(["partner-compliance"]), "mittel",
       "nachgewiesen", "Testcontainers ProductDatabasesTest", "Plattform-Architektur")
    af("KYC-Ergebnis als Voraussetzung der Kreditentscheidung", "loan-origination (/decide), credit-underwriting (/underwrite)",
       ["loan-origination", "credit-underwriting"], "mittel", "nachgewiesen", "MockMvc ApiIntegrationTest",
       "Product Owner Financial Services")
    pk("R14-P2", "AMLR: erweiterte Sorgfaltspflichten", "2027-07-10")
    af("Wirtschaftlich Berechtigte über mehrere Beteiligungsebenen (Art. 51–52 AMLR)",
       "partner-compliance (UBO-Ermittlung), db-partner-compliance (Beteiligungsgraph)", paar(["partner-compliance"]), "hoch", "in_umsetzung",
       "geplant: JUnit PartnerComplianceServiceTest", "Product Owner RegTech", rest=12, begonnen="2026-07-06")
    af("Transaktionsbezogenes Monitoring mit Szenarioregeln", "partner-compliance, loan-origination",
       ["partner-compliance", "db-partner-compliance", "loan-origination"], "hoch", "offen", "geplant: Szenariotest", "Product Owner RegTech",
       rest=14)
    af("Begründete Trefferentscheidungen mit Prüfprotokoll", "partner-compliance (Fallbearbeitung), db-partner-compliance", paar(["partner-compliance"]),
       "mittel", "umgesetzt_ohne_nachweis", "geplant: Stichprobenprüfung", "Product Owner RegTech", rest=1,
       umgesetzt="2026-08-27")

    sank_p = ["trade-credit", "integration-hub", "partner-compliance"]
    rw(nr=15, id="sanktionslisten", name="Sanktionslisten- und Embargoprüfung (EU, UN, OFAC)", kurzname="Sanktionslisten",
       quadrant="regtech", betroffenheit="produktfunktion", produkte=sank_p, container_gruppen=pd, hosting_scope="alle",
       quelle_titel="Außenwirtschaftsgesetz (AWG) i. V. m. den EU-Sanktionsverordnungen",
       quelle_url="https://www.gesetze-im-internet.de/awg_2013/",
       stand_quelle="AWG vom 06.06.2013 · EU-Finanzsanktionen unmittelbar anwendbar · OFAC vertraglich",
       begruendung="Geschäftspartner werden unscharf gegen Sanktions-, Embargo- und PEP-Listen abgeglichen; Treffer "
                   "werden überwacht und gespeichert, Core Integration Hub prüft Nachrichten vor der Weitergabe und Core Trade Credit "
                   "vor der Limitfreigabe. Alle Anforderungen sind belegt.",
       naechster_schritt="Nachweise jährlich erneuern; Listenstände täglich protokollieren.",
       verantwortliche_rolle="Product Owner RegTech")
    pk("R15-P1", "Laufende Prüfung gegen EU-, UN- und OFAC-Listen", "2013-09-01")
    af("Unscharfer Namensabgleich mit Normalisierung und Prüfschwelle", "partner-compliance (/api/partner-compliance/screen: similarity)", ["partner-compliance"],
       "hoch", "nachgewiesen", "JUnit PartnerComplianceServiceTest", "Product Owner RegTech")
    af("Treffer-Monitoring je Liste (EU, UN, OFAC, PEP)", "partner-compliance (/api/partner-compliance/monitoring: byList)", paar(["partner-compliance"]), "hoch",
       "nachgewiesen", "MockMvc ApiIntegrationTest", "Product Owner RegTech")
    af("Speicherung der Prüfungen mit Listenstand", "db-partner-compliance (Tabelle screenings)", paar(["partner-compliance"]), "mittel",
       "nachgewiesen", "Testcontainers ProductDatabasesTest", "Plattform-Architektur")
    af("Prüfung von Partnernachrichten vor der Weitergabe", "integration-hub (/api/integration-hub/transform)", ["integration-hub"], "mittel",
       "nachgewiesen", "JUnit IntegrationHubServiceTest", "Product Owner RegTech")
    af("Listenprüfung vor der Limitfreigabe", "trade-credit (/api/trade-credit/evaluate)",
       ["trade-credit"], "mittel", "nachgewiesen", "JUnit TradeCreditServiceTest", "Product Owner RegTech")

    lksg_p = ["trade-credit", "pos-credit", "partner-compliance"]
    rw(nr=16, id="lksg-csddd", name="Lieferkettensorgfaltspflichtengesetz und CSDDD", kurzname="LkSG & CSDDD",
       quadrant="regtech", betroffenheit="produktfunktion", produkte=lksg_p, container_gruppen=pd, hosting_scope="alle",
       annahme=True,
       annahme_hinweis="Die Abschaffung der LkSG-Berichtspflicht ist im Gesetzgebungsverfahren; die CSDDD gilt nach "
                       "Omnibus I (RL (EU) 2026/470) ab 26.07.2029 nur noch für sehr große Unternehmen. Annahme: "
                       "Kunden geben Sorgfaltspflichten an Partner Screening weiter.",
       quelle_titel="Lieferkettensorgfaltspflichtengesetz (LkSG)", quelle_url="https://www.gesetze-im-internet.de/lksg/",
       stand_quelle="LkSG seit 01.01.2023 · CSDDD (RL (EU) 2024/1760) nach RL (EU) 2026/470 ab 26.07.2029",
       begruendung="Partner Screening liefert Risikoanalyse und Risikoklassen für die Lieferketten der Kunden; Core Trade Credit "
                   "und Core POS Credit zeigen Branchen- und Länderrisiken im Limitprozess. Für die CSDDD fehlen "
                   "Daten zu mittelbaren Zulieferern und Klimarisiken.",
       naechster_schritt="Partnermodell in db-partner-compliance um mittelbare Zulieferer erweitern, sobald der Anwendungsbereich der "
                         "Kunden geklärt ist.",
       verantwortliche_rolle="Product Owner RegTech")
    pk("R16-P1", "LkSG: Risikoanalyse, Prävention und Dokumentation", "2023-01-01")
    af("Risikoklassen je Geschäftspartner (Risikoanalyse, § 5 LkSG)", "partner-compliance (/api/partner-compliance/monitoring: lksg)", paar(["partner-compliance"]),
       "hoch", "nachgewiesen", "JUnit PartnerComplianceServiceTest", "Product Owner RegTech")
    af("Dokumentation der Prüfungen über sieben Jahre (§ 10 LkSG)", "db-partner-compliance", paar(["partner-compliance"]), "mittel", "nachgewiesen",
       "Testcontainers ProductDatabasesTest", "Plattform-Architektur")
    af("Branchen- und Länderrisiko im Limitprozess", "trade-credit (/api/trade-credit/portfolio)",
       ["trade-credit"], "niedrig", "nachgewiesen", "JUnit TradeCreditServiceTest", "Product Owner RegTech")
    af("Herkunfts- und Branchenrisiko je Baustelle und Lieferant", "pos-credit (/api/pos-credit/sites)",
       ["pos-credit"], "niedrig", "nachgewiesen", "JUnit PosCreditServiceTest", "Product Owner RegTech")
    pk("R16-P2", "CSDDD: Sorgfaltspflichten in der Aktivitätskette", "2029-07-26")
    af("Mittelbare Zulieferer (Tier-N) im Partnermodell", "db-partner-compliance (Schema-Erweiterung), partner-compliance", paar(["partner-compliance"]), "mittel",
       "offen", "geplant: Testcontainers-Test", "Product Owner RegTech", rest=10)
    af("Klima- und Umweltrisikofelder je Partner", "partner-compliance, db-partner-compliance", paar(["partner-compliance"]), "mittel", "offen",
       "geplant: JUnit PartnerComplianceServiceTest", "Product Owner RegTech", rest=6)

    rw(nr=17, id="eidas", name="eIDAS-Verordnung und EUDI-Wallet (eIDAS 2.0)", kurzname="eIDAS 2.0", quadrant="regtech",
       betroffenheit="produktfunktion", produkte=["surety-bonds"], container_gruppen=pd, hosting_scope="alle",
       annahme=True, nachweis_gueltigkeit_monate=24,
       annahme_hinweis="Die Akzeptanzpflicht für vertrauende Parteien (Art. 5f) gilt 36 Monate nach den "
                       "Durchführungsrechtsakten vom 24.12.2024 – berechnet: 24.12.2027. Sie betrifft Dienste mit starker "
                       "Nutzerauthentifizierung (Annahme: Kundenportal von Core Surety Bonds).",
       quelle_titel="Verordnung (EU) 2024/1183 (eIDAS 2.0)", quelle_url="https://eur-lex.europa.eu/eli/reg/2024/1183/oj",
       stand_quelle="eIDAS seit 01.07.2016 · EUDI-Wallet-Akzeptanz ab 24.12.2027 (berechnet)",
       begruendung="Core Surety Bonds stellt Bürgschaftsurkunden digital aus. Integritätsschutz und Ausstellungsprotokoll sind "
                   "belegt; für eIDAS 2.0 fehlen die Anmeldung über die EUDI-Wallet und ein qualifiziertes "
                   "elektronisches Siegel. Nachweise gelten 24 Monate (Konformitätsbewertung nach Art. 20).",
       naechster_schritt="Wallet-Anmeldung (OpenID4VP) im Portal von Core Surety Bonds prototypisch umsetzen; "
                         "Vertrauensdiensteanbieter für das qualifizierte Siegel auswählen.",
       verantwortliche_rolle="Product Owner Surety")
    pk("R17-P1", "Elektronische Urkunden mit Integritätsschutz", "2016-07-01")
    af("Digitale Bürgschaftsurkunde mit Integritätsschutz", "surety-bonds (/api/surety-bonds/issue: document)",
       ["surety-bonds"], "hoch", "nachgewiesen", "JUnit SuretyBondsServiceTest", "Product Owner Surety")
    af("Urkunden und Ausstellungsprotokoll in der Produktdatenbank", "db-surety-bonds (Tabelle activity)",
       paar(["surety-bonds"]), "mittel", "nachgewiesen", "Testcontainers ProductDatabasesTest", "Plattform-Architektur")
    pk("R17-P2", "Akzeptanz der EUDI-Wallet (Art. 5f) und qualifiziertes Siegel", "2027-12-24")
    af("Anmeldung von Avalkunden über die EUDI-Wallet (OpenID4VP)", "surety-bonds (/apps/surety-bonds/)", ["surety-bonds"],
       "hoch", "offen", "geplant: Abnahmetest mit Test-Wallet", "Product Owner Surety", rest=12)
    af("Qualifiziertes elektronisches Siegel über einen Vertrauensdiensteanbieter", "surety-bonds (/api/surety-bonds/issue)",
       ["surety-bonds"], "mittel", "offen", "geplant: Siegelprüfung", "Product Owner Surety", rest=5)
    af("Registrierung als vertrauende Partei im nationalen Register", "Organisation (Register)", [], "niedrig",
       "nicht_anwendbar", "–", "Product Owner Surety",
       grund="Organisatorische Registrierung außerhalb der Systemgrenze; Voraussetzung für die Wallet-Anmeldung.")

    bfsg_p = ["credit-underwriting", "statement-analytics", "partner-compliance"]
    rw(nr=18, id="bfsg", name="Barrierefreiheitsstärkungsgesetz (BFSG)", kurzname="BFSG", quadrant="regtech",
       betroffenheit="produktfunktion", produkte=bfsg_p, container_gruppen=["gateway", "product"], hosting_scope="alle",
       annahme=True, beobachten=True,
       annahme_hinweis="Das BFSG gilt seit 28.06.2025 für Produkte und Dienstleistungen für Verbraucher. Ob "
                       "Kundenportale, die auch Einzelunternehmer nutzen, darunter fallen, ist zu klären.",
       quelle_titel="Barrierefreiheitsstärkungsgesetz (BFSG)", quelle_url="https://www.gesetze-im-internet.de/bfsg/",
       stand_quelle="anwendbar seit 28.06.2025 (Verbraucherprodukte und -dienstleistungen)",
       begruendung="Die Plattform richtet sich an Unternehmen; das BFSG ist daher voraussichtlich nicht anwendbar. Das "
                   "Dashboard ist bereits weitgehend barrierearm (semantisches HTML, ARIA, Tastaturbedienung, Daten als "
                   "Tabelle); für die Produkt-Apps fehlt eine Prüfung.",
       naechster_schritt="Anwendbarkeit mit der Rechtsabteilung klären; Produkt-Apps gegen EN 301 549 prüfen.",
       verantwortliche_rolle="UX-Verantwortliche", tech_radar_nr=[3])
    pk("R18-P1", "Barrierefreiheitsanforderungen an Oberflächen (BFSGV, EN 301 549)", None)
    af("Semantisches HTML, ARIA-Beschriftungen und Tastaturbedienung im Dashboard", "frontend (React-Oberfläche)",
       ["frontend"], "mittel", "nachgewiesen", "Tastaturtest (Protokoll)", "UX-Verantwortliche")
    af("Jedes Diagramm mit Datentabelle („Daten als Tabelle“)", "frontend (ChartCard)", ["frontend"], "mittel",
       "nachgewiesen", "Code-Review charts.tsx", "UX-Verantwortliche")
    af("Barrierefreiheit der eingebetteten Produkt-Apps", "credit-underwriting, statement-analytics, partner-compliance (/apps/<slug>/)", bfsg_p, "mittel",
       "in_umsetzung", "geplant: Prüfbericht EN 301 549", "UX-Verantwortliche", rest=6, begonnen="2026-08-03")
    af("Erklärung zur Barrierefreiheit je App", "credit-underwriting, statement-analytics, partner-compliance (/apps/<slug>/)", bfsg_p, "niedrig", "offen",
       "geplant: veröffentlichte Erklärung", "UX-Verantwortliche", rest=2)

    rw(nr=19, id="csrd-esrs", name="Nachhaltigkeitsberichterstattung (CSRD, ESRS)", kurzname="CSRD/ESRS",
       quadrant="regtech", betroffenheit="produktfunktion", produkte=["statement-analytics", "partner-compliance"], container_gruppen=pd,
       hosting_scope="alle", annahme=True, beobachten=True,
       annahme_hinweis="Nach „Stop-the-clock“ (RL (EU) 2025/794) und Omnibus I (RL (EU) 2026/470, Umsetzung bis "
                       "19.03.2027) ist der Anwenderkreis stark verkleinert; überarbeitete ESRS stehen aus. Betroffen "
                       "sind nur Datenanforderungen der Kunden.",
       quelle_titel="Richtlinie (EU) 2022/2464 (CSRD)", quelle_url="https://eur-lex.europa.eu/eli/dir/2022/2464/oj",
       stand_quelle="geändert durch RL (EU) 2025/794 und RL (EU) 2026/470",
       begruendung="Berichtspflichtige Kunden fragen ESG-Daten zu Geschäftspartnern und Jahresabschlüssen an. Statement Analytics "
                   "und Partner Screening können solche Felder optional führen; Umfang und Datenpunkte hängen von den "
                   "überarbeiteten ESRS ab.",
       naechster_schritt="Veröffentlichung der überarbeiteten ESRS abwarten; Datenpunkte mit den ESG-Feldern der "
                         "EBA-Leitlinien (Regelwerk 3) abstimmen.",
       verantwortliche_rolle="Product Owner SaaS")
    pk("R19-P1", "ESG-Datenanforderungen der Kunden (ESRS)", None)
    af("Optionale ESG-Kennzahlen im Schema von db-statement-analytics", "db-statement-analytics (Schema), statement-analytics", paar(["statement-analytics"]), "mittel",
       "offen", "geplant: Testcontainers-Test", "Product Owner SaaS", rest=4)
    af("ESG-Daten je Lieferant in db-partner-compliance", "db-partner-compliance (Schema), partner-compliance", paar(["partner-compliance"]), "mittel", "offen",
       "geplant: Testcontainers-Test", "Product Owner RegTech", rest=4)
    af("Export im ESRS-Datenpunktformat", "statement-analytics, partner-compliance (Export-Endpunkt)", ["statement-analytics", "partner-compliance"], "niedrig", "offen",
       "geplant: Exporttest", "Product Owner SaaS", rest=3)

    return rws, pks, afs


#: Audit findings on containers and networks (L07); closed findings show the history
def _feststellungen() -> list[Feststellung]:
    f = Feststellung
    return [
        f("F01", "ISO 27001 – Überwachungsaudit 2025", "iso27001", 6, "Log-Rotation der Container fehlt",
          "alle Container (logging)", tuple(CONTAINER), "leicht", _d("2025-09-10"), _d("2025-12-31"), _d("2025-11-03"),
          "Leitung Betrieb (SRE)", "x-logging mit max-size 10m und max-file 3 für alle Dienste"),
        f("F02", "BSI C5 – Typ-1-Prüfung 2026", "c5_isae", 7, "Produkt-Container verbinden sich als Superuser mit der Datenbank",
          "db-credit-underwriting … db-syndicate-desk (Rolle postgres)", tuple(paar(CLOUD)), "schwer", _d("2026-03-20"), _d("2026-05-31"),
          _d("2026-04-30"), "Plattform-Architektur", "eigene Rolle „app“ mit statement_timeout (deploy/db/init/10-app-role.sh)"),
        f("F03", "BSI C5 – Typ-1-Prüfung 2026", "c5_isae", 7, "grafana: anonymer Lesezugriff ohne Anmeldung",
          "grafana (GF_AUTH_ANONYMOUS_ENABLED=true)", ("grafana",), "leicht", _d("2026-03-20"), _d("2027-05-31"), None,
          "Leitung Betrieb (SRE)", "Anmeldung über das Gateway erzwingen"),
        f("F04", "Kundenaudit MaRisk (Factoring-Kunde)", "kundenaudit_marisk", 2,
          "Entscheidungsprotokoll im Rückfallbetrieb (Monolith) nur im Speicher",
          "backend (InMemory-Store)", ("backend",), "leicht", _d("2026-02-05"), _d("2026-06-30"), _d("2026-05-20"),
          "Product Owner Financial Services", "Produkt-Container mit eigener Datenbank als Regelbetrieb; Rückfall nur kurzzeitig"),
        f("F05", "Kundenaudit DORA (Pilotbank)", "kundenaudit_dora", 1,
          "Keine Notfallübung „Datenbankausfall“ in den letzten zwölf Monaten",
          "db-loan-origination · db-credit-underwriting · db-surety-bonds · db-syndicate-desk",
          tuple(paar(["loan-origination", "credit-underwriting", "surety-bonds", "syndicate-desk"])), "schwer", _d("2026-06-10"),
          _d("2026-12-31"), None, "Leitung Betrieb (SRE)", "Übung je Datenbank mit Wiederanlaufzeit protokollieren"),
        f("F06", "Kundenaudit DORA (Pilotbank)", "kundenaudit_dora", 1,
          "TLPT-Mitwirkung vertraglich zugesagt, aber nicht terminiert", "frontend (/api/*, /apps/*)", ("frontend",),
          "leicht", _d("2026-06-10"), _d("2027-03-31"), None, "Security Engineering", "TLPT-Umfang mit dem Kunden festlegen"),
        f("F07", "ISO 27001 – Überwachungsaudit 2026", "iso27001", 6,
          "db-trade-credit … db-integration-hub: sslmode=disable – unverschlüsselte Datenbankverbindungen",
          "db-trade-credit … db-integration-hub (DB_TLS=off)", tuple(paar(ONPREM)), "leicht", _d("2026-09-15"),
          _d("2027-05-31"), None, "Plattform-Architektur", "DB_TLS=required und sslmode=require für die On-Prem-Paare"),
        f("F08", "ISO 27001 – Überwachungsaudit 2026", "iso27001", 6, "frontend: fehlendes Rate-Limit auf /api/*",
          "frontend (nginx.conf)", ("frontend",), "leicht", _d("2026-09-15"), _d("2027-05-31"), None,
          "Plattform-Architektur", "limit_req je Client für /api/*"),
        f("F09", "ISO 27001 – Überwachungsaudit 2026", "iso27001", 6,
          "Passwort-Vorgaben „local-demo-…“ in docker-compose.yml", "docker-compose.yml (Datenbank-Passwörter)",
          tuple(paar(P)), "leicht", _d("2026-09-15"), _d("2027-05-31"), None, "Security Engineering",
          "Secrets-Store, Compose ohne Vorgabewerte"),
    ]


# ---------------------------------------------------------------------------------------------------- Generator

def _zufallsdatum(rng: random.Random, von: date, bis: date) -> date:
    """Random date in [von, bis]; if the window is empty, the upper bound applies (never later than bis)."""
    if bis <= von:
        return bis
    return von + timedelta(days=rng.randint(0, (bis - von).days))


def generate() -> Daten:
    """Generates the synthetic data set (deterministic, seed 2026): requirements with implementation data and the
    evidence log (initial evidence plus yearly repetitions)."""
    rng = random.Random(SEED)
    rws, pks, afs = _katalog()
    pkd = {p.paket_id: p for p in pks}
    anforderungen: list[Anforderung] = []
    nachweise: list[Nachweis] = []
    log_ab = date(2024, 11, 1)   # older repetitions are irrelevant for the reference date and the history
    for i, a in enumerate(afs, start=1):
        aid = f"A{i:03d}"
        paket = pkd[a["paket_id"]]
        begonnen = _d(a["begonnen"]) if a["begonnen"] else None
        umgesetzt = _d(a["umgesetzt"]) if a["umgesetzt"] else None
        if a["status"] == "nachgewiesen":
            # Evidence never lies after the reference date: zuletzt = latest evidence, seit = initial evidence
            zuletzt = _d(a["zuletzt"]) if a["zuletzt"] else STICHTAG - timedelta(days=rng.randint(21, 300))
            if a["seit"]:
                seit = _d(a["seit"])
            elif paket.gilt_ab and paket.gilt_ab > STICHTAG:          # future package, evidenced early
                seit = _zufallsdatum(rng, date(2025, 12, 1), zuletzt)
            elif paket.gilt_ab and paket.gilt_ab > date(2025, 6, 30):  # young package: evidence around the deadline
                seit = _zufallsdatum(rng, paket.gilt_ab - timedelta(days=90),
                                     min(zuletzt, paket.gilt_ab + timedelta(days=120)))
            else:
                seit = _zufallsdatum(rng, date(2024, 2, 1), zuletzt)
            seit = min(seit, zuletzt)
            daten = [zuletzt]
            d = zuletzt
            while (d - seit).days > 360:
                d = d - timedelta(days=rng.randint(330, 360))
                if d <= seit:
                    break
                daten.append(d)
            if seit not in daten:
                daten.append(seit)
            daten = sorted(x for x in daten if x >= log_ab or x == seit)
            umgesetzt = umgesetzt or seit - timedelta(days=rng.randint(3, 30))
            begonnen = begonnen or umgesetzt - timedelta(days=rng.randint(15, 75))
            for k, dt in enumerate(daten):
                nachweise.append(Nachweis("", aid, dt, "Erstnachweis" if k == 0 else "Wiederholung", a["nachweis_art"],
                                          a["verantwortliche_rolle"]))
        elif a["status"] == "umgesetzt_ohne_nachweis":
            umgesetzt = umgesetzt or STICHTAG - timedelta(days=rng.randint(15, 220))
            begonnen = begonnen or umgesetzt - timedelta(days=rng.randint(10, 60))
        elif a["status"] == "in_umsetzung":
            begonnen = begonnen or STICHTAG - timedelta(days=rng.randint(10, 160))
            umgesetzt = None
        else:   # offen, nicht_anwendbar (open, not applicable)
            begonnen = umgesetzt = None
        anforderungen.append(Anforderung(
            anforderung_id=aid, paket_id=a["paket_id"], regelwerk_nr=a["regelwerk_nr"], titel=a["titel"],
            container_ziel=a["container_ziel"], container=a["container"], kritikalitaet=a["kritikalitaet"],
            status=a["status"], nachweis_art=a["nachweis_art"], restaufwand_pt=a["restaufwand_pt"],
            verantwortliche_rolle=a["verantwortliche_rolle"], kpi_bezug=a["kpi_bezug"], live_check=a["live_check"],
            nicht_anwendbar_grund=a["nicht_anwendbar_grund"], begonnen_am=begonnen, umgesetzt_am=umgesetzt))
    nachweise.sort(key=lambda n: (n.datum, n.anforderung_id))
    nachweise = [Nachweis(f"N{i:04d}", n.anforderung_id, n.datum, n.art, n.nachweisart, n.pruefer_rolle)
                 for i, n in enumerate(nachweise, start=1)]
    return Daten(rws, pks, anforderungen, nachweise, _feststellungen())


# ---------------------------------------------------------------------------------------------------- Assessment logic
# Identical to the Excel formulas (build_compliance_workbook.py); checked in tests/test_compliance.py.

def add_months(d: date, n: int) -> date:
    """Like Excel EDATE: same day n months later, capped at the end of the month."""
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def gueltigkeit_tage(monate: int) -> int:
    """12 months = 365 days; 24 months = 730 days."""
    return round(monate * 365 / 12)


def runden(x: float) -> int:
    """Commercial rounding like Excel ROUND(x; 0) for x ≥ 0."""
    return int(math.floor(x + 0.5))


def ton_quote(v: float | None) -> str:
    """L01, L02, L08: ≥ 95% green · 80-< 95% amber · < 80% red."""
    if v is None:
        return "neutral"
    return "ok" if v >= 0.95 else "warn" if v >= 0.80 else "bad"


def ton_l03(n: int) -> str:
    return "ok" if n == 0 else "bad"


def ton_l04(n: int) -> str:
    return "ok" if n == 0 else "warn" if n <= 3 else "bad"


def ton_l05(tage: int | None) -> str:
    if tage is None:
        return "neutral"
    return "ok" if tage >= 30 else "warn" if tage >= 0 else "bad"


def ton_l07(schwer: int, max_alter_leicht: int) -> str:
    return "bad" if schwer >= 1 else "warn" if max_alter_leicht >= 90 else "ok"


def ton_l09(n: int) -> str:
    return "ok" if n == 10 else "warn" if n >= 8 else "bad"


def roh_status_am(a: Anforderung, proofs: list[date], s: date) -> str:
    """Raw status as recorded on day s (from implementation data and evidence log). On the default reference date and
    after it, this is exactly the recorded status (test); for earlier months it yields the history."""
    if a.status == "nicht_anwendbar":
        return "nicht_anwendbar"
    if a.status == "nachgewiesen" and any(p <= s for p in proofs):
        return "nachgewiesen"
    if a.umgesetzt_am and a.umgesetzt_am <= s:
        return "umgesetzt_ohne_nachweis"
    if a.begonnen_am and a.begonnen_am <= s:
        return "in_umsetzung"
    return "offen"


def effektiv(a: Anforderung, proofs: list[date], gueltig_tage: int, s: date, rekonstruieren: bool = False) -> dict:
    """Effective status on reference date s with evidence expiry: a piece of evidence counts if it lies on or before s and
    is at most gueltig_tage old; otherwise "nachgewiesen" becomes "umgesetzt_ohne_nachweis" (fulfillment 0.5, remaining
    effort ≥ 2 PT).

    On the reference date and in the preview, the recorded raw status counts (like the Excel formulas on the sheet
    Anforderungen); rekonstruieren=True derives it for earlier months from implementation data and evidence log
    (sheet Verlauf)."""
    roh = roh_status_am(a, proofs, s) if rekonstruieren else a.status
    vorher = [p for p in proofs if p <= s]
    n = max(vorher) if vorher else None
    alter = (s - n).days if n else None
    if roh == "nachgewiesen":
        gueltig = n is not None and alter <= gueltig_tage
        status = "nachgewiesen" if gueltig else "umgesetzt_ohne_nachweis"
        abgelaufen = not gueltig
    else:
        status, abgelaufen = roh, False
    if status in ("nachgewiesen", "nicht_anwendbar"):
        rest = 0
    elif abgelaufen:
        rest = max(a.restaufwand_pt, REVERIFIKATION_PT)
    else:
        rest = a.restaufwand_pt
    return {"status": status, "abgelaufen": abgelaufen, "nachweis_datum": n, "nachweis_alter": alter,
            "restaufwand_pt": rest, "anwendbar": status != "nicht_anwendbar",
            "erfuellung": ERFUELLUNG.get(status, 0.0), "gewicht": GEWICHT[a.kritikalitaet]}


def _quote(rows: list[tuple[int, float]]) -> float | None:
    """Weighted fulfillment: Σ(weight × fulfillment) / Σ weight; None without an applicable requirement."""
    den = sum(g for g, _ in rows)
    return sum(g * e for g, e in rows) / den if den else None


def ring_von(rw: Regelwerk, pakete: list[Paket], offen: dict[str, bool], s: date) -> str:
    """Ring on the reference date: decisive is the earliest obligation package still open; if all are evidenced, the
    latest package already in force (otherwise the earliest). beobachten=True or no date → "beobachten"."""
    if rw.beobachten:
        return "beobachten"
    offen_mit_datum = [p.gilt_ab for p in pakete if offen[p.paket_id] and p.gilt_ab]
    if offen_mit_datum:
        ref = min(offen_mit_datum)
    elif any(offen[p.paket_id] for p in pakete):
        return "beobachten"
    else:
        geltend = [p.gilt_ab for p in pakete if p.gilt_ab and p.gilt_ab <= s]
        datiert = [p.gilt_ab for p in pakete if p.gilt_ab]
        ref = max(geltend) if geltend else min(datiert) if datiert else None
    if ref is None:
        return "beobachten"
    tage = (ref - s).days
    return "gilt" if tage <= 0 else "gilt_bald" if tage <= 365 else "spaeter"


def status_von(l01: float | None, l03: int, l04: int, min_puffer: int | None, beobachten: bool,
               schwelle: int = PUFFER_SCHWELLE_TAGE) -> str:
    """Precedence rule: overdue > at risk > fulfilled > on plan."""
    if l03 >= 1:
        return "ueberfaellig"
    if (min_puffer is not None and min_puffer < schwelle) or (l04 >= 1 and (l01 or 0.0) < 0.80):
        return "gefaehrdet"
    if not beobachten and (l01 or 0.0) >= 0.95:
        return "erfuellt"
    return "im_plan"


def auswerten(daten: Daten, s: date, rekonstruieren: bool = False, par: Parameter = STANDARD) -> dict:
    """All views on reference date s: metrics L01-L09, per regulation, package, requirement, product, layer, container,
    quadrant and the matrix regulation × product. rekonstruieren=True for months before the reference date (history)."""
    eff: dict[str, dict] = {}
    for a in daten.anforderungen:
        rw = daten.rw[a.regelwerk_nr]
        e = effektiv(a, daten.proofs.get(a.anforderung_id, []), gueltigkeit_tage(rw.nachweis_gueltigkeit_monate), s,
                     rekonstruieren)
        g = daten.pk[a.paket_id].gilt_ab
        bis = (g - s).days if g else None
        e["l03"] = e["anwendbar"] and g is not None and bis <= 0 and e["status"] != "nachgewiesen"
        e["l04"] = (e["anwendbar"] and g is not None and 0 < bis <= par.fristfenster_tage
                    and e["status"] != "nachgewiesen")
        eff[a.anforderung_id] = e

    anw = [a for a in daten.anforderungen if eff[a.anforderung_id]["anwendbar"]]

    def quote(auswahl) -> float | None:
        return _quote([(eff[a.anforderung_id]["gewicht"], eff[a.anforderung_id]["erfuellung"]) for a in auswahl])

    def nachweisquote(auswahl) -> float:
        nw = sum(1 for a in auswahl if eff[a.anforderung_id]["status"] == "nachgewiesen")
        uo = sum(1 for a in auswahl if eff[a.anforderung_id]["status"] == "umgesetzt_ohne_nachweis")
        return nw / (nw + uo) if nw + uo else 0.0

    def zaehle(auswahl, key) -> int:
        return sum(1 for a in auswahl if eff[a.anforderung_id][key])

    def rest(auswahl) -> int:
        return sum(eff[a.anforderung_id]["restaufwand_pt"] for a in auswahl)

    def offen_n(auswahl) -> int:
        return sum(1 for a in auswahl if eff[a.anforderung_id]["status"] != "nachgewiesen")

    # ---- Obligation packages
    pakete: dict[str, dict] = {}
    for p in daten.pakete:
        ra = [a for a in anw if a.paket_id == p.paket_id]
        offen = any(eff[a.anforderung_id]["status"] != "nachgewiesen" for a in ra)
        r = rest(ra)
        bedarf = runden(r / par.kapazitaet_pt_monat * 30)
        tage = (p.gilt_ab - s).days if p.gilt_ab else None
        puffer = tage - bedarf if (offen and p.gilt_ab) else None
        melde = bool(p.meldepflicht and p.prozess_dokumentiert and p.uebung_datum and p.uebung_datum <= s
                     and (s - p.uebung_datum).days <= 365)
        pakete[p.paket_id] = {
            "offen": offen, "l01": quote(ra), "restaufwand_pt": r, "bedarf_tage": bedarf, "tage_bis_frist": tage,
            "puffer": puffer, "fertig_am": (s + timedelta(days=bedarf)).isoformat() if offen else None,
            "geltend": bool(p.gilt_ab and p.gilt_ab <= s), "meldefaehig": melde,
            "anforderungen": len(ra), "offene": offen_n(ra),
        }

    # ---- Regulations
    regelwerke: dict[str, dict] = {}
    for rw in daten.regelwerke:
        pks = [p for p in daten.pakete if p.regelwerk_nr == rw.nr]
        ra = [a for a in anw if a.regelwerk_nr == rw.nr]
        l01 = quote(ra)
        l03, l04 = zaehle(ra, "l03"), zaehle(ra, "l04")
        puffer = [pakete[p.paket_id]["puffer"] for p in pks if pakete[p.paket_id]["puffer"] is not None]
        min_puffer = min(puffer) if puffer else None
        zukunft = [p for p in pks if pakete[p.paket_id]["offen"] and p.gilt_ab and p.gilt_ab > s]
        naechste = min(zukunft, key=lambda p: p.gilt_ab) if zukunft else None
        regelwerke[str(rw.nr)] = {
            "ring": ring_von(rw, pks, {k: v["offen"] for k, v in pakete.items()}, s),
            "status": status_von(l01, l03, l04, min_puffer, rw.beobachten, par.puffer_schwelle_tage),
            "l01": l01, "l02": nachweisquote(ra), "l03": l03, "l04": l04, "min_puffer": min_puffer,
            "naechste_frist": naechste.gilt_ab.isoformat() if naechste else None,
            "naechste_frist_paket": naechste.paket_id if naechste else None,
            "l05": pakete[naechste.paket_id]["puffer"] if naechste else None,
            "restaufwand_pt": rest(ra), "offene": offen_n(ra), "anforderungen": len(ra),
        }

    # ---- Products, layers, containers, quadrants, matrix
    produkte = {}
    for prod in P:
        ra = [a for a in anw if prod in a.produkte]
        l01, l03 = quote(ra), zaehle(ra, "l03")
        produkte[prod] = {"l01": l01, "l03": l03, "l04": zaehle(ra, "l04"), "konform": bool(l01 is not None and l01 >= 0.95 and l03 == 0),
                          "regelwerke": len({a.regelwerk_nr for a in ra}), "offene": offen_n(ra), "restaufwand_pt": rest(ra),
                          "anforderungen": len(ra)}
    schichten = {}
    for sid in SCHICHT_IDS:
        ra = [a for a in anw if sid in a.schichten]
        schichten[sid] = {"l01": quote(ra), "l03": zaehle(ra, "l03"), "l04": zaehle(ra, "l04"), "offene": offen_n(ra),
                          "restaufwand_pt": rest(ra), "anforderungen": len(ra)}
    container = {}
    for c in CONTAINER:
        ra = [a for a in anw if c in a.container]
        container[c] = {"l01": quote(ra), "l03": zaehle(ra, "l03"), "offene": offen_n(ra), "anforderungen": len(ra),
                        "regelwerke": sorted({a.regelwerk_nr for a in ra})}
    quadranten = {}
    for q in QUADRANTEN:
        ra = [a for a in anw if daten.rw[a.regelwerk_nr].quadrant == q["id"]]
        quadranten[q["id"]] = {"l01": quote(ra), "restaufwand_pt": rest(ra), "offene": offen_n(ra)}
    matrix = {prod: {str(rw.nr): quote([a for a in anw if a.regelwerk_nr == rw.nr and prod in a.produkte])
                     for rw in daten.regelwerke} for prod in P}

    # ---- Audit findings (L07)
    audit = {}
    for f in daten.audit:
        offen = f.festgestellt_am <= s and (f.geschlossen_am is None or f.geschlossen_am > s)
        audit[f.feststellung_id] = {"offen": offen, "alter_tage": (s - f.festgestellt_am).days if offen else None}
    schwer = sum(1 for f in daten.audit if audit[f.feststellung_id]["offen"] and f.schweregrad == "schwer")
    leicht = [audit[f.feststellung_id]["alter_tage"] for f in daten.audit
              if audit[f.feststellung_id]["offen"] and f.schweregrad == "leicht"]
    max_alter_leicht = max(leicht) if leicht else 0

    # ---- Metrics
    l01, l02 = quote(anw), nachweisquote(anw)
    l03, l04 = zaehle(anw, "l03"), zaehle(anw, "l04")
    zukunft = [v["puffer"] for p, v in pakete.items()
               if v["puffer"] is not None and daten.pk[p].gilt_ab and daten.pk[p].gilt_ab > s]
    l05 = min(zukunft) if zukunft else None
    l06 = rest(anw)
    melde = [p for p in daten.pakete if p.meldepflicht]
    l08 = sum(1 for p in melde if pakete[p.paket_id]["meldefaehig"]) / len(melde) if melde else None
    l09 = sum(1 for v in produkte.values() if v["konform"])
    kpis = {
        "L01": {"wert": l01, "soll": 1.0, "einheit": "%", "ton": ton_quote(l01)},
        "L02": {"wert": l02, "soll": 1.0, "einheit": "%", "ton": ton_quote(l02)},
        "L03": {"wert": l03, "soll": 0, "einheit": "Anzahl", "ton": ton_l03(l03)},
        "L04": {"wert": l04, "soll": 0, "einheit": "Anzahl", "ton": ton_l04(l04)},
        "L05": {"wert": l05, "soll": 30, "einheit": "Tage", "ton": ton_l05(l05)},
        "L06": {"wert": l06, "eur": l06 * par.tagessatz_eur, "soll": None, "einheit": "PT", "ton": "info"},
        "L07": {"wert": schwer + len(leicht), "schwer": schwer, "leicht": len(leicht), "max_alter_leicht": max_alter_leicht,
                "soll": 0, "einheit": "Anzahl", "ton": ton_l07(schwer, max_alter_leicht)},
        "L08": {"wert": l08, "soll": 1.0, "einheit": "%", "ton": ton_quote(l08),
                "meldefaehig": sum(1 for p in melde if pakete[p.paket_id]["meldefaehig"]), "pakete": len(melde)},
        "L09": {"wert": l09, "soll": 10, "einheit": "von 10", "ton": ton_l09(l09),
                "ohne_ueberfaellige": sum(1 for v in produkte.values() if v["l03"] == 0)},
    }
    ringe = {r["id"]: sum(1 for v in regelwerke.values() if v["ring"] == r["id"]) for r in RINGE}
    status = {st["id"]: sum(1 for v in regelwerke.values() if v["status"] == st["id"]) for st in STATUS}
    return {
        "stichtag": s.isoformat(), "kpis": kpis, "regelwerke": regelwerke, "pakete": pakete,
        "anforderungen": {k: {"status": v["status"], "abgelaufen": v["abgelaufen"], "l03": v["l03"], "l04": v["l04"],
                              "restaufwand_pt": v["restaufwand_pt"],
                              "nachweis_datum": v["nachweis_datum"].isoformat() if v["nachweis_datum"] else None,
                              "nachweis_alter": v["nachweis_alter"]} for k, v in eff.items()},
        "produkte": produkte, "schichten": schichten, "container": container, "quadranten": quadranten,
        "matrix": matrix, "audit": audit, "ringe": ringe, "status": status,
    }


def verlauf_monate(s: date = STICHTAG) -> list[date]:
    """12 monthly states up to and including the reference date (like Excel: EDATE(Stichtag; -11) ... Stichtag)."""
    return [add_months(s, k - (VERLAUF_MONATE - 1)) for k in range(VERLAUF_MONATE)]


def verlauf(daten: Daten, s: date = STICHTAG, par: Parameter = STANDARD) -> dict:
    """L01-L04 per month and the target path for L01: every package rises linearly from its state in the first month to
    100% at its deadline; packages already in force should be fulfilled from the start, packages without a deadline
    follow the actual values."""
    monate = verlauf_monate(s)
    staende = [auswerten(daten, m, rekonstruieren=True, par=par) for m in monate]
    t0 = monate[0]
    gew = {}
    for p in daten.pakete:
        gew[p.paket_id] = sum(GEWICHT[a.kritikalitaet] for a in daten.anforderungen
                              if a.paket_id == p.paket_id and a.status != "nicht_anwendbar")
    total = sum(gew.values())
    soll = []
    for m, st in zip(monate, staende):
        summe = 0.0
        for p in daten.pakete:
            e0 = staende[0]["pakete"][p.paket_id]["l01"] or 0.0
            if p.gilt_ab is None:
                sp = st["pakete"][p.paket_id]["l01"] or 0.0
            elif p.gilt_ab <= t0:
                sp = 1.0
            else:
                sp = e0 + (1 - e0) * min(1.0, (m - t0).days / (p.gilt_ab - t0).days)
            summe += gew[p.paket_id] * sp
        soll.append(summe / total)
    return {
        "monate": [m.isoformat() for m in monate],
        "l01": [st["kpis"]["L01"]["wert"] for st in staende],
        "l02": [st["kpis"]["L02"]["wert"] for st in staende],
        "l03": [st["kpis"]["L03"]["wert"] for st in staende],
        "l04": [st["kpis"]["L04"]["wert"] for st in staende],
        "soll_l01": soll,
    }
