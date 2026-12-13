"""
Evaluates the as-is analysis workbook and writes the results as JSON -
the single source of truth for the presentation (presentation/) and the web dashboard (frontend/).

    python analysis/analyze_baseline.py

Reads only the input data of the workbook (master data, KPI catalog, actual values)
and applies the same traffic-light logic as the Excel formulas.
"""
from __future__ import annotations

import json
import statistics as st
import sys
import warnings
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget_model  # noqa: E402
import roadmap_model  # noqa: E402
from roadmap_model import wellen_spanne  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
XLSX = ROOT / "docs" / "migration" / "Ist-Analyse_Baseline_Tracking.xlsx"
OUT = ROOT / "analysis" / "output" / "baseline_results.json"
WEB_OUT = ROOT / "frontend" / "public" / "data" / "baseline_results.json"

CATEGORIES = ["Performance", "Security", "Safety/Zuverlässigkeit", "Code-Qualität", "Test & DevOps"]
CAT_SHORT = {"Performance": "Performance", "Security": "Security", "Safety/Zuverlässigkeit": "Zuverlässigkeit",
             "Code-Qualität": "Code-Qualität", "Test & DevOps": "Test & DevOps"}
LEGACY_CLUSTERS = {"Core-Kern", "Integration", "Kooperation"}
CRIT_ORDER = {"Hoch": 0, "Mittel": 1, "Niedrig": 2}
POINTS = {"GRÜN": 0, "GELB": 1, "ROT": 2}
WELLE_ORDER = [w["welle"] for w in roadmap_model.WELLEN] + [roadmap_model.STABILISIEREN]
ROADMAP = roadmap_model.as_dict()


def read_table(ws):
    rows = ws.iter_rows(values_only=True)
    head = next(rows)
    return [dict(zip(head, r)) for r in rows if r[0] is not None]


def status(k, v):
    hi = k["Besser"] == "Hoch"
    if (v >= k["Schwelle_Gruen"]) if hi else (v <= k["Schwelle_Gruen"]):
        return "GRÜN"
    return "GELB" if ((v >= k["Schwelle_Gelb"]) if hi else (v <= k["Schwelle_Gelb"])) else "ROT"


def share(c: Counter):
    n = sum(c.values()) or 1
    return {s: round(c[s] / n, 4) for s in ("ROT", "GELB", "GRÜN")}


def counts(c: Counter):
    return {s: c[s] for s in ("ROT", "GELB", "GRÜN")}


def pressure(c: Counter):
    n = sum(c.values()) or 1
    return round((2 * c["ROT"] + c["GELB"]) / (2 * n), 4)


def rauschband(series, n_basis):
    """Mean ± 2 standard deviations over the first `n_basis` values (the baseline window).

    Later values (weeks of the migration) are deliberately excluded: the band stays the fixed yardstick.
    """
    basis = list(series)[:n_basis]
    mean = st.mean(basis)
    sd = st.pstdev(basis)
    return {"mittel": round(mean, 4), "sd": round(sd, 4),
            "unten": round(max(0.0, mean - 2 * sd), 4), "oben": round(min(1.0, mean + 2 * sd), 4)}


def plan_status(ist, plan, sd):
    """Actual vs. plan: on plan within ±2σ of the baseline, otherwise behind (more red) or ahead of plan."""
    tol = round(2 * sd, 4)
    abw = round(ist - plan, 4)
    status = "hinter Plan" if abw > tol else "vor Plan" if abw < -tol else "im Plan"
    return {"ist": ist, "plan": plan, "abweichung": abw, "toleranz": tol, "status": status}


def main():
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = load_workbook(XLSX, data_only=True, read_only=True)
    mods = read_table(wb["Products_Modules"])
    kpis = read_table(wb["KPI_Definitions"])
    meas = read_table(wb["Measurements_Log"])
    K = {k["KPI_ID"]: k for k in kpis}
    M = {m["Modul_ID"]: m for m in mods}
    weeks = sorted({int(r["KW"]) for r in meas})
    kw = weeks[-1]

    for r in meas:
        r["st"] = status(K[r["KPI_ID"]], r["Ist_Wert"])
        r["cat"] = K[r["KPI_ID"]]["Kategorie"]
        r["cluster"] = M[r["Modul_ID"]]["Cluster"]
        r["legacy"] = r["cluster"] in LEGACY_CLUSTERS
    now = [r for r in meas if r["KW"] == kw]

    overall = Counter(r["st"] for r in now)
    by_cat = defaultdict(Counter)
    by_cluster = defaultdict(Counter)
    by_mod = defaultdict(Counter)
    by_mod_cat = defaultdict(Counter)
    by_kpi = defaultdict(Counter)
    for r in now:
        by_cat[r["cat"]][r["st"]] += 1
        by_cluster[r["cluster"]][r["st"]] += 1
        by_mod[r["Modul_ID"]][r["st"]] += 1
        by_mod_cat[(r["Modul_ID"], r["cat"])][r["st"]] += 1
        by_kpi[r["KPI_ID"]][r["st"]] += 1

    # --- Modules: pressure to act, rank, migration wave ---
    modules = []
    for m in mods:
        c = by_mod[m["Modul_ID"]]
        modules.append({
            "id": m["Modul_ID"], "name": m["Modulname"], "produkt": m["Produktname"], "produkt_id": m["Produkt_ID"],
            "kritikalitaet": m["Kritikalität"], "team": m["Verantwortliches_Team"], "cluster": m["Cluster"],
            "betrieb": m["Betriebsmodell_IST"], "stack_ist": m["Tech_Stack_IST"], "stack_ziel": m["Tech_Stack_ZIEL"],
            "legacy": m["Cluster"] in LEGACY_CLUSTERS, **counts(c), "handlungsdruck": pressure(c),
            "kategorien": {CAT_SHORT[cat]: {**counts(by_mod_cat[(m["Modul_ID"], cat)]),
                                            "score": round(st.mean(POINTS[r["st"]] for r in now
                                                                   if r["Modul_ID"] == m["Modul_ID"] and r["cat"] == cat), 2)}
                           for cat in CATEGORIES},
        })
    modules.sort(key=lambda x: (-x["handlungsdruck"], CRIT_ORDER[x["kritikalitaet"]], x["id"]))
    for i, m in enumerate(modules, start=1):
        m["rang"] = i

    legacy = [m for m in modules if m["legacy"]]
    median_p = st.median(m["handlungsdruck"] for m in legacy)
    pilot = [m for m in legacy if m["kritikalitaet"] != "Hoch"][:2]
    for m in modules:
        if not m["legacy"]:
            m["welle"] = "Stabilisieren"
        elif m in pilot:
            m["welle"] = "Welle 1 · Pilot"
        elif m["kritikalitaet"] == "Hoch" and m["handlungsdruck"] >= median_p:
            m["welle"] = "Welle 2 · Kritischer Kern"
        else:
            m["welle"] = "Welle 3 · Breite Migration"

    # --- Platform comparison legacy vs. container (medians) ---
    def med(kpi_id, legacy_flag):
        return st.median(r["Ist_Wert"] for r in now if r["KPI_ID"] == kpi_id and r["legacy"] == legacy_flag)

    platform = []
    for kid in ["T03", "T04", "T05", "R04", "T01", "S01", "Q02", "P01"]:
        k = K[kid]
        platform.append({"kpi": kid, "metrik": k["Metrik"], "einheit": k["Einheit"], "besser": k["Besser"],
                         "soll": k["Sollwert"], "legacy": med(kid, True), "container": med(kid, False)})

    # --- Internal benchmark: legacy modules at today's container median level ---
    bench = Counter()
    for r in now:
        if r["legacy"]:
            bench[status(K[r["KPI_ID"]], med(r["KPI_ID"], False))] += 1
        else:
            bench[r["st"]] += 1

    # --- Trend over the baseline weeks ---
    trend = []
    for w in weeks:
        rows = [r for r in meas if r["KW"] == w]
        leg = Counter(r["st"] for r in rows if r["legacy"])
        con = Counter(r["st"] for r in rows if not r["legacy"])
        trend.append({"kw": w, "gesamt": share(Counter(r["st"] for r in rows))["ROT"],
                      "legacy": share(leg)["ROT"], "container": share(con)["ROT"]})

    # --- KPI ranking (share of red modules) ---
    kpi_rank = sorted(({"kpi": kid, "metrik": K[kid]["Metrik"], "kategorie": K[kid]["Kategorie"],
                        **counts(c), "rot_anteil": share(c)["ROT"]} for kid, c in by_kpi.items()),
                      key=lambda x: (-x["rot_anteil"], x["kpi"]))

    # --- Security facts (reference date) ---
    def tot(kid, legacy_only=None):
        return sum(r["Ist_Wert"] for r in now if r["KPI_ID"] == kid and (legacy_only is None or r["legacy"] == legacy_only))

    def mods_with(kid, pred):
        return sorted({r["Modul_ID"] for r in now if r["KPI_ID"] == kid and pred(r["Ist_Wert"])})

    security = {
        "cves_gesamt": tot("S01"), "cves_legacy": tot("S01", True), "cves_container": tot("S01", False),
        "module_mit_cves": len(mods_with("S01", lambda v: v > 0)),
        "module_mit_secrets": len(mods_with("S04", lambda v: v > 0)),
        "veraltete_dependencies": tot("S02"),
        "sast_blocker": tot("S03"),
    }

    # --- History over the baseline weeks (basis for the KPI trends page and the target path) ---
    welle_of = {m["id"]: m["welle"] for m in modules}
    by_week = defaultdict(list)
    for r in meas:
        by_week[int(r["KW"])].append(r)

    def red_share(rows):
        return share(Counter(r["st"] for r in rows))["ROT"]

    def median_or_none(values):
        values = list(values)
        return round(st.median(values), 2) if values else None

    # Baseline window: all weeks up to and including roadmap_model.BASELINE_BIS_KW. Later weeks (migration) do not
    # enter the noise band - it stays the fixed yardstick against which the impact is measured.
    n_basis = (weeks.index(roadmap_model.BASELINE_BIS_KW) + 1) if roadmap_model.BASELINE_BIS_KW in weeks else len(weeks)
    basis_wochen = weeks[:n_basis]

    def band(series):
        """Noise band in the baseline window. A change only counts as a finding once it leaves this band -
        in a stable baseline, smaller swings are measurement noise, not progress."""
        return rauschband(series, n_basis)

    kpi_verlauf = []
    for k in kpis:
        kid = k["KPI_ID"]
        rows_w = {w: [r for r in by_week[w] if r["KPI_ID"] == kid] for w in weeks}
        rot = [red_share(rows_w[w]) for w in weeks]
        kpi_verlauf.append({
            "kpi": kid, "metrik": k["Metrik"], "kategorie": CAT_SHORT[k["Kategorie"]], "einheit": k["Einheit"],
            "besser": k["Besser"], "soll": k["Sollwert"], "gruen": k["Schwelle_Gruen"], "gelb": k["Schwelle_Gelb"],
            "rot": rot, "rauschen": band(rot),
            # The median alone hides rare findings (e.g. secrets in 3 of 30 modules) - hence counted additionally
            "verfehlt": [sum(1 for r in rows_w[w] if r["st"] != "GRÜN") for w in weeks],
            "legacy": [median_or_none(r["Ist_Wert"] for r in rows_w[w] if r["legacy"]) for w in weeks],
            "container": [median_or_none(r["Ist_Wert"] for r in rows_w[w] if not r["legacy"]) for w in weeks],
        })

    modul_verlauf = []
    for m in mods:
        mid = m["Modul_ID"]
        series = [Counter(r["st"] for r in by_week[w] if r["Modul_ID"] == mid) for w in weeks]
        modul_verlauf.append({"id": mid, "druck": [pressure(c) for c in series], "rot": [c["ROT"] for c in series]})

    produkt_verlauf = {}
    for pid in sorted({m["Produkt_ID"] for m in mods}):
        ids = {m["Modul_ID"] for m in mods if m["Produkt_ID"] == pid}
        rot = [red_share([r for r in by_week[w] if r["Modul_ID"] in ids]) for w in weeks]
        produkt_verlauf[pid] = {"rot": rot, "rauschen": band(rot)}

    cat_series = {CAT_SHORT[c]: [red_share([r for r in by_week[w] if r["cat"] == c]) for w in weeks]
                  for c in CATEGORIES}
    wave_series = {w: [red_share([r for r in by_week[wk] if welle_of[r["Modul_ID"]] == w]) for wk in weeks]
                   for w in WELLE_ORDER}
    gesamt_series = [red_share(by_week[w]) for w in weeks]

    # --- Status changes: confirmed, provisional, flapping ---
    hist = defaultdict(dict)
    for r in meas:
        hist[(r["Modul_ID"], r["KPI_ID"])][int(r["KW"])] = r

    def wechsel(von_kw, bis_kw, bestaetigt_durch=None):
        out = {"schlechter": [], "besser": []}
        for (mid, kid), per_week in hist.items():
            a, b = per_week[von_kw]["st"], per_week[bis_kw]["st"]
            if a == b:
                continue
            if bestaetigt_durch is not None and per_week[bestaetigt_durch]["st"] != b:
                continue
            item = {"modul": mid, "kpi": kid, "von": a, "nach": b, "wert": per_week[bis_kw]["Ist_Wert"]}
            out["schlechter" if POINTS[b] > POINTS[a] else "besser"].append(item)
        for lst in out.values():
            lst.sort(key=lambda x: (-POINTS[x["nach"]], x["modul"], x["kpi"]))
        return out

    je_woche = [sum(1 for h in hist.values() if h[a]["st"] != h[b]["st"]) for a, b in zip(weeks, weeks[1:])]
    rueck = sum(1 for h in hist.values() for a, b, c in zip(weeks, weeks[1:], weeks[2:])
                if h[a]["st"] != h[b]["st"] and h[c]["st"] == h[a]["st"])
    gesamt_wechsel = sum(1 for h in hist.values() for a, b, c in zip(weeks, weeks[1:], weeks[2:])
                         if h[a]["st"] != h[b]["st"])
    prev, prev2 = weeks[-2], weeks[-3]
    aenderungen = {
        "kw": kw, "von_kw": prev,
        "vorlaeufig": wechsel(prev, kw),
        "bestaetigt": {"von_kw": prev2, "kw": prev, "bestaetigt_durch": kw,
                       **wechsel(prev2, prev, bestaetigt_durch=kw)},
        "flattern": {"wechsel": gesamt_wechsel, "zurueck": rueck,
                     "anteil": round(rueck / gesamt_wechsel, 4) if gesamt_wechsel else 0.0,
                     "je_woche": je_woche},
        "reihen": len(hist),
        "stabile_reihen": sum(1 for h in hist.values() if len({h[w]["st"] for w in weeks}) == 1),
    }

    # --- Progress per wave against the exit criterion ---
    def exit_progress(welle, w):
        rows = [r for r in by_week[w] if welle_of[r["Modul_ID"]] == welle]
        devops = [r for r in rows if r["cat"] == "Test & DevOps"]
        return (round(sum(1 for r in rows if r["st"] != "ROT") / len(rows), 4) if rows else None,
                round(sum(1 for r in devops if r["st"] == "GRÜN") / len(devops), 4) if devops else None)

    wellen_exit = {}
    for w in WELLE_ORDER:
        werte = [exit_progress(w, wk) for wk in weeks]
        wellen_exit[w] = {"mind_gelb": [x[0] for x in werte], "devops_gruen": [x[1] for x in werte]}

    # Target picture per migrated module: red KPIs once the module reaches today's container median
    ziel_rot = sum(1 for kid in K if status(K[kid], med(kid, False)) == "ROT")

    verlauf = {
        "wochen": weeks,
        "basis_wochen": basis_wochen,
        "gesamt": gesamt_series,
        "kategorien": cat_series,
        "wellen": wave_series,
        "rauschen": {"gesamt": band(gesamt_series),
                     "kategorien": {c: band(v) for c, v in cat_series.items()},
                     "wellen": {w: band(v) for w, v in wave_series.items()}},
        "kpis": kpi_verlauf,
        "module": modul_verlauf,
        "produkte": produkt_verlauf,
        "wellen_exit": wellen_exit,
        "aenderungen": aenderungen,
        "ziel_rot_je_modul": ziel_rot,
    }

    # --- Target path: planned red share per project month (plan, not measured) ---
    spanne = wellen_spanne()
    gesamt_kpis = len(mods) * len(kpis)

    def plan_rot(monat, welle=None):
        auswahl = [m for m in modules if welle is None or m["welle"] == welle]
        total = 0.0
        for m in auswahl:
            sp = spanne.get(m["welle"])
            if sp is None or monat <= 0:
                total += m["ROT"]
                continue
            von, bis = sp
            f = max(0.0, min(1.0, (monat - von + 1) / (bis - von + 1)))
            total += m["ROT"] * (1 - f) + ziel_rot * f
        return round(total / (len(auswahl) * len(kpis)), 4)

    def rot_nach_wellen(fertige):
        """Red share once exactly the modules of these waves have met their exit criterion."""
        total = sum(ziel_rot if m["welle"] in fertige else m["ROT"] for m in modules)
        return round(total / gesamt_kpis, 4)

    fertig, meilensteine = [], []
    for w in ROADMAP["wellen"]:
        fertig.append(w["welle"])
        label = w["meilenstein"] or f"{w['welle'].split(' · ')[-1]} abgeschlossen"
        meilensteine.append({"monat": w["bis"], "welle": w["welle"], "label": label,
                             "rot_plan": plan_rot(w["bis"]), "rot_wellen_fertig": rot_nach_wellen(list(fertig))})

    # Actual vs. plan: latest measurement against the planned value of its project month, tolerance = noise band (2σ) of
    # the baseline. Weeks up to the end of the baseline belong to month 0; after that every started 4.35-week span counts.
    wochen_nach_start = len(weeks) - n_basis
    monat_jetzt = min(ROADMAP["monate"], -(-wochen_nach_start * 12 // 52)) if wochen_nach_start > 0 else 0

    def stand(ist, plan, rb):
        return plan_status(ist, plan, rb["sd"])

    stand_jetzt = {
        "kw": kw, "monat": monat_jetzt, "phase": "Baseline" if monat_jetzt == 0 else "Migration",
        "gesamt": stand(gesamt_series[-1], plan_rot(monat_jetzt), verlauf["rauschen"]["gesamt"]),
        "wellen": {w["welle"]: stand(wave_series[w["welle"]][-1], plan_rot(monat_jetzt, w["welle"]),
                                     verlauf["rauschen"]["wellen"][w["welle"]])
                   for w in ROADMAP["wellen"]},
        "regel": ("Im Plan, solange die jüngste Messung höchstens 2 Standardabweichungen der Baseline vom Planwert "
                  "ihres Projektmonats abweicht; darüber hinter beziehungsweise vor Plan."),
    }

    zielpfad = {
        "monate": list(range(0, ROADMAP["monate"] + 1)),
        "plan": [plan_rot(m) for m in range(0, ROADMAP["monate"] + 1)],
        "ist_baseline": {"wochen": weeks, "rot": gesamt_series},
        "meilensteine": meilensteine,
        "toleranz": round(2 * verlauf["rauschen"]["gesamt"]["sd"], 4),
        "stand": stand_jetzt,
        "annahme": ("Ein migriertes Modul erreicht das heutige Median-Niveau der containerisierten Produkte "
                    "(interner Benchmark); die Module einer Welle werden gleichmäßig über deren Laufzeit migriert."),
    }

    n_legacy = len(legacy)
    result = {
        "meta": {
            "titel": "Ist-Analyse (Baseline) — Enterprise Risk Platform — Cloud-Native Strangler Transformation",
            "hinweis": "Synthetische Demo-Daten (Seed 2026) — Referenzarchitektur-Studie ohne reale Unternehmenskennzahlen",
            "quelle": "docs/migration/Ist-Analyse_Baseline_Tracking.xlsx",
            "erzeugt_am": date.today().isoformat(),
            "produkte": len({m["Produkt_ID"] for m in mods}), "module": len(mods), "kpis": len(kpis),
            "wochen": weeks, "stichtag_kw": kw, "messpunkte": len(meas),
            "module_legacy": n_legacy, "module_container": len(mods) - n_legacy,
        },
        "gesamt": {**counts(overall), "anteile": share(overall)},
        "kategorien": [{"kategorie": CAT_SHORT[c], **counts(by_cat[c]), "anteile": share(by_cat[c])} for c in CATEGORIES],
        "cluster": [{"cluster": cl, "module": sum(1 for m in mods if m["Cluster"] == cl), **counts(c),
                     "anteile": share(c), "handlungsdruck": pressure(c)}
                    for cl, c in sorted(by_cluster.items(), key=lambda x: -pressure(x[1]))],
        "module": modules,
        "plattform_vergleich": platform,
        "benchmark": {"ist": share(overall), "ziel_container_niveau": share(bench),
                      "beschreibung": "Legacy-Module (Core-Kern, Integration Hub, Multi-Insurer Desk) auf heutigem Median-Niveau der "
                                      "containerisierten Produkte (Statement Analytics, Partner Screening, Default Risk AI)"},
        "trend": trend,
        "kpi_rangliste": kpi_rank,
        "kpi_katalog": [{"kpi": k["KPI_ID"], "kategorie": CAT_SHORT[k["Kategorie"]], "metrik": k["Metrik"],
                         "einheit": k["Einheit"], "besser": k["Besser"], "soll": k["Sollwert"],
                         "gruen": k["Schwelle_Gruen"], "gelb": k["Schwelle_Gelb"], "tool": k["Messmethode_Tool"]}
                        for k in kpis],
        "security": security,
        "verlauf": verlauf,
        "roadmap": {**ROADMAP, "zielpfad": zielpfad},
        "budget": budget_model.as_dict(),
        "wellen": {w: [m["id"] for m in modules if m["welle"] == w] for w in WELLE_ORDER},
    }
    for p in (OUT, WEB_OUT):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(result, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(f"geschrieben: {OUT.relative_to(ROOT)} und {WEB_OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
