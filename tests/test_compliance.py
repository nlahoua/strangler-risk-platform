"""Legals area: regulation model ↔ Excel workbook ↔ compliance.json ↔ docker-compose.yml.

Checks the metrics L01-L09 on a mini data set, evidence expiry, shifting the reference date, precedence rules and
traffic lights, the distribution on the default reference date, the system boundary (containers, networks, hosting
classes), the official sources and the parity of the values calculated by Excel with the Python analysis.
"""
import json
import re
import sys
import warnings
from dataclasses import replace
from datetime import date, datetime, timedelta
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analysis"))
openpyxl = pytest.importorskip("openpyxl")
yaml = pytest.importorskip("yaml")

import compliance_model as cm  # noqa: E402

XLSX = ROOT / "docs" / "compliance" / "Regulatorik_Tracking.xlsx"
WEB_JSON = ROOT / "frontend" / "public" / "data" / "compliance.json"
COMPOSE = yaml.safe_load((ROOT / "docker-compose.yml").read_text(encoding="utf-8"))
NETWORK = json.loads((ROOT / "frontend" / "public" / "data" / "network.json").read_text(encoding="utf-8"))
S = cm.STICHTAG


@pytest.fixture(scope="module")
def daten():
    return cm.generate()


@pytest.fixture(scope="module")
def ist(daten):
    return cm.auswerten(daten, S)


@pytest.fixture(scope="module")
def web():
    return json.loads(WEB_JSON.read_text(encoding="utf-8"))


# ---------------------------------------------------------------------------------------------------- Mini data set

def _rw(**kw):
    base = dict(nr=1, id="t", name="Test", kurzname="T", quadrant="cyber", betroffenheit="direkt",
                produkte=("statement-analytics", "partner-compliance"), container_gruppen=("product", "database"), hosting_scope="alle",
                quelle_titel="x", quelle_url="https://eur-lex.europa.eu/x", stand_quelle="x", begruendung="x",
                naechster_schritt="x", verantwortliche_rolle="Plattform-Architektur")
    base.update(kw)
    return cm.Regelwerk(**base)


def _a(aid, pid, krit, status, container, rest=0, **kw):
    return cm.Anforderung(anforderung_id=aid, paket_id=pid, regelwerk_nr=1, titel=aid, container_ziel=aid,
                          container=tuple(container), kritikalitaet=krit, status=status, nachweis_art="x",
                          restaufwand_pt=rest, verantwortliche_rolle="x", **kw)


def mini(p2_tage=100, a2_status="umgesetzt_ohne_nachweis", alle_nachgewiesen=False, beobachten=False):
    """One regulation, two packages (in force / in p2_tage days), five requirements including 'nicht anwendbar'."""
    pk = [cm.Paket("T-P1", 1, "geltend", date(2026, 1, 1)), cm.Paket("T-P2", 1, "künftig", S + timedelta(days=p2_tage))]
    st = (lambda x: "nachgewiesen") if alle_nachgewiesen else (lambda x: x)
    af = [
        _a("A1", "T-P1", "hoch", "nachgewiesen", ["partner-compliance"]),
        _a("A2", "T-P1", "mittel", st(a2_status), ["db-partner-compliance"], rest=3),
        _a("A3", "T-P2", "niedrig", st("in_umsetzung"), ["statement-analytics"], rest=6, begonnen_am=S - timedelta(days=20)),
        _a("A4", "T-P2", "hoch", st("offen"), ["statement-analytics", "db-statement-analytics"], rest=9),
        _a("A5", "T-P2", "mittel", "nicht_anwendbar", [], rest=5, nicht_anwendbar_grund="außerhalb der Systemgrenze"),
    ]
    nachgewiesen = [a.anforderung_id for a in af if a.status == "nachgewiesen"]
    nw = [cm.Nachweis(f"N{i}", aid, S - timedelta(days=10), "Erstnachweis", "x", "x") for i, aid in enumerate(nachgewiesen)]
    return cm.Daten([_rw(beobachten=beobachten)], pk, af, nw, [])


def test_l01_bis_l06_am_mini_datensatz():
    r = cm.auswerten(mini(), S)
    k = r["kpis"]
    # weights 3 / 2 / 1 / 3, fulfillment 1 / 0.5 / 0.25 / 0; A5 is not applicable
    assert k["L01"]["wert"] == pytest.approx((3 * 1 + 2 * 0.5 + 1 * 0.25 + 3 * 0) / 9)
    assert k["L02"]["wert"] == pytest.approx(1 / 2)
    assert k["L03"]["wert"] == 1                      # A2: package in force, not evidenced
    assert k["L04"]["wert"] == 2                      # A3, A4: package in force in 100 days
    assert r["pakete"]["T-P1"]["puffer"] == (date(2026, 1, 1) - S).days - 6          # 3 PT → 6 days
    assert r["pakete"]["T-P2"]["puffer"] == 100 - 30                                  # 15 PT → 30 days
    assert k["L05"]["wert"] == 70                     # only packages with a future deadline
    assert k["L06"]["wert"] == 3 + 6 + 9 and k["L06"]["eur"] == 18 * cm.TAGESSATZ_EUR == 18 * 880
    rw = r["regelwerke"]["1"]
    assert (rw["ring"], rw["status"]) == ("gilt", "ueberfaellig")


def test_l01_je_produkt_schicht_und_quadrant():
    r = cm.auswerten(mini(), S)
    assert r["produkte"]["partner-compliance"]["l01"] == pytest.approx((3 + 1) / 5)
    assert r["produkte"]["partner-compliance"]["l03"] == 1
    assert r["produkte"]["statement-analytics"]["l01"] == pytest.approx(0.25 / 4)
    assert r["produkte"]["integration-hub"]["l01"] is None    # no requirement → does not apply
    assert r["schichten"]["product"]["l01"] == pytest.approx((3 + 0.25) / 7)
    assert r["schichten"]["database"]["l01"] == pytest.approx(1 / 5)
    assert r["quadranten"]["cyber"]["l01"] == pytest.approx(r["kpis"]["L01"]["wert"])
    assert r["matrix"]["partner-compliance"]["1"] == pytest.approx(0.8) and r["matrix"]["syndicate-desk"]["1"] is None


def test_nicht_anwendbar_zaehlt_nicht(daten, ist):
    na = [a for a in daten.anforderungen if a.status == "nicht_anwendbar"]
    assert na and all(a.nicht_anwendbar_grund.strip() for a in na)
    # Criticality and remaining effort of a non-applicable requirement change nothing in L01-L06
    geaendert = cm.Daten(daten.regelwerke, daten.pakete,
                         [replace(a, kritikalitaet="hoch", restaufwand_pt=99) if a.status == "nicht_anwendbar" else a
                          for a in daten.anforderungen], daten.nachweise, daten.audit)
    r = cm.auswerten(geaendert, S)
    for k in ("L01", "L02", "L03", "L04", "L05", "L06"):
        assert r["kpis"][k]["wert"] == ist["kpis"][k]["wert"], k


@pytest.mark.parametrize("alter, gueltig", [(0, True), (365, True), (366, False), (-1, False)])
def test_nachweisablauf(alter, gueltig):
    a = _a("A1", "T-P1", "mittel", "nachgewiesen", ["partner-compliance"], rest=0)
    e = cm.effektiv(a, [S - timedelta(days=alter)], 365, S)
    if gueltig:
        assert (e["status"], e["erfuellung"], e["restaufwand_pt"]) == ("nachgewiesen", 1.0, 0)
    else:   # expired or only provided after the reference date → 0.5 and re-verification ≥ 2 PT
        assert (e["status"], e["erfuellung"], e["abgelaufen"]) == ("umgesetzt_ohne_nachweis", 0.5, True)
        assert e["restaufwand_pt"] == cm.REVERIFIKATION_PT
    assert cm.effektiv(replace(a, restaufwand_pt=5), [S - timedelta(days=400)], 365, S)["restaufwand_pt"] == 5
    assert cm.gueltigkeit_tage(12) == 365 and cm.gueltigkeit_tage(24) == 730


def test_vorrangregeln_und_ringe_am_mini_datensatz():
    # A2 evidenced → not overdue; L04 = 2 with L01 < 80% → at risk
    r = cm.auswerten(mini(a2_status="nachgewiesen"), S)["regelwerke"]["1"]
    assert (r["status"], r["ring"]) == ("gefaehrdet", "gilt_bald")
    # Package 2 only in 400 days: no deadline-critical gap, large buffer → on plan, ring Später
    r = cm.auswerten(mini(p2_tage=400, a2_status="nachgewiesen"), S)["regelwerke"]["1"]
    assert (r["status"], r["ring"]) == ("im_plan", "spaeter")
    # Everything evidenced → fulfilled; ring = latest package in force
    r = cm.auswerten(mini(alle_nachgewiesen=True), S)["regelwerke"]["1"]
    assert (r["status"], r["ring"], r["l01"]) == ("erfuellt", "gilt", 1.0)
    # beobachten: never "erfüllt", ring Beobachten
    r = cm.auswerten(mini(alle_nachgewiesen=True, beobachten=True), S)["regelwerke"]["1"]
    assert (r["status"], r["ring"]) == ("im_plan", "beobachten")


def test_vorrangregel_reihenfolge():
    assert cm.status_von(1.0, 1, 5, -10, False) == "ueberfaellig"      # overdue beats everything
    assert cm.status_von(1.0, 0, 0, 29, False) == "gefaehrdet"         # buffer < 30
    assert cm.status_von(0.79, 0, 1, None, False) == "gefaehrdet"      # L04 ≥ 1 with L01 < 80%
    assert cm.status_von(0.80, 0, 1, 30, False) == "im_plan"
    assert cm.status_von(0.95, 0, 0, 30, False) == "erfuellt"
    assert cm.status_von(0.9499, 0, 0, None, False) == "im_plan"
    assert cm.status_von(1.0, 0, 0, None, True) == "im_plan"           # beobachten never becomes "erfüllt"


def test_ampel_schwellen():
    assert [cm.ton_quote(v) for v in (0.95, 0.9499, 0.80, 0.7999, None)] == ["ok", "warn", "warn", "bad", "neutral"]
    assert [cm.ton_l03(v) for v in (0, 1)] == ["ok", "bad"]
    assert [cm.ton_l04(v) for v in (0, 1, 3, 4)] == ["ok", "warn", "warn", "bad"]
    assert [cm.ton_l05(v) for v in (30, 29, 0, -1, None)] == ["ok", "warn", "warn", "bad", "neutral"]
    assert [cm.ton_l07(1, 0), cm.ton_l07(0, 90), cm.ton_l07(0, 89)] == ["bad", "warn", "ok"]
    assert [cm.ton_l09(v) for v in (10, 9, 8, 7)] == ["ok", "warn", "warn", "bad"]


# ---------------------------------------------------------------------------------------------------- Data set

def test_katalog_umfang(daten):
    assert [r.nr for r in daten.regelwerke] == list(range(1, 20))
    assert len({r.id for r in daten.regelwerke}) == 19
    assert 105 <= len(daten.anforderungen) <= 125
    assert {r.quadrant for r in daten.regelwerke} == {q["id"] for q in cm.QUADRANTEN}
    assert {r.betroffenheit for r in daten.regelwerke} == {b["id"] for b in cm.BETROFFENHEIT}
    assert all(a.status in cm.ANF_STATUS and a.kritikalitaet in cm.GEWICHT for a in daten.anforderungen)
    assert all(a.live_check in (None, *cm.LIVE_CHECK_IDS) for a in daten.anforderungen)
    assert {a.live_check for a in daten.anforderungen} - {None} == set(cm.LIVE_CHECK_IDS)
    for p in daten.pakete:
        assert any(a.paket_id == p.paket_id and a.status != "nicht_anwendbar" for a in daten.anforderungen), p.paket_id
        assert not p.meldepflicht or p.meldefrist_stunden, p.paket_id


def test_verteilung_am_standard_stichtag(ist):
    """DAT-6/DAT-8: every ring ≥ 2 regulations; ≥ 4 fulfilled, majority on plan, ≥ 2 at risk, ≥ 2 overdue."""
    assert all(n >= 2 for n in ist["ringe"].values()), ist["ringe"]
    st = ist["status"]
    assert st["erfuellt"] >= 4 and st["gefaehrdet"] >= 2 and st["ueberfaellig"] >= 2, st
    assert st["im_plan"] > sum(st.values()) / 2, st


def test_stichtags_verschiebung(daten, ist):
    """+6 and +12 months without measures: packages move inwards deterministically, evidence expires."""
    ordnung = {r["id"]: i for i, r in enumerate(cm.RINGE)}
    plus6, plus12 = (cm.auswerten(daten, cm.add_months(S, m)) for m in (6, 12))
    for nr, r0 in ist["regelwerke"].items():
        for later in (plus6, plus12):
            r1 = later["regelwerke"][nr]
            if r0["ring"] != "beobachten":
                assert ordnung[r1["ring"]] <= ordnung[r0["ring"]], (nr, r0["ring"], r1["ring"])
    wechsel6 = {(r0["ring"], plus6["regelwerke"][nr]["ring"]) for nr, r0 in ist["regelwerke"].items()}
    assert ("spaeter", "gilt_bald") in wechsel6 and ("gilt_bald", "gilt") in wechsel6
    abgelaufen = lambda r: {k for k, v in r["anforderungen"].items() if v["abgelaufen"]}   # noqa: E731
    assert abgelaufen(ist) < abgelaufen(plus6) < abgelaufen(plus12)
    assert len(abgelaufen(plus6) - abgelaufen(ist)) >= 3
    assert plus12["kpis"]["L02"]["wert"] < plus6["kpis"]["L02"]["wert"] < ist["kpis"]["L02"]["wert"]
    # Deterministic: calculated twice, same result
    assert cm.auswerten(daten, cm.add_months(S, 6)) == plus6


def test_daten_konsistent(daten):
    """Evidence never after the reference date; raw status matches implementation data and evidence log."""
    for a in daten.anforderungen:
        proofs = daten.proofs.get(a.anforderung_id, [])
        assert all(p <= S for p in proofs), a.anforderung_id
        assert (a.status == "nachgewiesen") == bool(proofs), a.anforderung_id
        if proofs:
            assert a.umgesetzt_am and a.umgesetzt_am <= min(proofs), a.anforderung_id
        if a.umgesetzt_am:
            assert a.begonnen_am and a.begonnen_am <= a.umgesetzt_am <= S, a.anforderung_id
        if a.status == "in_umsetzung":
            assert a.begonnen_am and a.begonnen_am <= S and not a.umgesetzt_am, a.anforderung_id
        if a.status in ("offen", "nicht_anwendbar"):
            assert not a.begonnen_am and not a.umgesetzt_am, a.anforderung_id
        assert cm.roh_status_am(a, proofs, S) == a.status, a.anforderung_id
    # The last month of the history (reconstruction) is exactly the reference date (recorded status)
    assert cm.auswerten(daten, S, rekonstruieren=True)["kpis"] == cm.auswerten(daten, S)["kpis"]


def test_verlauf_und_soll_pfad(daten, ist):
    v = cm.verlauf(daten)
    assert len(v["monate"]) == 12 and v["monate"][-1] == S.isoformat()
    assert v["l01"][-1] == pytest.approx(ist["kpis"]["L01"]["wert"])
    assert v["l01"][0] < v["l01"][-1]                          # implementation progresses
    assert all(0 <= x <= 1 for x in v["soll_l01"]) and v["soll_l01"] == sorted(v["soll_l01"])


# ---------------------------------------------------------------------------------------------------- System boundary

def test_systemgrenze_passt_zu_docker_compose(daten):
    services = COMPOSE["services"]
    assert set(cm.CONTAINER) == set(services) and len(cm.CONTAINER) == 26
    assert set(cm.NETZE) == set(COMPOSE["networks"]) and len(cm.NETZE) == 13
    for p in cm.PRODUKTE:
        env = services[p["slug"]]["environment"]
        assert env["PLATFORM_DB_HOSTING"] == ("CLOUD_HOSTING" if p["hosting"] == "cloud-hosting" else "ON_PREMISES")
        assert env["PLATFORM_DB_CONTAINER"] == p["db_container"]
        assert ("sslmode=require" in env["SPRING_DATASOURCE_URL"]) == p["tls"]
        assert services[p["db"]]["container_name"] == p["db_container"]
    for c in cm.CONTAINER:
        assert services[c]["labels"]["io.riskplatform.group"] == cm.CONTAINER_SCHICHT[c], c
    for c in NETWORK["containers"]:   # page /netzwerk
        assert cm.CONTAINER_SCHICHT[c["service"]] == c["group"]
        if c["group"] in ("product", "database"):
            assert c["hosting"] == next(p["hosting"] for p in cm.PRODUKTE if p["slug"] == c["product"])
    assert [s["id"] for s in cm.SCHICHTEN] == [g["id"] for g in NETWORK["groups"] if g["id"] != "other"]


def test_anforderungen_zielen_auf_echte_container(daten):
    for a in daten.anforderungen:
        assert set(a.container) <= set(cm.CONTAINER), a.anforderung_id
        assert a.container or a.status == "nicht_anwendbar", a.anforderung_id
    for rw in daten.regelwerke:
        ra = [a for a in daten.anforderungen if a.regelwerk_nr == rw.nr and a.status != "nicht_anwendbar"]
        assert {s for a in ra for s in a.schichten} == set(rw.container_gruppen), rw.kurzname
        assert {p for a in ra for p in a.produkte} == set(rw.produkte), rw.kurzname
        if rw.hosting_scope == "cloud-hosting":
            assert set(rw.produkte) == set(cm.CLOUD), rw.kurzname
    assert set(cm.IMAGES) == {s for s, v in COMPOSE["services"].items() if str(v.get("image", "")).startswith("risk-platform/")}


def test_amtliche_quellen_und_annahmen(daten):
    for rw in daten.regelwerke:
        m = re.match(r"https://([^/]+)/", rw.quelle_url)
        assert m and m.group(1) in cm.AMTLICHE_DOMAINS, rw.quelle_url
        assert rw.stand_quelle.strip() and rw.quelle_titel.strip()
        assert not rw.annahme or len(rw.annahme_hinweis) > 40, rw.kurzname
        assert not rw.beobachten or rw.annahme, rw.kurzname
        assert all(1 <= n <= 35 for n in rw.tech_radar_nr)


def test_querverweise_technologie_radar(daten):
    """VER-2: technology radar ↔ regulatory radar in both directions."""
    tr = {r.nr: set(r.tech_radar_nr) for r in daten.regelwerke}
    assert {19, 20, 27} <= tr[11] and {19, 20, 27} <= tr[2]
    assert 31 in tr[9]
    assert {9, 12, 32} <= tr[6] and {9, 12, 32} <= tr[1]
    radar = (ROOT / "frontend" / "src" / "data" / "radar.ts").read_text(encoding="utf-8")
    for blip, regelwerke in {19: (11, 2), 20: (11, 2), 27: (11, 2), 31: (9,), 32: (6, 1), 9: (6, 1), 12: (6, 1)}.items():
        block = re.search(rf"nr: {blip}, .*?bezug: \[(.*?)\]", radar, re.S)
        assert block, blip
        for nr in regelwerke:
            assert f"REG({nr}" in block.group(1), (blip, nr)


# ---------------------------------------------------------------------------------------------------- Excel ↔ JSON

def _wb():
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return openpyxl.load_workbook(XLSX, data_only=True)


@pytest.fixture(scope="module")
def wb():
    w = _wb()
    if w["Kennzahlen"]["C12"].value is None:
        pytest.skip("Arbeitsmappe ohne gespeicherte Formelergebnisse (recalc_excel.ps1 nicht gelaufen)")
    return w


def _num(v):
    return None if v in ("", "–", None) else v


def _same(a, b):
    a, b = _num(a), _num(b)
    if isinstance(a, datetime):
        a = a.date().isoformat()
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-6
    return a == b


def test_arbeitsmappe_entspricht_modell(daten):
    """The inputs of the workbook are exactly the data set from compliance_model.generate()."""
    import analyze_compliance
    gelesen, par = analyze_compliance.lesen(XLSX)
    assert par == cm.STANDARD
    assert gelesen.regelwerke == daten.regelwerke
    assert gelesen.pakete == daten.pakete
    assert gelesen.anforderungen == daten.anforderungen
    assert gelesen.nachweise == daten.nachweise
    assert gelesen.audit == daten.audit


def test_excel_ohne_formelfehler(wb):
    fehler = []
    for ws in wb.worksheets:
        for row in ws.iter_rows(values_only=True):
            fehler += [v for v in row if isinstance(v, str) and v in ("#REF!", "#NAME?", "#VALUE!", "#DIV/0!", "#N/A",
                                                                        "#NUM!", "#NULL!", "#SPILL!", "#CALC!")]
    assert not fehler, fehler[:5]


def test_excel_kennzahlen_gleich_json(wb, web):
    ist = web["szenarien"][0]
    k = ist["kpis"]
    ws = wb["Kennzahlen"]
    zeilen = {ws.cell(row=i, column=1).value: i for i in range(12, 26)}
    erwartet = {"L01": k["L01"]["wert"], "L02": k["L02"]["wert"], "L03": k["L03"]["wert"], "L04": k["L04"]["wert"],
                "L05": k["L05"]["wert"], "L06": k["L06"]["wert"], "L06_EUR": k["L06"]["eur"], "L07": k["L07"]["wert"],
                "L07_SCHWER": k["L07"]["schwer"], "L07_LEICHT": k["L07"]["leicht"],
                "L07_MAX_ALTER_LEICHT": k["L07"]["max_alter_leicht"], "L08": k["L08"]["wert"], "L09": k["L09"]["wert"]}
    for kid, wert in erwartet.items():
        assert _same(ws.cell(row=zeilen[kid], column=3).value, wert), (kid, ws.cell(row=zeilen[kid], column=3).value, wert)
    for kid in ("L01", "L02", "L03", "L04", "L05", "L06", "L07", "L08", "L09"):
        assert ws.cell(row=zeilen[kid], column=6).value == k[kid]["ton"], kid
    # Blocks per quadrant, layer, product and the matrix
    rows = list(ws.iter_rows(min_row=26, values_only=True))
    quad = {r[0]: r for r in rows if r[0] in ist["quadranten"]}
    sch = {r[0]: r for r in rows if r[0] in ist["schichten"]}
    prod = {r[0]: r for r in rows if r[0] in ist["produkte"]}
    matrix = {r[0]: r for r in rows if isinstance(r[0], int)}
    assert len(quad) == 4 and len(sch) == 5 and len(prod) == 10 and len(matrix) == 19
    for q, v in ist["quadranten"].items():
        assert _same(quad[q][2], v["l01"]) and _same(quad[q][4], v["restaufwand_pt"]), q
    for s_, v in ist["schichten"].items():
        assert _same(sch[s_][2], v["l01"]) and sch[s_][4] == v["l03"] and sch[s_][6] == v["restaufwand_pt"], s_
    for p, v in ist["produkte"].items():
        assert _same(prod[p][2], v["l01"]) and prod[p][4] == v["l03"] and prod[p][5] == int(v["konform"]), p
        assert prod[p][7] == v["regelwerke"], p
    for nr, row in matrix.items():
        for j, p in enumerate(cm.P):
            assert _same(row[2 + j], ist["matrix"][p][str(nr)]), (nr, p)
        assert _same(row[2 + len(cm.P)], ist["regelwerke"][str(nr)]["l01"]), nr


def test_excel_regelwerke_pakete_anforderungen_gleich_json(wb, web):
    ist = web["szenarien"][0]
    ws = wb["Regelwerke"]
    head = [c.value for c in ws[1]]
    for row in ws.iter_rows(min_row=2, values_only=True):
        x = dict(zip(head, row))
        r = ist["regelwerke"][str(x["Nr"])]
        for col, key in (("L01", "l01"), ("L02", "l02"), ("L03", "l03"), ("L04", "l04"), ("Restaufwand_PT", "restaufwand_pt"),
                         ("Min_Puffer", "min_puffer"), ("Ring", "ring"), ("Status", "status"),
                         ("Naechste_Frist", "naechste_frist"), ("L05", "l05")):
            assert _same(x[col], r[key]), (x["Nr"], col, x[col], r[key])
    ws = wb["Pflichtenpakete"]
    head = [c.value for c in ws[1]]
    for row in ws.iter_rows(min_row=2, values_only=True):
        x = dict(zip(head, row))
        p = ist["pakete"][x["Paket_ID"]]
        for col, key in (("Offen", "offen"), ("Restaufwand_PT", "restaufwand_pt"), ("Bedarf_Tage", "bedarf_tage"),
                         ("Puffer", "puffer"), ("Meldefaehig", "meldefaehig"), ("L01_Paket", "l01"),
                         ("Fertig_am", "fertig_am")):
            exp = int(p[key]) if isinstance(p[key], bool) else p[key]
            assert _same(x[col], exp), (x["Paket_ID"], col, x[col], exp)
    ws = wb["Anforderungen"]
    head = [c.value for c in ws[1]]
    static = {a["anforderung_id"]: a for a in web["anforderungen"]}
    for row in ws.iter_rows(min_row=2, values_only=True):
        x = dict(zip(head, row))
        e, a = ist["anforderungen"][x["Anforderung_ID"]], static[x["Anforderung_ID"]]
        assert x["Status_effektiv"] == e["status"]
        assert (x["Restaufwand_eff"], x["L03_Flag"], x["L04_Flag"]) == (e["restaufwand_pt"], int(e["l03"]), int(e["l04"]))
        assert {s for s in cm.SCHICHT_IDS if x[f"Schicht_{s}"] == 1} == set(a["schichten"])
        assert {p for p in cm.P if x["Produkt_" + p.replace("-", "_")] == 1} == set(a["produkte"])


def test_excel_verlauf_gleich_json(wb, web):
    v = web["verlauf"]
    ws = wb["Verlauf"]
    for i, row in enumerate(ws.iter_rows(min_row=2, max_row=13, values_only=True)):
        monat, l01, l02, l03, l04, soll = row[:6]
        assert monat.date().isoformat() == v["monate"][i]
        assert _same(l01, v["l01"][i]) and _same(l02, v["l02"][i]), i
        assert (l03, l04) == (v["l03"][i], v["l04"][i]), i
        assert _same(soll, v["soll_l01"][i]), i


def test_compliance_json_ist_aktuell(web):
    """compliance.json matches the evaluation of the workbook (otherwise: python analysis/analyze_compliance.py)."""
    import analyze_compliance
    neu = analyze_compliance._runden(analyze_compliance.ergebnis(*analyze_compliance.lesen(XLSX)))
    neu = json.loads(json.dumps(neu, ensure_ascii=False))
    alt = dict(web)
    neu["meta"]["erzeugt_am"] = alt["meta"]["erzeugt_am"]
    assert neu == alt, "compliance.json ist veraltet – bitte `python analysis/analyze_compliance.py` ausführen"
