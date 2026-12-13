"""Consistency of the as-is analysis: Excel workbook ↔ Python logic ↔ published result file."""
import json
import sys
import warnings
from collections import Counter
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "analysis"))
openpyxl = pytest.importorskip("openpyxl")

from baseline_model import KPI_BY_ID, KPIS, MODULES, WEEKS, ampel, generate_measurements  # noqa: E402

XLSX = ROOT / "docs" / "migration" / "Ist-Analyse_Baseline_Tracking.xlsx"
WEB_JSON = ROOT / "frontend" / "public" / "data" / "baseline_results.json"


@pytest.fixture(scope="module")
def log_rows():
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(XLSX, data_only=True, read_only=True)
    rows = list(wb["Measurements_Log"].iter_rows(min_row=2, values_only=True))
    return [r for r in rows if r[3] is not None]


def test_workbook_matches_generator(log_rows):
    gen = generate_measurements()
    assert len(log_rows) == len(gen) == len(MODULES) * len(KPIS) * len(WEEKS)
    for r, g in zip(log_rows, gen):
        assert (r[1], r[2], r[3], r[4]) == (g["kw"], g["modul_id"], g["kpi_id"], g["ist"])


def test_excel_traffic_lights_match_python(log_rows):
    """The stored Excel results (calculated by Excel) must match the Python logic."""
    if all(r[7] is None for r in log_rows):
        pytest.skip("Arbeitsmappe ohne gespeicherte Formelergebnisse (recalc_excel.ps1 nicht gelaufen)")
    wrong = [r[:8] for r in log_rows if ampel(KPI_BY_ID[r[3]], r[4]) != r[7]]
    assert not wrong, wrong[:5]


def test_published_results_are_consistent(log_rows):
    d = json.loads(WEB_JSON.read_text(encoding="utf-8"))
    kw = d["meta"]["stichtag_kw"]
    now = Counter(ampel(KPI_BY_ID[r[3]], r[4]) for r in log_rows if r[1] == kw)
    assert {s: d["gesamt"][s] for s in ("ROT", "GELB", "GRÜN")} == dict(now)
    assert d["meta"]["messpunkte"] == len(log_rows)
    assert sum(len(v) for v in d["wellen"].values()) == len(MODULES)


# --- History, noise band and target path (basis for KPI trends and roadmap) ---

@pytest.fixture(scope="module")
def results():
    return json.loads(WEB_JSON.read_text(encoding="utf-8"))


def test_verlauf_series_cover_all_weeks(results):
    v = results["verlauf"]
    n = len(v["wochen"])
    assert v["wochen"] == WEEKS
    assert len(v["gesamt"]) == n
    for serie in list(v["kategorien"].values()) + list(v["wellen"].values()):
        assert len(serie) == n
    for k in v["kpis"]:
        assert len(k["rot"]) == len(k["legacy"]) == len(k["container"]) == n
    for m in v["module"]:
        assert len(m["druck"]) == len(m["rot"]) == n
    assert {m["id"] for m in v["module"]} == {m.modul_id for m in MODULES}


def test_rauschband_matches_series(results):
    """The band is the mean ± 2 standard deviations of the baseline - otherwise 'significant' would be arbitrary."""
    import statistics as st
    v = results["verlauf"]
    for name, serie in [("gesamt", v["gesamt"]), *v["kategorien"].items()]:
        b = v["rauschen"]["gesamt"] if name == "gesamt" else v["rauschen"]["kategorien"][name]
        assert b["mittel"] == pytest.approx(st.mean(serie), abs=5e-4), name
        assert b["sd"] == pytest.approx(st.pstdev(serie), abs=5e-4), name
        assert b["unten"] <= b["mittel"] <= b["oben"]


def test_only_confirmed_changes_are_reported(results):
    """Confirmed means: the change also held in the following week - flapping does not count as progress."""
    a = results["verlauf"]["aenderungen"]
    b = a["bestaetigt"]
    assert (b["von_kw"], b["kw"], b["bestaetigt_durch"]) == (WEEKS[-3], WEEKS[-2], WEEKS[-1])
    bestaetigt = b["schlechter"] + b["besser"]
    vorlaeufig = a["vorlaeufig"]["schlechter"] + a["vorlaeufig"]["besser"]
    assert 0 < len(bestaetigt) <= len(vorlaeufig)
    st_by_key = {}
    for r in _measurements():
        st_by_key.setdefault((r[2], r[3]), {})[r[1]] = ampel(KPI_BY_ID[r[3]], r[4])
    for item in bestaetigt:
        series = st_by_key[(item["modul"], item["kpi"])]
        assert series[b["von_kw"]] == item["von"]
        assert series[b["kw"]] == item["nach"] == series[b["bestaetigt_durch"]]
    assert 0 <= a["flattern"]["anteil"] <= 1
    assert a["stabile_reihen"] <= a["reihen"] == len(MODULES) * len(KPIS)


def test_zielpfad_starts_at_baseline_and_reaches_container_level(results):
    """The target path starts at the measured actual value and ends at today's container level."""
    z = results["roadmap"]["zielpfad"]
    plan, ist = z["plan"], results["gesamt"]["anteile"]["ROT"]
    assert z["monate"] == list(range(0, results["roadmap"]["monate"] + 1))
    assert plan[0] == pytest.approx(ist, abs=5e-4)
    assert plan == sorted(plan, reverse=True), "Der Plan darf nicht ansteigen"
    # At the end, all migrated modules are at container level; the modules that are already containerized
    # ("Stabilisieren") stay at their measured state.
    ziel_je_modul = results["verlauf"]["ziel_rot_je_modul"]
    stabil = results["wellen"]["Stabilisieren"]
    rot_stabil = sum(m["ROT"] for m in results["module"] if m["id"] in stabil)
    erwartet = (ziel_je_modul * (len(MODULES) - len(stabil)) + rot_stabil) / (len(MODULES) * len(KPIS))
    assert plan[-1] == pytest.approx(erwartet, abs=5e-4)


def test_zielpfad_milestones_follow_the_waves(results):
    """Every wave has exactly one milestone at the end of its duration."""
    roadmap = results["roadmap"]
    wellen = {w["welle"]: w for w in roadmap["wellen"]}
    ms = roadmap["zielpfad"]["meilensteine"]
    assert [m["welle"] for m in ms] == list(wellen)
    for m in ms:
        assert m["monat"] == wellen[m["welle"]]["bis"]
        assert m["rot_plan"] == pytest.approx(roadmap["zielpfad"]["plan"][m["monat"]], abs=5e-4)
        # If only the waves up to this point are finished, the red share is higher than in the overlapping plan
        assert m["rot_wellen_fertig"] >= m["rot_plan"] - 5e-4
    assert {m["welle"] for m in ms} <= set(results["wellen"])


def test_roadmap_waves_match_module_assignment(results):
    """The waves of the roadmap and the wave assignment of the modules come from the same source."""
    roadmap_wellen = [w["welle"] for w in results["roadmap"]["wellen"]]
    assert roadmap_wellen + ["Stabilisieren"] == list(results["wellen"])
    for w in results["roadmap"]["wellen"] + results["roadmap"]["phasen"] + results["roadmap"]["querschnitt"]:
        assert 1 <= w["von"] <= w["bis"] <= results["roadmap"]["monate"]


def _measurements():
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(XLSX, data_only=True, read_only=True)
    return [r for r in wb["Measurements_Log"].iter_rows(min_row=2, values_only=True) if r[3] is not None]


# --- Frozen noise band, product bands, actual vs. plan, budget ---

def test_rauschband_is_frozen_to_the_baseline_window(results):
    """Measurements after the start of migration must not shift the band - otherwise it hides the impact."""
    from analyze_baseline import rauschband
    import roadmap_model
    v = results["verlauf"]
    basis = v["basis_wochen"]
    assert basis[-1] == roadmap_model.BASELINE_BIS_KW and basis == v["wochen"][: len(basis)]
    serie = v["gesamt"]
    mit_migration = serie + [0.05] * 12          # red share drops markedly after the start
    assert rauschband(mit_migration, len(basis)) == rauschband(serie, len(basis)) == v["rauschen"]["gesamt"]


def test_product_bands_match_product_series(results):
    """Every product cockpit measures changes against its own noise band, not against the portfolio."""
    import statistics as st
    v = results["verlauf"]
    produkte = {m["produkt_id"] for m in results["module"]}
    assert set(v["produkte"]) == produkte
    rot_je_modul = {m["id"]: m["rot"] for m in v["module"]}
    for pid, p in v["produkte"].items():
        ids = [m["id"] for m in results["module"] if m["produkt_id"] == pid]
        erwartet = [sum(rot_je_modul[i][w] for i in ids) / (len(ids) * len(KPIS)) for w in range(len(v["wochen"]))]
        assert p["rot"] == pytest.approx(erwartet, abs=5e-4), pid
        assert p["rauschen"]["sd"] == pytest.approx(st.pstdev(erwartet), abs=5e-4), pid


def test_verfehlt_counts_modules_missing_the_target(log_rows, results):
    """'Soll verfehlt' counts modules with amber or red - the median alone hides rare findings."""
    weeks = results["verlauf"]["wochen"]
    for k in results["verlauf"]["kpis"]:
        erwartet = [sum(1 for r in log_rows if r[1] == w and r[3] == k["kpi"] and ampel(KPI_BY_ID[r[3]], r[4]) != "GRÜN")
                    for w in weeks]
        assert k["verfehlt"] == erwartet, k["kpi"]


def test_plan_status_uses_the_baseline_tolerance(results):
    from analyze_baseline import plan_status
    assert plan_status(0.30, 0.29, 0.0074)["status"] == "im Plan"        # 1.0 pp < 1.48 pp
    assert plan_status(0.31, 0.29, 0.0074)["status"] == "hinter Plan"    # 2.0 pp more red than planned
    assert plan_status(0.27, 0.29, 0.0074)["status"] == "vor Plan"
    s = results["roadmap"]["zielpfad"]["stand"]
    # In the baseline (month 0) the plan is by definition the measured actual value
    assert s["monat"] == 0 and s["phase"] == "Baseline"
    assert s["gesamt"]["status"] == "im Plan" and s["gesamt"]["abweichung"] == 0
    assert set(s["wellen"]) == {w["welle"] for w in results["roadmap"]["wellen"]}


def test_budget_sums_match_estimation_doc(results):
    """Presentation and dashboard read the budget from the analysis; the derivation in docs/estimation must match."""
    b = results["budget"]["summen"]
    doc = (ROOT / "docs" / "estimation" / "README.md").read_text(encoding="utf-8")
    pt = f"{b['kern']['pt_min']:,}–{b['kern']['pt_max']:,} PT".replace(",", ".")
    mio = lambda v, d: f"{v / 1e6:.{d}f}".replace(".", ",")  # noqa: E731
    assert pt in doc
    assert f"{mio(b['kern']['eur_min'], 2)}–{mio(b['kern']['eur_max'], 2)} M€" in doc
    assert f"{mio(b['gesamt']['min'], 1)}–{mio(b['gesamt']['max'], 1)} M€" in doc
    assert sum(p["anteil"] for p in results["budget"]["phasen"]) == pytest.approx(1.0)
    assert [p["id"] for p in results["budget"]["phasen"]] == [p["id"] for p in results["roadmap"]["phasen"]]
