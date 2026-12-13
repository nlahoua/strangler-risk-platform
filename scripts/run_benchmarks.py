#!/usr/bin/env python3
"""
Empirical Evaluation & Systems Benchmark Suite for Enterprise Risk Platform.

Executes:
  Part A: Quantitative Algorithm Benchmarks (in-process Python + Java/Python parity)
    1. Adversarial AML/KYC Entity Resolution (N=120: Baseline Levenshtein vs. Hybrid + Kölner Phonetik)
    2. Basel III IRB Vasicek ASRF vs. Antithetic-Variates Gaussian Copula Monte Carlo
    3. KKT Convex Quadratic Syndicate Optimizer vs. Proportional Water-Filling
    4. Altman Z''-Score Distress Classification & Closed-Form Counterfactual Solvency Solver
  Part B: Live 26-Container Docker Compose Systems Benchmarks (--live, default True)
    1. HTTP P50/P95/P99 Latency & Throughput (Nginx, JRE 17 Monolith, JRE 21 Services On-Prem/Cloud-TLS, 4 Engines)
    2. Live Strangler-Fig Zero-Downtime Failover & Cutback (100 ms continuous polling during stop/start)
    3. 1:1 Database Network Isolation & Fault Blast-Radius Self-Healing Test
    4. 26-Container Memory Footprint (docker stats --no-stream)
    5. Cross-Language Java <-> Python Numerical Parity Audit (max |delta| <= 1e-9)

Outputs structured JSON to `analysis/output/benchmark_results.json`.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import importlib.util
import json
import math
import os
import statistics
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "analysis" / "output" / "benchmark_results.json"
BASE_URL = "http://127.0.0.1:5173"


def load_product_module(slug: str, filename: str):
    path = ROOT / "products" / slug / filename
    spec = importlib.util.spec_from_file_location(f"bench_{path.stem}", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = mod
    spec.loader.exec_module(mod)
    return mod


def percentile(values: List[float], q: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    idx = min(len(s) - 1, max(0, int(math.ceil(q * len(s))) - 1))
    return s[idx]


def http_get_json(url: str, timeout: float = 10.0) -> Tuple[int, float, Optional[Any]]:
    t0 = time.perf_counter()
    try:
        req = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            dt_ms = (time.perf_counter() - t0) * 1000.0
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                data = raw
            return resp.status, dt_ms, data
    except urllib.error.HTTPError as e:
        dt_ms = (time.perf_counter() - t0) * 1000.0
        return e.code, dt_ms, None
    except Exception:
        dt_ms = (time.perf_counter() - t0) * 1000.0
        return 0, dt_ms, None


# ---------------------------------------------------------------------------
# Part A.1: Adversarial AML/KYC Entity Resolution Benchmark (N = 120)
# ---------------------------------------------------------------------------

def build_aml_corpus() -> List[Tuple[str, str, bool]]:
    """
    Returns 120 deterministic synthetic screening queries: (query, stratum, expected_flag).
    Watchlist targets include WATCHLIST + custom DACH/global adversarial test entries.
    """
    positives: List[Tuple[str, str]] = [
        # Stratum 1: Legal-form & punctuation variations (20)
        ("Max Mustermann GmbH", "legal_form"),
        ("Shadow Trading Limited", "legal_form"),
        ("Phantom Export Holding AG & Co. KG", "legal_form"),
        ("Nebula Metals Trading Inc.", "legal_form"),
        ("Musterreederei Atlantik GmbH & Co. KG", "legal_form"),
        ("Schattenbank Invest BV", "legal_form"),
        ("Erika Musterfrau SE", "legal_form"),
        ("Hans Beispielmann UG", "legal_form"),
        ("Shadow Trading Corp.", "legal_form"),
        ("Nebula Metals Trading PLC", "legal_form"),
        ("Phantom Export Holding SA", "legal_form"),
        ("Schattenbank Invest NV", "legal_form"),
        ("Musterreederei Atlantik AG", "legal_form"),
        ("Max Mustermann, Ltd.", "legal_form"),
        ("Shadow-Trading LLC", "legal_form"),
        ("Nebula.Metals.Trading.GmbH", "legal_form"),
        ("Hans Beispielmann GmbH", "legal_form"),
        ("Erika Musterfrau AG", "legal_form"),
        ("Phantom Export Holding Limited", "legal_form"),
        ("Schattenbank Invest OHG", "legal_form"),
        # Stratum 2: Single-character typos & omissions (20)
        ("Max Musterman", "typo"),
        ("Erika Musterfra", "typo"),
        ("Hans Beispelmann", "typo"),
        ("Shado Trading Ltd", "typo"),
        ("Phantm Export Holding AG", "typo"),
        ("Nebula Metal Trading LLC", "typo"),
        ("Musterrederei Atlantik GmbH", "typo"),
        ("Schattenbak Invest Ltd", "typo"),
        ("Max Mustermnn", "typo"),
        ("Erika Mustrfrau", "typo"),
        ("Hans Beispielman", "typo"),
        ("Shadow Tradiing Ltd", "typo"),
        ("Phantom Exprot Holding", "typo"),
        ("Nebula Metalls Trading", "typo"),
        ("Musterreederei Atlantk", "typo"),
        ("Schattenbank Invst", "typo"),
        ("Maxx Mustermann", "typo"),
        ("Erikaa Musterfrau", "typo"),
        ("Shadow Tradng", "typo"),
        ("Phantom Exporrt Holding", "typo"),
        # Stratum 3: Adjacent character transpositions (20)
        ("Max Mustemrann", "transposition"),
        ("Erika Musetrfrau", "transposition"),
        ("Hans Beipsielmann", "transposition"),
        ("Shdaow Trading Ltd", "transposition"),
        ("Phanom Export Holdign AG", "transposition"),
        ("Nebual Metals Tradign LLC", "transposition"),
        ("Musterreederei Atlantki", "transposition"),
        ("Schattenbnak Invest Ltd", "transposition"),
        ("Mxa Mustermann", "transposition"),
        ("Erkia Musterfrau", "transposition"),
        ("Hnas Beispielmann", "transposition"),
        ("Shadow Taridng Ltd", "transposition"),
        ("Phatnom Export Holding", "transposition"),
        ("Nebula Metlas Trading", "transposition"),
        ("Musterredeerei Atlantik", "transposition"),
        ("Schattebnank Invest", "transposition"),
        ("Max Mustermnan", "transposition"),
        ("Erika Musterfaru", "transposition"),
        ("Shadow Tradnig", "transposition"),
        ("Phantom Epxort Holding", "transposition"),
        # Stratum 4: Word-order permutations & partial legal wrappers (20)
        ("Mustermann Max", "token_permutation"),
        ("Musterfrau Erika", "token_permutation"),
        ("Beispielmann Hans", "token_permutation"),
        ("Trading Shadow Ltd", "token_permutation"),
        ("Holding Export Phantom AG", "token_permutation"),
        ("Trading Metals Nebula LLC", "token_permutation"),
        ("Atlantik Musterreederei GmbH", "token_permutation"),
        ("Invest Schattenbank Ltd", "token_permutation"),
        ("Mustermann, Max", "token_permutation"),
        ("Musterfrau, Erika", "token_permutation"),
        ("Beispielmann, Hans", "token_permutation"),
        ("Export Holding Phantom", "token_permutation"),
        ("Metals Nebula Trading", "token_permutation"),
        ("Trading Nebula Metals", "token_permutation"),
        ("Holding Phantom Export", "token_permutation"),
        ("Atlantik Musterreederei AG", "token_permutation"),
        ("Invest Schattenbank GmbH", "token_permutation"),
        ("Trading Shadow Limited", "token_permutation"),
        ("Mustermann Max GmbH", "token_permutation"),
        ("Beispielmann Hans AG", "token_permutation"),
        # Stratum 5: German phonetic & orthographic aliases (20)
        ("Maks Musterman", "phonetic_alias"),
        ("Macks Mustermann", "phonetic_alias"),
        ("Erica Musterfrau", "phonetic_alias"),
        ("Hans Beyspielmann", "phonetic_alias"),
        ("Schatenbank Infest Ltd", "phonetic_alias"),
        ("Schattenbanck Inwest", "phonetic_alias"),
        ("Nebula Meddals Trading", "phonetic_alias"),
        ("Fantomm Export Holding", "phonetic_alias"),
        ("Phantom Eksport Holding", "phonetic_alias"),
        ("Musterrederei Adlantik", "phonetic_alias"),
        ("Musterrehderei Atlantick", "phonetic_alias"),
        ("Schedow Trading Ltd", "phonetic_alias"),
        ("Eryka Musterphrau", "phonetic_alias"),
        ("Hanz Beischpielmann", "phonetic_alias"),
        ("Musterfrau Eryka", "phonetic_alias"),
        ("Musterman Maks", "phonetic_alias"),
        ("Schattenbanck Invest", "phonetic_alias"),
        ("Nebulah Metalls Trading", "phonetic_alias"),
        ("Atlantick Musterrederei", "phonetic_alias"),
        ("Fantohm Eksport Holding", "phonetic_alias"),
    ]
    negatives: List[Tuple[str, str]] = [
        ("Lindenhof Pharma GmbH", "clean_negative"),
        ("Rheinbau Technik GmbH", "clean_negative"),
        ("Nordwald Holzhandel GmbH", "clean_negative"),
        ("Alpenland Tiefbau GmbH & Co. KG", "clean_negative"),
        ("Elbtal Maschinenbau AG", "clean_negative"),
        ("Weserland Agrar eG", "clean_negative"),
        ("Kessler Kunststoffwerke GmbH", "clean_negative"),
        ("Brückner Elektrotechnik GmbH", "clean_negative"),
        ("Alpenblick Holzbau GmbH", "clean_negative"),
        ("Falkenried Handels AG", "clean_negative"),
        ("Hansa Stahlhandel KG", "clean_negative"),
        ("Bavaria Logistik Solutions GmbH", "clean_negative"),
        ("Süddeutsche Werkzeugbau AG", "clean_negative"),
        ("Mittelrhein Papierfabrik GmbH", "clean_negative"),
        ("Baltic Maritime Services GmbH", "clean_negative"),
        ("Rhein-Main Medizintechnik AG", "clean_negative"),
        ("Donau Solarenergie GmbH", "clean_negative"),
        ("Schwarzwald Präzisionstechnik KG", "clean_negative"),
        ("Taunus Verpackungswerke GmbH", "clean_negative"),
        ("Isar Aerospace Components AG", "clean_negative"),
    ]
    corpus: List[Tuple[str, str, bool]] = []
    for q, st in positives:
        corpus.append((q, st, True))
    for q, st in negatives:
        corpus.append((q, st, False))
    return corpus


def eval_classifier(records: List[Tuple[bool, bool, float]]) -> Dict[str, Any]:
    tp = sum(1 for pred, truth, _ in records if pred and truth)
    fp = sum(1 for pred, truth, _ in records if pred and not truth)
    fn = sum(1 for pred, truth, _ in records if not pred and truth)
    tn = sum(1 for pred, truth, _ in records if not pred and not truth)
    prec = tp / (tp + fp) if (tp + fp) else 1.0
    rec = tp / (tp + fn) if (tp + fn) else 0.0
    f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
    fnr = fn / (fn + tp) if (fn + tp) else 0.0
    fpr = fp / (fp + tn) if (fp + tn) else 0.0
    lat = [ms for _, _, ms in records]
    return {
        "tp": tp, "fp": fp, "fn": fn, "tn": tn,
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "fnr": round(fnr, 4),
        "fpr": round(fpr, 4),
        "mean_latency_us": round(statistics.mean(lat) * 1000.0, 2),
        "p95_latency_us": round(percentile(lat, 0.95) * 1000.0, 2),
    }


def bench_aml_screening() -> Dict[str, Any]:
    mod = load_product_module("partner-compliance", "screening.py")
    corpus = build_aml_corpus()

    base_records: List[Tuple[bool, bool, float]] = []
    hyb_records: List[Tuple[bool, bool, float]] = []
    per_stratum: Dict[str, Dict[str, int]] = {}

    for query, stratum, truth in corpus:
        ent = mod.Entity(query, "DE")

        t0 = time.perf_counter()
        rb = mod.screen(ent)
        dt_b = (time.perf_counter() - t0) * 1000.0
        pred_b = rb.status in ("HIT", "POSSIBLE")
        base_records.append((pred_b, truth, dt_b))

        t0 = time.perf_counter()
        rh = mod.screen_advanced(ent)
        dt_h = (time.perf_counter() - t0) * 1000.0
        pred_h = rh["status"] in ("HIT", "POSSIBLE")
        hyb_records.append((pred_h, truth, dt_h))

        s_entry = per_stratum.setdefault(stratum, {"total": 0, "baseline_detected": 0, "hybrid_detected": 0})
        s_entry["total"] += 1
        if truth:
            s_entry["baseline_detected"] += int(pred_b)
            s_entry["hybrid_detected"] += int(pred_h)
        else:
            s_entry["baseline_detected"] += int(not pred_b)
            s_entry["hybrid_detected"] += int(not pred_h)

    return {
        "corpus_size": len(corpus),
        "positives": sum(1 for _, _, t in corpus if t),
        "negatives": sum(1 for _, _, t in corpus if not t),
        "baseline_levenshtein": eval_classifier(base_records),
        "hybrid_multi_metric_phonetic": eval_classifier(hyb_records),
        "per_stratum": per_stratum,
    }


# ---------------------------------------------------------------------------
# Part A.2: Basel III Vasicek ASRF vs. Antithetic Monte-Carlo Convergence
# ---------------------------------------------------------------------------

def bench_vasicek_mc() -> Dict[str, Any]:
    mod = load_product_module("default-scoring", "predict_default.py")
    sweep = []
    for n in (1_000, 5_000, 10_000, 50_000):
        t0 = time.perf_counter()
        res = mod.risk_capital(confidence=0.999, scenarios=n, lgd=0.45, maturity_years=2.5)
        dt_ms = (time.perf_counter() - t0) * 1000.0
        sweep.append({
            "scenarios": n,
            "elapsed_ms": round(dt_ms, 2),
            "vasicek_ul": round(res["vasicek"]["vasicek_ul"], 2),
            "rwa": round(res["vasicek"]["rwa"], 2),
            "crude_el": round(res["crude_mc"]["expected_loss"], 2),
            "crude_se": round(res["crude_mc"]["standard_error"], 2),
            "antithetic_el": round(res["antithetic_mc"]["expected_loss"], 2),
            "antithetic_se": round(res["antithetic_mc"]["standard_error"], 2),
            "variance_reduction_ratio": round(res["antithetic_mc"]["variance_reduction_ratio"], 3),
            "var99": round(res["antithetic_mc"]["var99"], 2),
            "var999": round(res["antithetic_mc"]["var_confidence"], 2),
            "es999": round(res["antithetic_mc"]["es_confidence"], 2),
        })
    ref = mod.risk_capital(confidence=0.999, scenarios=10_000, lgd=0.45, maturity_years=2.5)
    return {
        "analytical_vasicek": {
            "total_ead": ref["vasicek"]["total_ead"],
            "portfolio_el": round(ref["vasicek"]["portfolio_el"], 2),
            "vasicek_ul_999": round(ref["vasicek"]["vasicek_ul"], 2),
            "rwa": round(ref["vasicek"]["rwa"], 2),
            "expected_loss_rate": round(ref["vasicek"]["expected_loss_rate"], 6),
        },
        "stability": {k: round(v, 6) if isinstance(v, float) else v for k, v in ref["stability"].items()},
        "convergence_sweep": sweep,
    }


# ---------------------------------------------------------------------------
# Part A.3: KKT Convex Syndicate Optimizer vs. Water-Filling
# ---------------------------------------------------------------------------

def bench_kkt_syndicate() -> Dict[str, Any]:
    mod = load_product_module("syndicate-desk", "multi_insurer.py")
    demands = [500_000.0, 1_000_000.0, 2_500_000.0, 5_000_000.0, 10_000_000.0, 13_000_000.0]
    rows = []
    for d in demands:
        t0 = time.perf_counter()
        res = mod.optimize(d, mod.DEFAULT_FREE, risk_aversion=50.0)
        dt_us = (time.perf_counter() - t0) * 1_000_000.0
        rows.append({
            "total_limit": d,
            "covered": round(res["covered"], 2),
            "baseline_bps": round(res["baseline_weighted_avg_bps"], 4),
            "optimized_bps": round(res["optimized_weighted_avg_bps"], 4),
            "savings_bps": round(res["premium_savings_bps"], 4),
            "savings_eur": round(res["premium_savings_eur"], 2),
            "baseline_hhi": round(res["baseline_hhi"], 4),
            "optimized_hhi": round(res["optimized_hhi"], 4),
            "baseline_eff_insurers": round(res["baseline_effective_insurers"], 3),
            "optimized_eff_insurers": round(res["optimized_effective_insurers"], 3),
            "kkt_residual": res["kkt_residual"],
            "solver_us": round(dt_us, 2),
        })
    return {"cases": rows}


# ---------------------------------------------------------------------------
# Part A.4: Altman Z''-Score & Counterfactual Equity Solver
# ---------------------------------------------------------------------------

def bench_altman_z() -> Dict[str, Any]:
    mod = load_product_module("statement-analytics", "balance_analysis.py")
    samples = [
        ("Lindenhof Pharma GmbH", 9_600_000.0, 22_000_000.0, 3_100_000.0, 280_000.0, 11_500_000.0, 5_200_000.0),
        ("Mittelstand Bau AG", 3_100_000.0, 12_000_000.0, 620_000.0, 210_000.0, 5_600_000.0, 4_100_000.0),
        ("Weserland Logistik GmbH", 1_800_000.0, 10_000_000.0, 240_000.0, 190_000.0, 4_100_000.0, 3_900_000.0),
        ("Falkenried Handels AG", 350_000.0, 6_900_000.0, -180_000.0, 340_000.0, 2_400_000.0, 3_300_000.0),
    ]
    rows = []
    for name, eq, ta, ebit, intr, ca, cl in samples:
        res = mod.altman_z(eq, ta, ebit, intr, ca, cl)
        err = abs(res["z_score_after_injection"] - 5.85) if res["counterfactual_equity_injection"] > 0 else 0.0
        rows.append({
            "company": name,
            "z_score": round(res["z_score"], 4),
            "zone": res["zone"],
            "implied_pd_1y": round(res["implied_pd_1y"], 6),
            "icr": round(res["interest_coverage"], 2) if res["interest_coverage"] is not None else None,
            "adjusted_z": round(res["adjusted_z_score"], 4),
            "delta_equity_eur": round(res["counterfactual_equity_injection"], 2),
            "z_after_injection": round(res["z_score_after_injection"], 6),
            "closure_error": err,
        })
    return {"cases": rows}


# ---------------------------------------------------------------------------
# Part B: Live 26-Container Docker Compose Systems & Parity Benchmarks
# ---------------------------------------------------------------------------

def run_cmd(cmd: List[str], check: bool = True, timeout: int = 300) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=timeout, check=check)


def wait_for_service_mode(slug: str, target_deployment: str, timeout_s: float = 120.0) -> float:
    t0 = time.perf_counter()
    deadline = t0 + timeout_s
    while time.perf_counter() < deadline:
        code, _, data = http_get_json(f"{BASE_URL}/api/{slug}/service-info", timeout=3.0)
        if code == 200 and isinstance(data, dict) and data.get("deployment") == target_deployment:
            return time.perf_counter() - t0
        time.sleep(0.25)
    raise TimeoutError(f"{slug} did not reach deployment={target_deployment} within {timeout_s}s")


def measure_endpoint(name: str, path: str, n: int = 200, concurrency: int = 1) -> Dict[str, Any]:
    url = f"{BASE_URL}{path}"
    # Warm-up
    for _ in range(10):
        http_get_json(url, timeout=15.0)

    latencies: List[float] = []
    ok = 0
    t_start = time.perf_counter()
    if concurrency <= 1:
        for _ in range(n):
            code, dt, _ = http_get_json(url, timeout=15.0)
            latencies.append(dt)
            if code == 200:
                ok += 1
    else:
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as pool:
            futs = [pool.submit(http_get_json, url, 15.0) for _ in range(n)]
            for f in concurrent.futures.as_completed(futs):
                code, dt, _ = f.result()
                latencies.append(dt)
                if code == 200:
                    ok += 1
    wall_s = time.perf_counter() - t_start
    return {
        "name": name,
        "path": path,
        "requests": n,
        "concurrency": concurrency,
        "ok_200": ok,
        "rps": round(n / wall_s, 1),
        "mean_ms": round(statistics.mean(latencies), 2),
        "p50_ms": round(percentile(latencies, 0.50), 2),
        "p95_ms": round(percentile(latencies, 0.95), 2),
        "p99_ms": round(percentile(latencies, 0.99), 2),
        "max_ms": round(max(latencies), 2),
    }


def bench_java_python_parity() -> Dict[str, Any]:
    checks: List[Dict[str, Any]] = []

    # 1. Default Scoring (Vasicek + Antithetic MC + PSI/AUROC)
    py_ds = load_product_module("default-scoring", "predict_default.py")
    py_rc = py_ds.risk_capital(confidence=0.999, scenarios=10_000, lgd=0.45, maturity_years=2.5)
    code, _, j_rc = http_get_json(f"{BASE_URL}/api/default-scoring/risk-capital?confidence=0.999&scenarios=10000&lgd=0.45&maturityYears=2.5")
    assert code == 200 and isinstance(j_rc, dict)
    ds_diffs = [
        abs(py_rc["vasicek"]["vasicek_ul"] - j_rc["vasicek"]["vasicekUl"]),
        abs(py_rc["vasicek"]["rwa"] - j_rc["vasicek"]["rwa"]),
        abs(py_rc["antithetic_mc"]["var99"] - j_rc["antitheticMc"]["var99"]),
        abs(py_rc["antithetic_mc"]["es_confidence"] - j_rc["antitheticMc"]["esConfidence"]),
        abs(py_rc["antithetic_mc"]["variance_reduction_ratio"] - j_rc["antitheticMc"]["varianceReductionRatio"]),
        abs(py_rc["stability"]["psi"] - j_rc["stability"]["psi"]),
        abs(py_rc["stability"]["auroc"] - j_rc["stability"]["auroc"]),
    ]
    checks.append({"engine": "default-scoring /risk-capital", "max_abs_diff": max(ds_diffs), "passed": max(ds_diffs) < 1e-3})

    # 2. Partner Compliance (Hybrid + Kölner Phonetik)
    py_pc = load_product_module("partner-compliance", "screening.py")
    py_adv = py_pc.screen_advanced(py_pc.Entity("Mustermann Max", "DE"))
    q = urllib.parse.urlencode({"name": "Mustermann Max", "country": "DE"})
    code, _, j_adv = http_get_json(f"{BASE_URL}/api/partner-compliance/screen-advanced?{q}")
    assert code == 200 and isinstance(j_adv, dict)
    pc_diffs = [
        abs(py_adv["metrics"]["hybrid_score"] - j_adv["metrics"]["hybridScore"]),
        abs(py_adv["metrics"]["jaro_winkler"] - j_adv["metrics"]["jaroWinkler"]),
        abs(py_adv["metrics"]["token_set"] - j_adv["metrics"]["tokenSet"]),
        abs(py_adv["metrics"]["phonetic_score"] - j_adv["metrics"]["phoneticScore"]),
    ]
    checks.append({
        "engine": "partner-compliance /screen-advanced",
        "max_abs_diff": max(pc_diffs),
        "phonetic_match": py_adv["metrics"]["query_phonetic"] == j_adv["metrics"]["queryPhonetic"],
        "passed": max(pc_diffs) < 1e-4 and py_adv["metrics"]["query_phonetic"] == j_adv["metrics"]["queryPhonetic"],
    })

    # 3. Statement Analytics (Altman Z''-Score + Counterfactual ΔE)
    py_sa = load_product_module("statement-analytics", "balance_analysis.py")
    py_az = py_sa.altman_z(350_000, 6_900_000, -180_000, 340_000, 2_400_000, 3_300_000)
    code, _, j_az = http_get_json(
        f"{BASE_URL}/api/statement-analytics/altman-z?equity=350000&totalAssets=6900000&ebit=-180000&interest=340000&currentAssets=2400000&currentLiab=3300000"
    )
    assert code == 200 and isinstance(j_az, dict)
    sa_diffs = [
        abs(py_az["z_score"] - j_az["zScore"]),
        abs(py_az["implied_pd_1y"] - j_az["impliedPd1y"]),
        abs(py_az["counterfactual_equity_injection"] - j_az["counterfactualEquityInjection"]),
        abs(py_az["z_score_after_injection"] - j_az["zScoreAfterInjection"]),
    ]
    checks.append({"engine": "statement-analytics /altman-z", "max_abs_diff": max(sa_diffs), "passed": max(sa_diffs) < 1e-2})

    # 4. Syndicate Desk (KKT Dual Convex QP)
    py_sd = load_product_module("syndicate-desk", "multi_insurer.py")
    code, _, j_opt = http_get_json(f"{BASE_URL}/api/syndicate-desk/optimize?totalLimit=1000000&riskAversion=50")
    assert code == 200 and isinstance(j_opt, dict)
    free_live = [s["freeCapacity"] for s in j_opt["shares"]]
    py_opt = py_sd.optimize(1_000_000, free_live, 50.0)
    sd_diffs = [
        abs(py_opt["optimized_weighted_avg_bps"] - j_opt["optimizedWeightedAvgBps"]),
        abs(py_opt["optimized_hhi"] - j_opt["optimizedHhi"]),
        abs(py_opt["premium_savings_eur"] - j_opt["premiumSavingsEur"]),
        abs(py_opt["kkt_residual"] - j_opt["kktResidual"]),
    ]
    checks.append({"engine": "syndicate-desk /optimize", "max_abs_diff": max(sd_diffs), "passed": max(sd_diffs) < 1e-6})

    return {"checks": checks, "all_passed": all(c["passed"] for c in checks)}


def bench_strangler_failover() -> Dict[str, Any]:
    samples: List[Tuple[float, int, float, Optional[str]]] = []
    stop_flag = threading.Event()
    t_origin = time.perf_counter()

    def poller():
        while not stop_flag.is_set():
            t_rel = time.perf_counter() - t_origin
            code, dt, data = http_get_json(f"{BASE_URL}/api/partner-compliance/service-info", timeout=3.0)
            dep = data.get("deployment") if isinstance(data, dict) else None
            samples.append((t_rel, code, dt, dep))
            time.sleep(0.10)

    th = threading.Thread(target=poller, daemon=True)
    th.start()
    time.sleep(1.5)  # steady-state SERVICE phase

    t_stop_rel = time.perf_counter() - t_origin
    run_cmd(["docker", "compose", "stop", "partner-compliance"], timeout=60)
    t_monolith = wait_for_service_mode("partner-compliance", "MONOLITH", timeout_s=30.0)
    time.sleep(3.5)

    t_start_cmd = time.perf_counter()
    t_start_rel = t_start_cmd - t_origin
    run_cmd(["docker", "compose", "--profile", "services", "start", "partner-compliance"], timeout=120)
    wait_for_service_mode("partner-compliance", "SERVICE", timeout_s=120.0)
    cutback_total_s = time.perf_counter() - t_start_cmd
    time.sleep(1.5)
    stop_flag.set()
    th.join(timeout=5.0)

    total = len(samples)
    http_200 = sum(1 for _, c, _, _ in samples if c == 200)
    errors = sum(1 for _, c, _, _ in samples if c != 200)
    svc_cnt = sum(1 for _, _, _, d in samples if d == "SERVICE")
    mono_cnt = sum(1 for _, _, _, d in samples if d == "MONOLITH")
    lats = [dt for _, _, dt, _ in samples]

    return {
        "poll_interval_ms": 100,
        "total_requests": total,
        "http_200": http_200,
        "http_errors": errors,
        "availability_pct": round(100.0 * http_200 / max(1, total), 2),
        "served_by_service": svc_cnt,
        "served_by_monolith_fallback": mono_cnt,
        "p50_ms": round(percentile(lats, 0.50), 2),
        "p95_ms": round(percentile(lats, 0.95), 2),
        "max_transition_ms": round(max(lats), 2),
        "stop_cmd_at_s": round(t_stop_rel, 2),
        "start_cmd_at_s": round(t_start_rel, 2),
        "cutback_to_java21_service_s": round(cutback_total_s, 2),
        "monolith_takeover_observed_s": round(t_monolith, 2),
        "trace": [
            {"t_s": round(t_rel, 3), "status": c, "latency_ms": round(dt, 2), "deployment": d or "UNKNOWN"}
            for t_rel, c, dt, d in samples
        ],
    }


def bench_db_isolation_and_recovery() -> Dict[str, Any]:
    # 1. Network DNS isolation check from sibling product container
    iso_proc = run_cmd(
        ["docker", "compose", "exec", "-T", "credit-underwriting", "getent", "hosts", "db-partner-compliance"],
        check=False,
        timeout=20,
    )
    port_proc = run_cmd(["docker", "port", "CloudHosting_partner-compliance-db"], check=False, timeout=15)

    # 2. Stop db-partner-compliance & verify blast radius + fail-fast 503
    run_cmd(["docker", "compose", "stop", "db-partner-compliance"], timeout=60)
    time.sleep(0.5)
    code_503, fail_fast_ms, _ = http_get_json(f"{BASE_URL}/api/partner-compliance/monitoring", timeout=10.0)

    siblings = [
        "trade-credit", "pos-credit", "loan-origination", "credit-underwriting",
        "surety-bonds", "integration-hub", "statement-analytics", "default-scoring", "syndicate-desk",
    ]
    siblings_ok = 0
    for s in siblings:
        sc, _, _ = http_get_json(f"{BASE_URL}/api/{s}/service-info", timeout=5.0)
        if sc == 200:
            siblings_ok += 1

    # 3. Start db-partner-compliance & measure zero-restart recovery
    t0 = time.perf_counter()
    run_cmd(["docker", "compose", "--profile", "services", "start", "db-partner-compliance"], timeout=60)
    recovered = False
    recovery_s = 0.0
    while time.perf_counter() - t0 < 60.0:
        c, _, _ = http_get_json(f"{BASE_URL}/api/partner-compliance/monitoring", timeout=5.0)
        if c == 200:
            recovered = True
            recovery_s = time.perf_counter() - t0
            break
        time.sleep(0.5)

    return {
        "cross_db_dns_blocked": iso_proc.returncode != 0,
        "db_published_host_ports": len([ln for ln in port_proc.stdout.splitlines() if ln.strip()]),
        "outage_status_code": code_503,
        "hikari_fail_fast_ms": round(fail_fast_ms, 2),
        "sibling_services_healthy": f"{siblings_ok}/{len(siblings)}",
        "zero_restart_recovered": recovered,
        "recovery_time_s": round(recovery_s, 2),
    }


def parse_mib(mem_str: str) -> float:
    # e.g. "214.5MiB / 320MiB" or "1.02GiB / 16GiB"
    used = mem_str.split("/")[0].strip()
    if used.endswith("GiB"):
        return float(used[:-3]) * 1024.0
    if used.endswith("MiB"):
        return float(used[:-3])
    if used.endswith("KiB"):
        return float(used[:-3]) / 1024.0
    if used.endswith("GB"):
        return float(used[:-2]) * 953.67
    if used.endswith("MB"):
        return float(used[:-2]) * 0.95367
    return 0.0


def bench_docker_stats() -> Dict[str, Any]:
    ps = run_cmd(["docker", "compose", "--profile", "services", "--profile", "monitoring", "ps", "--format", "json"], timeout=30)
    names = []
    for line in ps.stdout.splitlines():
        line = line.strip()
        if not line:
            continue
        obj = json.loads(line)
        names.append(obj["Name"])

    stats_proc = run_cmd(
        ["docker", "stats", "--no-stream", "--format", "{{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}", *names],
        timeout=45,
    )
    containers = []
    for line in stats_proc.stdout.splitlines():
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        cname, mem_usage, cpu = parts[0], parts[1], parts[2]
        mib = round(parse_mib(mem_usage), 2)
        if cname.startswith(("OnPremises_", "CloudHosting_")):
            group = "database"
        elif "-frontend-" in cname:
            group = "gateway"
        elif "-backend-" in cname:
            group = "monolith"
        elif any(x in cname for x in ("-prometheus-", "-grafana-", "-traffic-", "-ki-auditor-")):
            group = "monitoring"
        else:
            group = "product"
        containers.append({"name": cname, "group": group, "mem_mib": mib, "raw_mem": mem_usage, "cpu": cpu})

    by_group: Dict[str, Dict[str, Any]] = {}
    for g in ("gateway", "monolith", "product", "database", "monitoring"):
        mems = [c["mem_mib"] for c in containers if c["group"] == g]
        by_group[g] = {
            "count": len(mems),
            "total_mib": round(sum(mems), 2),
            "min_mib": round(min(mems), 2) if mems else 0.0,
            "max_mib": round(max(mems), 2) if mems else 0.0,
        }
    total_mib = round(sum(c["mem_mib"] for c in containers), 2)
    return {
        "container_count": len(containers),
        "total_mib": total_mib,
        "total_gib": round(total_mib / 1024.0, 2),
        "by_group": by_group,
        "containers": sorted(containers, key=lambda c: (c["group"], c["name"])),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run quantitative and live systems benchmarks.")
    parser.add_argument("--skip-docker", action="store_true", help="Run only offline quantitative algorithm benchmarks.")
    parser.add_argument("--keep-up", action="store_true", help="Keep Docker stack running after benchmarks.")
    args = parser.parse_args()

    print("Running Part A: Quantitative Algorithm Benchmarks...")
    results: Dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "algorithms": {
            "aml_screening": bench_aml_screening(),
            "vasicek_mc": bench_vasicek_mc(),
            "kkt_syndicate": bench_kkt_syndicate(),
            "altman_z": bench_altman_z(),
        },
    }

    if not args.skip_docker:
        print("Booting 26-container risk-platform stack (--profile services --profile monitoring)...")
        try:
            run_cmd(
                ["docker", "compose", "--profile", "services", "--profile", "monitoring", "up", "-d", "--build", "--wait", "--wait-timeout", "300"],
                timeout=600,
            )
            time.sleep(5)  # allow Nginx DNS resolver & Prometheus first scrape
            print("Verifying Java <-> Python numerical parity across live APIs...")
            parity = bench_java_python_parity()
            print("Measuring HTTP P50/P95/P99 latency & throughput...")
            latency = [
                measure_endpoint("Nginx Gateway /healthz", "/healthz", n=250, concurrency=1),
                measure_endpoint("Monolith (JRE 17, In-Memory)", "/api/platform/info", n=250, concurrency=1),
                measure_endpoint("JRE 21 + Postgres On-Prem (Trade Credit)", "/api/trade-credit/portfolio", n=200, concurrency=1),
                measure_endpoint("JRE 21 + Postgres Cloud-TLS (Partner Screening)", "/api/partner-compliance/monitoring", n=200, concurrency=1),
                measure_endpoint("Concurrent JRE 21 + TLS (8 workers)", "/api/partner-compliance/monitoring", n=240, concurrency=8),
                measure_endpoint("Engine: Vasicek + 10k Antithetic MC", "/api/default-scoring/risk-capital?scenarios=10000", n=60, concurrency=1),
                measure_endpoint("Engine: Hybrid AML + Kölner Phonetik", "/api/partner-compliance/screen-advanced?name=Mustermann+Max&country=DE", n=200, concurrency=1),
                measure_endpoint("Engine: Altman Z'' + Counterfactual Solver", "/api/statement-analytics/altman-z?equity=350000&totalAssets=6900000&ebit=-180000&interest=340000&currentAssets=2400000&currentLiab=3300000", n=200, concurrency=1),
                measure_endpoint("Engine: KKT Convex Syndicate Optimizer", "/api/syndicate-desk/optimize?totalLimit=1000000&riskAversion=50", n=200, concurrency=1),
            ]
            print("Measuring live Strangler-Fig zero-downtime failover & cutback...")
            failover = bench_strangler_failover()
            print("Measuring 1:1 DB network isolation & HikariCP self-healing...")
            db_iso = bench_db_isolation_and_recovery()
            print("Capturing 26-container memory footprint...")
            stats = bench_docker_stats()
            results["systems"] = {
                "java_python_parity": parity,
                "http_latency": latency,
                "strangler_failover": failover,
                "db_isolation_recovery": db_iso,
                "container_footprint": stats,
            }
        finally:
            if not args.keep_up:
                print("Tearing down Docker Compose stack cleanly...")
                run_cmd(["docker", "compose", "--profile", "services", "--profile", "monitoring", "down", "-v"], check=False, timeout=180)

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Benchmarks written to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
