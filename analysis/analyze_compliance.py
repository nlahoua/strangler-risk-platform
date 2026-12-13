"""
Evaluates the regulatory workbook and writes the results for the "Legals" area as JSON:

    python analysis/analyze_compliance.py

Reads only the inputs of the workbook docs/compliance/Regulatorik_Tracking.xlsx (regulations, obligation packages,
requirements, evidence, audit findings and the parameters on the sheet Kennzahlen) and applies the same logic as the
Excel formulas (compliance_model.auswerten). Result: reference-date scenarios "ist", "+6m" and "+12m" (preview
without further measures) plus the 12-month history with the target path.

Output: analysis/output/compliance_results.json and frontend/public/data/compliance.json (dashboard, container
"frontend"). The standalone product apps must not contain this file (check-app-isolation.mjs).
"""
from __future__ import annotations

import json
import sys
import warnings
from datetime import date, datetime
from pathlib import Path

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parent))
import compliance_model as cm  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
XLSX = ROOT / "docs" / "compliance" / "Regulatorik_Tracking.xlsx"
OUT = ROOT / "analysis" / "output" / "compliance_results.json"
WEB_OUT = ROOT / "frontend" / "public" / "data" / "compliance.json"


# ---------------------------------------------------------------------------------------------------- Input

def _table(ws) -> list[dict]:
    rows = ws.iter_rows(values_only=True)
    head = next(rows)
    return [dict(zip(head, r)) for r in rows if r[0] is not None]


def _date(v) -> date | None:
    if v in (None, ""):
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    return date.fromisoformat(str(v)[:10])


def _liste(v) -> tuple[str, ...]:
    if v in (None, ""):
        return ()
    return tuple(x.strip() for x in str(v).split(",") if x.strip())


def _bool(v) -> bool:
    return v is True or str(v).strip().upper() in ("TRUE", "WAHR", "1")


def lesen(path: Path = XLSX) -> tuple[cm.Daten, cm.Parameter]:
    """Inputs of the workbook → data and parameters (formula columns are not read)."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = load_workbook(path, data_only=True, read_only=True)
    rws = [cm.Regelwerk(
        nr=int(r["Nr"]), id=r["ID"], name=r["Name"], kurzname=r["Kurzname"], quadrant=r["Quadrant"],
        betroffenheit=r["Betroffenheit"], produkte=_liste(r["Produkte"]), container_gruppen=_liste(r["Container_Gruppen"]),
        hosting_scope=r["Hosting_Scope"], quelle_titel=r["Quelle_Titel"], quelle_url=r["Quelle_URL"],
        stand_quelle=r["Stand_Quelle"], begruendung=r["Begruendung"], naechster_schritt=r["Naechster_Schritt"],
        verantwortliche_rolle=r["Verantwortliche_Rolle"], annahme=_bool(r["Annahme"]),
        annahme_hinweis=r["Annahme_Hinweis"] or "", beobachten=_bool(r["Beobachten"]),
        nachweis_gueltigkeit_monate=int(r["Nachweis_Gueltigkeit_Monate"]),
        tech_radar_nr=tuple(int(x) for x in _liste(r["Tech_Radar_Nr"]))) for r in _table(wb["Regelwerke"])]
    pks = [cm.Paket(
        paket_id=r["Paket_ID"], regelwerk_nr=int(r["Regelwerk_Nr"]), titel=r["Titel"], gilt_ab=_date(r["Gilt_ab"]),
        meldepflicht=_bool(r["Meldepflicht"]),
        meldefrist_stunden=int(r["Meldefrist_Stunden"]) if r["Meldefrist_Stunden"] not in (None, "") else None,
        prozess_dokumentiert=_bool(r["Prozess_dokumentiert"]), uebung_datum=_date(r["Uebung_Datum"]),
        hinweis=r["Hinweis"] or "") for r in _table(wb["Pflichtenpakete"])]
    afs = [cm.Anforderung(
        anforderung_id=r["Anforderung_ID"], paket_id=r["Paket_ID"], regelwerk_nr=int(r["Regelwerk_Nr"]),
        titel=r["Titel"], container_ziel=r["Container_Ziel"], container=_liste(r["Container"]),
        kritikalitaet=r["Kritikalitaet"], status=r["Status"], nachweis_art=r["Nachweis_Art"] or "",
        restaufwand_pt=int(r["Restaufwand_PT"] or 0), verantwortliche_rolle=r["Verantwortliche_Rolle"],
        kpi_bezug=_liste(r["KPI_Bezug"]), live_check=r["Live_Check"] or None,
        nicht_anwendbar_grund=r["Nicht_anwendbar_Grund"] or "", begonnen_am=_date(r["Begonnen_am"]),
        umgesetzt_am=_date(r["Umgesetzt_am"])) for r in _table(wb["Anforderungen"])]
    nws = [cm.Nachweis(nachweis_id=r["Nachweis_ID"], anforderung_id=r["Anforderung_ID"], datum=_date(r["Datum"]),
                       art=r["Art"], nachweisart=r["Nachweisart"], pruefer_rolle=r["Pruefer_Rolle"])
           for r in _table(wb["Nachweise"])]
    fs = [cm.Feststellung(
        feststellung_id=r["Feststellung_ID"], quelle=r["Quelle"], audit_art=r["Audit_Art"],
        regelwerk_nr=int(r["Regelwerk_Nr"]), titel=r["Titel"], container_ziel=r["Container_Ziel"],
        container=_liste(r["Container"]), schweregrad=r["Schweregrad"], festgestellt_am=_date(r["Festgestellt_am"]),
        frist=_date(r["Frist"]), geschlossen_am=_date(r["Geschlossen_am"]),
        verantwortliche_rolle=r["Verantwortliche_Rolle"], massnahme=r["Massnahme"] or "")
        for r in _table(wb["Audit_Feststellungen"])]
    kz = wb["Kennzahlen"]
    werte = {kz.cell(row=i, column=1).value: kz.cell(row=i, column=2).value for i in range(4, 9)}
    par = cm.Parameter(
        stichtag=_date(werte["Stichtag"]), kapazitaet_pt_monat=int(werte["Kapazität (PT je Monat)"]),
        tagessatz_eur=int(werte["Tagessatz (€ je PT)"]), fristfenster_tage=int(werte["Fristfenster L04 (Tage)"]),
        puffer_schwelle_tage=int(werte["Puffer-Schwelle (Tage)"]))
    return cm.Daten(rws, pks, afs, nws, fs), par


# ---------------------------------------------------------------------------------------------------- Output

def _de(d: date) -> str:
    return d.strftime("%d.%m.%Y")


def _runden(x):
    """Floats rounded to 6 digits - keeps the file small while Excel parity holds (tolerance in the test)."""
    if isinstance(x, float):
        return round(x, 6)
    if isinstance(x, dict):
        return {k: _runden(v) for k, v in x.items()}
    if isinstance(x, list):
        return [_runden(v) for v in x]
    return x


def ergebnis(daten: cm.Daten, par: cm.Parameter) -> dict:
    s = par.stichtag
    szenarien = []
    for sid, monate in cm.VORSCHAU:
        st = cm.add_months(s, monate)
        res = cm.auswerten(daten, st, par=par)
        label = f"Stichtag {_de(st)} (Ist)" if monate == 0 else f"+ {monate} Monate ({_de(st)})"
        szenarien.append({"id": sid, "monate": monate, "label": label,
                          "kurz": "Ist" if monate == 0 else f"+{monate} M", "ohne_massnahmen": monate > 0, **res})
    n_anw = sum(1 for a in daten.anforderungen if a.status != "nicht_anwendbar")
    return {
        "meta": {
            "titel": "Regulatorik-Radar (Legals) — Enterprise Risk Platform — Cloud-Native Strangler Transformation",
            "hinweis": cm.DISCLAIMER,
            "quelle": "docs/compliance/Regulatorik_Tracking.xlsx",
            "erzeugt_am": date.today().isoformat(),
            "stichtag": s.isoformat(),
            "seed": cm.SEED,
            "kapazitaet_pt_monat": par.kapazitaet_pt_monat,
            "tagessatz_eur": par.tagessatz_eur,
            "fristfenster_tage": par.fristfenster_tage,
            "puffer_schwelle_tage": par.puffer_schwelle_tage,
            "nachweis_gueltigkeit_standard_monate": cm.NACHWEIS_GUELTIGKEIT_MONATE,
            "reverifikation_pt": cm.REVERIFIKATION_PT,
            "quellen_geprueft_am": cm.STICHTAG.isoformat(),
            "anzahl": {"regelwerke": len(daten.regelwerke), "pakete": len(daten.pakete),
                       "anforderungen": len(daten.anforderungen), "anwendbar": n_anw,
                       "nachweise": len(daten.nachweise), "audit": len(daten.audit)},
        },
        "systemgrenze": {"projekt": "risk-platform", "container": len(cm.CONTAINER), "netze": cm.NETZE,
                         "schichten": cm.SCHICHTEN, "images": cm.IMAGES},
        "produkte": cm.PRODUKTE,
        "quadranten": cm.QUADRANTEN,
        "ringe": cm.RINGE,
        "betroffenheit": cm.BETROFFENHEIT,
        "status": cm.STATUS,
        "hosting_scope": cm.HOSTING_SCOPE,
        "anforderung_status": cm.ANF_STATUS_LABEL,
        "live_checks": cm.LIVE_CHECKS,
        "regelwerke": [{
            "nr": r.nr, "id": r.id, "name": r.name, "kurzname": r.kurzname, "quadrant": r.quadrant,
            "betroffenheit": r.betroffenheit, "produkte": list(r.produkte), "container_gruppen": list(r.container_gruppen),
            "hosting_scope": r.hosting_scope, "quelle_titel": r.quelle_titel, "quelle_url": r.quelle_url,
            "stand_quelle": r.stand_quelle, "annahme": r.annahme, "annahme_hinweis": r.annahme_hinweis,
            "beobachten": r.beobachten, "nachweis_gueltigkeit_monate": r.nachweis_gueltigkeit_monate,
            "begruendung": r.begruendung, "naechster_schritt": r.naechster_schritt,
            "verantwortliche_rolle": r.verantwortliche_rolle, "tech_radar_nr": list(r.tech_radar_nr),
        } for r in daten.regelwerke],
        "pakete": [{
            "paket_id": p.paket_id, "regelwerk_nr": p.regelwerk_nr, "titel": p.titel,
            "gilt_ab": p.gilt_ab.isoformat() if p.gilt_ab else None, "meldepflicht": p.meldepflicht,
            "meldefrist_stunden": p.meldefrist_stunden, "prozess_dokumentiert": p.prozess_dokumentiert,
            "uebung_datum": p.uebung_datum.isoformat() if p.uebung_datum else None, "hinweis": p.hinweis,
        } for p in daten.pakete],
        "anforderungen": [{
            "anforderung_id": a.anforderung_id, "paket_id": a.paket_id, "regelwerk_nr": a.regelwerk_nr,
            "titel": a.titel, "container_ziel": a.container_ziel, "container": list(a.container),
            "schichten": list(a.schichten), "produkte": list(a.produkte), "kritikalitaet": a.kritikalitaet,
            "status": a.status, "nachweis_art": a.nachweis_art, "restaufwand_pt": a.restaufwand_pt,
            "verantwortliche_rolle": a.verantwortliche_rolle, "kpi_bezug": list(a.kpi_bezug),
            "live_check": a.live_check, "nicht_anwendbar_grund": a.nicht_anwendbar_grund,
            "nachweise": len(daten.proofs.get(a.anforderung_id, [])),
            "nachgewiesen_seit": min(daten.proofs[a.anforderung_id]).isoformat() if a.anforderung_id in daten.proofs else None,
        } for a in daten.anforderungen],
        "audit": [{
            "feststellung_id": f.feststellung_id, "quelle": f.quelle, "audit_art": f.audit_art,
            "regelwerk_nr": f.regelwerk_nr, "titel": f.titel, "container_ziel": f.container_ziel,
            "container": list(f.container), "schweregrad": f.schweregrad,
            "festgestellt_am": f.festgestellt_am.isoformat(), "frist": f.frist.isoformat() if f.frist else None,
            "geschlossen_am": f.geschlossen_am.isoformat() if f.geschlossen_am else None,
            "verantwortliche_rolle": f.verantwortliche_rolle, "massnahme": f.massnahme,
        } for f in daten.audit],
        "szenarien": szenarien,
        "verlauf": cm.verlauf(daten, s, par),
    }


def main():
    daten, par = lesen()
    result = _runden(ergebnis(daten, par))
    for p in (OUT, WEB_OUT):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    ist = result["szenarien"][0]
    k = ist["kpis"]
    print(f"geschrieben: {OUT.relative_to(ROOT)} und {WEB_OUT.relative_to(ROOT)} · Stichtag {_de(par.stichtag)} · "
          f"L01 {k['L01']['wert']:.1%} · L03 {k['L03']['wert']} · Ringe {ist['ringe']} · Status {ist['status']}")


if __name__ == "__main__":
    main()
