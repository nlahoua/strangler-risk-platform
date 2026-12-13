import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import pytest

PRODUCTS = Path(__file__).parent.parent / "products"


def _scripts():
    return sorted(PRODUCTS.glob("*/**/*.py"))


def _load(relpath: str):
    """Loads a mockup module (folder names with a hyphen are not a Python package)."""
    path = PRODUCTS / relpath
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[path.stem] = module  # dataclasses need the module in sys.modules
    spec.loader.exec_module(module)
    return module


def test_all_mockups_run():
    for script in _scripts():
        env = {**os.environ, "PYTHONUTF8": "1"}  # same output encoding on Windows and Linux
        r = subprocess.run([sys.executable, str(script)],
                           capture_output=True, text=True, encoding="utf-8", timeout=30, env=env)
        assert r.returncode == 0, f"{script.name} schlug fehl:\n{r.stderr}"


# Reference values: identical to the JUnit tests in the backend (Java and Python stay equivalent).

def test_credit_limit_reference_values():
    m = _load("trade-credit/credit_limit.py")
    assert m.evaluate(m.Customer("A", 5_000_000, 0, 92)).limit == 460_000.0
    assert m.evaluate(m.Customer("B", 8_000_000, 5, 85)).limit == 642_222.22
    rejected = m.evaluate(m.Customer("C", 3_000_000, 120, 45))
    assert (rejected.approved, rejected.limit) == (False, 0.0)
    low_score = m.evaluate(m.Customer("D", 1_000_000, 0, 49))
    assert (low_score.approved, low_score.limit, low_score.calculated_limit) == (False, 0.0, 49_000.0)


def test_pos_check_uses_available_limit():
    m = _load("pos-credit/pos_check.py")
    assert m.approve(4_000, 10_000, 6_000)
    assert not m.approve(4_000.01, 10_000, 6_000)


def test_stp_decision():
    m = _load("loan-origination/stp_decision.py")
    d = m.stp_decision(m.LoanRequest("X", 250_000, "A", 0.8))
    assert d.result == "APPROVE" and d.seconds == 1.16
    assert d.trail[2] == "Besicherungsquote 80 % → ok (Mindestquote 50 %)"
    assert m.stp_decision(m.LoanRequest("Y", 150_000, "B", 0.4)).result == "REVIEW"
    assert m.stp_decision(m.LoanRequest("Z", 60_000, "C", 0.9)).result == "DECLINE"


def test_underwriting_competence_limit():
    m = _load("credit-underwriting/underwriting.py")
    assert m.underwrite(m.LimitApplication("1", "x", 250_000, 90)).auto_processed
    assert not m.underwrite(m.LimitApplication("2", "x", 250_000.01, 90)).auto_processed
    capped = m.underwrite(m.LimitApplication("3", "x", 240_000, 46))
    assert (capped.granted_limit, capped.capped_by_score, capped.auto_processed) == (230_000, True, False)


def test_surety_facility_check():
    m = _load("surety-bonds/surety_lifecycle.py")
    f = m.Facility("Alpenland Tiefbau GmbH & Co. KG", 1_500_000, 1_170_000, 1.5)
    assert m.lifecycle(m.SuretyApplication("a", f.principal, 330_000, 12), f).within_facility
    rejected = m.lifecycle(m.SuretyApplication("b", f.principal, 330_000.01, 12), f)
    assert rejected.status == m.REJECTED and rejected.document is None
    assert m.fee(400_000, 1.1, 24) == 8_800.0


def test_integration_hub_agency_score():
    m = _load("integration-hub/integration.py")
    assert m.agency_score("Handel Nord GmbH") == 45
    assert m.agency_score("Bau Süd AG") == 59
    assert m.agency_score("Musterbau GmbH") == 86
    assert m.recommendation(70) == "kreditwürdig"
    assert m.recommendation(50) == "eingeschränkt kreditwürdig"
    assert m.recommendation(49) == "nicht kreditwürdig"


def test_statement_analytics_liquidity_3rd_degree():
    m = _load("statement-analytics/balance_analysis.py")
    r = m.analyze(m.BalanceSheet("x", 4_000_000, 10_000_000, 1_500_000, 200_000, 5_000_000, 2_000_000))
    assert r["liquidity_3rd_degree"] == 2.5 and r["rating"] == "A"
    assert "liquidity_2nd_degree" not in r
    weak = m.analyze(m.BalanceSheet("y", 500_000, 8_000_000, 100_000, 400_000, 1_500_000, 2_500_000))
    assert weak["rating"] == "C" and weak["limiting_ratios"] == ["equityRatio", "liquidity3rdDegree"]


def test_partner_compliance_fuzzy_matching():
    m = _load("partner-compliance/screening.py")
    assert m.normalize("Shadow Trading Limited") == "shadow trading"
    assert m.normalize("Müller & Söhne GmbH & Co. KG") == "mueller soehne"
    hit = m.screen(m.Entity("Shadow Trading Limited", "GB"))
    assert hit.matched and hit.list_type == "SANCTIONS" and hit.similarity == 1.0
    possible = m.screen(m.Entity("Erika Mustermann", "DE"))
    assert possible.status == "POSSIBLE" and possible.similarity == 0.75
    assert m.screen(m.Entity("Lindenhof Pharma GmbH", "DE")).status == "CLEAR"


def test_default_scoring_calibration():
    m = _load("default-scoring/predict_default.py")
    reliable = m.predict_default(m.PaymentHistory("a", 3, 0, 0.05))
    assert reliable["default_probability"] == pytest.approx(0.0200, abs=1e-4)
    assert reliable["band"] == "LOW" and not reliable["human_review"]
    risky = m.predict_default(m.PaymentHistory("b", 45, 5, 0.6))
    assert risky["logit"] == pytest.approx(1.0, abs=1e-9)
    assert risky["default_probability"] == pytest.approx(0.7311, abs=1e-4)
    assert risky["band"] == "HIGH" and risky["human_review"]
    assert m.band(0.0499) == "LOW" and m.band(0.05) == "ELEVATED" and m.band(0.2) == "HIGH"


def test_syndicate_desk_capped_proportional_allocation():
    m = _load("syndicate-desk/multi_insurer.py")
    assert m.allocate(1_000_000, [8_000_000, 3_500_000, 2_500_000]) == [500_000.0, 291_666.67, 208_333.33]
    assert m.allocate(900_000, [3_000_000] * 3) == [300_000.0] * 3
    assert m.allocate(20_000_000, [8_000_000, 3_500_000, 2_500_000]) == [8_000_000.0, 3_500_000.0, 2_500_000.0]
    assert m.allocate(1_000_000, [5_000_000, 0, 0]) == [500_000.0, 0.0, 0.0]
