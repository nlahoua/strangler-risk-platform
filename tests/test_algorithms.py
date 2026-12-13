import importlib.util
import math
import sys
from pathlib import Path

import pytest

PRODUCTS = Path(__file__).parent.parent / "products"


def _load(relpath: str):
    path = PRODUCTS / relpath
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[path.stem] = module
    spec.loader.exec_module(module)
    return module


# ---------------------------------------------------------------------------
# Engine 1: Basel III IRB Vasicek + Antithetic Gaussian Copula MC + PSI
# ---------------------------------------------------------------------------

def test_default_scoring_normal_cdf_and_acklam_inv_round_trip():
    m = _load("default-scoring/predict_default.py")
    for p in (1e-4, 1e-3, 0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99, 0.999, 0.9999):
        x = m.norm_inv(p)
        assert m.norm_cdf(x) == pytest.approx(p, abs=1e-9)


def test_default_scoring_vasicek_monotonicity_and_mc_variance_reduction():
    m = _load("default-scoring/predict_default.py")
    rc = m.risk_capital(confidence=0.999, scenarios=10_000, lgd=0.45, maturity_years=2.5)

    # Exact reference parity with DefaultScoringServiceTest
    assert rc["vasicek"]["total_ead"] == 16_000_000.0
    assert rc["vasicek"]["portfolio_el"] == pytest.approx(1_607_215.5, abs=1e-9)
    assert rc["vasicek"]["vasicek_ul"] == pytest.approx(1_801_406.6844655103, abs=1e-9)
    assert rc["vasicek"]["rwa"] == pytest.approx(rc["vasicek"]["vasicek_ul"] * 12.5, abs=1e-9)

    # Monotonicity in confidence, LGD, and maturity
    rc_high_conf = m.risk_capital(confidence=0.9995, scenarios=2000, lgd=0.45, maturity_years=2.5)
    assert rc_high_conf["vasicek"]["vasicek_ul"] > rc["vasicek"]["vasicek_ul"]
    rc_high_lgd = m.risk_capital(confidence=0.999, scenarios=2000, lgd=0.60, maturity_years=2.5)
    assert rc_high_lgd["vasicek"]["vasicek_ul"] > rc["vasicek"]["vasicek_ul"]
    rc_long_mat = m.risk_capital(confidence=0.999, scenarios=2000, lgd=0.45, maturity_years=4.0)
    assert rc_long_mat["vasicek"]["vasicek_ul"] > rc["vasicek"]["vasicek_ul"]

    # Antithetic MC invariants & variance reduction
    anti = rc["antithetic_mc"]
    crude = rc["crude_mc"]
    assert anti["es_confidence"] >= anti["var_confidence"] >= anti["var99"]
    assert anti["standard_error"] < crude["standard_error"]
    assert anti["variance_reduction_ratio"] > 1.0
    assert anti["variance_reduction_ratio"] == pytest.approx(1.772578739846765, abs=1e-9)

    # PSI & validation metrics
    stab = rc["stability"]
    assert stab["psi"] == pytest.approx(0.5493061443340549, abs=1e-9)
    assert stab["psi_status"] == "SIGNIFICANT_SHIFT"
    assert 0.0 <= stab["brier_score"] <= 0.25
    assert 0.5 < stab["auroc"] <= 1.0
    assert 0.0 < stab["ks_statistic"] <= 1.0


# ---------------------------------------------------------------------------
# Engine 2: Partner Screening Advanced (OSA DL, JW, Token-Set, Kölner Phonetik)
# ---------------------------------------------------------------------------

def test_partner_compliance_cologne_phonetics_and_hybrid_matching():
    m = _load("partner-compliance/screening.py")

    # Classic Postel (1969) Kölner Phonetik equivalence classes
    assert m.cologne_phonetic("Maier") == "67"
    assert m.cologne_phonetic("Meyer") == "67"
    assert m.cologne_phonetic("Mayr") == "67"
    assert m.cologne_phonetic("Schmidt") == "862"
    assert m.cologne_phonetic("Schmitt") == "862"
    assert m.cologne_phonetic("Müller") == "657"
    assert m.cologne_phonetic("Miller") == "657"

    # OSA Damerau-Levenshtein transposition cost = 1
    assert m.damerau_levenshtein_osa("ab", "ba") == 1
    assert m.damerau_levenshtein_similarity("abcd", "abdc") == 0.75

    # Token-set order invariance catches name-reversal evasion
    adv = m.screen_advanced(m.Entity("Mustermann Max", "DE"))
    assert adv["matched"] is True
    assert adv["status"] == "HIT"
    assert adv["best_match"]["entry"] == "Max Mustermann"
    assert adv["metrics"]["token_set"] == 1.0
    assert adv["metrics"]["phonetic_score"] == 1.0
    assert adv["metrics"]["hybrid_score"] == pytest.approx(0.8995535714285715, abs=1e-9)
    assert len(adv["candidates"]) == 3


# ---------------------------------------------------------------------------
# Engine 3: Altman Z''-Score & Exact Counterfactual Equity Injection
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("equity,assets,ebit,interest,ca,cl,re,expected_zone", [
    (350_000, 6_900_000, -180_000, 340_000, 2_400_000, 3_300_000, None, "DISTRESS"),
    (1_500_000, 10_000_000, 400_000, 150_000, 3_000_000, 2_000_000, None, "GREY"),
    (9_600_000, 22_000_000, 3_100_000, 280_000, 11_500_000, 5_200_000, None, "SAFE"),
    (0.0, 5_000_000, -500_000, 200_000, 1_000_000, 2_500_000, -200_000, "DISTRESS"),
])
def test_statement_analytics_altman_z_counterfactual_exactness(equity, assets, ebit, interest, ca, cl, re, expected_zone):
    m = _load("statement-analytics/balance_analysis.py")
    res = m.altman_z(equity, assets, ebit, interest, ca, cl, re)
    assert res["zone"] == expected_zone
    expected_pd = 1.0 / (1.0 + math.exp(res["z_score"] - 3.25))
    assert res["implied_pd_1y"] == pytest.approx(expected_pd, abs=1e-12)

    de = res["counterfactual_equity_injection"]
    assert de >= 0.0
    if expected_zone == "SAFE":
        assert de == 0.0
    else:
        assert res["z_score_after_injection"] == pytest.approx(5.85, abs=1e-9)
        re_used = res["retained_earnings"]
        re_eval = m.altman_z(equity + de, assets + de, ebit, interest, ca + de, cl, re_used)
        assert re_eval["z_score"] == pytest.approx(5.85, abs=1e-9)


# ---------------------------------------------------------------------------
# Engine 4: Convex Quadratic Syndicate Optimization (80-iter KKT Bisection)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("total_limit,free,risk_aversion", [
    (1_000_000.0, [8_000_000.0, 3_500_000.0, 2_500_000.0], 50.0),
    (5_000_000.0, [8_000_000.0, 3_500_000.0, 2_500_000.0], 10.0),
    (5_000_000.0, [8_000_000.0, 3_500_000.0, 2_500_000.0], 250.0),
    (20_000_000.0, [8_000_000.0, 3_500_000.0, 2_500_000.0], 50.0),
    (1_000_000.0, [1_450_000.0, 0.0, 0.0], 50.0),
])
def test_syndicate_desk_kkt_optimality_and_invariants(total_limit, free, risk_aversion):
    m = _load("syndicate-desk/multi_insurer.py")
    opt = m.optimize(total_limit, free=free, risk_aversion=risk_aversion)
    assert opt["kkt_residual"] < 1e-10
    shares = [r["optimized_share"] for r in opt["shares"]]
    bounds = [r["upper_bound"] for r in opt["shares"]]
    assert sum(shares) == pytest.approx(opt["covered"], abs=1e-9)
    assert opt["covered"] + opt["uncovered"] == pytest.approx(total_limit, abs=1e-9)
    for x, u in zip(shares, bounds):
        assert -1e-12 <= x <= u + 1e-12
    assert opt["optimized_effective_insurers"] == pytest.approx(1.0 / opt["optimized_hhi"], abs=1e-9)
