"""Statement Analytics - SaaS balance sheet analysis (HGB/IFRS ratios + rating + Altman Z''-score).

Simulates the AI-assisted evaluation of an annual financial statement (PDF → ratios).
Ratios: equity ratio, current ratio ("Liquidität 3. Grades": current assets / current
liabilities), interest coverage (EBIT / interest expense).
Altman Z''-Score (non-manufacturing/private model):
    Z'' = 3.25 + 6.56*X1 + 3.26*X2 + 6.72*X3 + 1.05*X4
with exact closed-form counterfactual equity injection ΔE ≥ 0 to reach the SAFE zone (Z'' = 5.85).
Equivalent to backend/.../statement-analytics/StatementAnalyticsService.java.
"""
import math
from dataclasses import dataclass
from typing import Dict, List, Optional

# Minimum values per rating class (otherwise C): (rating, equity ratio, current ratio)
THRESHOLDS = [("A", 0.30, 1.5), ("B", 0.15, 1.0)]
ALTMAN_SAFE_THRESHOLD = 5.85
ALTMAN_GREY_THRESHOLD = 4.15
DEFAULT_RETAINED_EARNINGS_SHARE = 0.65


@dataclass
class BalanceSheet:
    company: str
    equity: float          # equity
    total_assets: float    # total assets
    ebit: float            # operating result (EBIT)
    interest: float        # interest expense
    current_assets: float  # current assets
    current_liab: float    # current liabilities


def _meets(min_er: float, min_lq: float, equity_ratio: float, liquidity: Optional[float]) -> bool:
    return equity_ratio >= min_er and (liquidity is None or liquidity >= min_lq)


def analyze(bs: BalanceSheet) -> Dict:
    equity_ratio = bs.equity / bs.total_assets if bs.total_assets else 0.0
    liquidity_3rd_degree = bs.current_assets / bs.current_liab if bs.current_liab else None
    interest_coverage = bs.ebit / bs.interest if bs.interest else None

    # Simplified rating (interest coverage is reported but does not feed in)
    rating = "C"
    for name, min_er, min_lq in THRESHOLDS:
        if _meets(min_er, min_lq, equity_ratio, liquidity_3rd_degree):
            rating = name
            break

    # Ratios that miss the threshold of the next better class
    limiting: List[str] = []
    if rating != "A":
        _, min_er, min_lq = THRESHOLDS[0] if rating == "B" else THRESHOLDS[1]
        if equity_ratio < min_er:
            limiting.append("equityRatio")
        if liquidity_3rd_degree is not None and liquidity_3rd_degree < min_lq:
            limiting.append("liquidity3rdDegree")

    return {
        "company": bs.company,
        "equity_ratio": round(equity_ratio, 4),
        "liquidity_3rd_degree": round(liquidity_3rd_degree, 2) if liquidity_3rd_degree is not None else None,
        "interest_coverage": round(interest_coverage, 2) if interest_coverage is not None else None,
        "rating": rating,
        "limiting_ratios": limiting,
    }


def _altman_components(
    equity: float,
    total_assets: float,
    ebit: float,
    current_assets: float,
    current_liab: float,
    retained_earnings: float,
) -> Dict[str, float]:
    x1 = (current_assets - current_liab) / total_assets
    x2 = retained_earnings / total_assets
    x3 = ebit / total_assets
    x4 = equity / max(1.0, total_assets - equity)
    z = 3.25 + 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4
    return {"x1": x1, "x2": x2, "x3": x3, "x4": x4, "z_score": z}


def _icr_modifier(interest_coverage: Optional[float]) -> float:
    if interest_coverage is None or interest_coverage >= 3.0:
        return 0.0
    if interest_coverage >= 1.5:
        return -0.25
    if interest_coverage >= 1.0:
        return -0.50
    return -1.0


def altman_z(
    equity: float,
    total_assets: float,
    ebit: float,
    interest: float,
    current_assets: float,
    current_liab: float,
    retained_earnings: Optional[float] = None,
) -> Dict:
    """Computes Altman Z''-score, implied 1Y logistic PD, ICR modifier & exact closed-form equity injection ΔE."""
    if total_assets <= 0:
        raise ValueError("total_assets must be positive")
    if equity > total_assets:
        raise ValueError("equity cannot exceed total_assets")
    if current_assets > total_assets:
        raise ValueError("current_assets cannot exceed total_assets")
    if current_liab > total_assets - equity + 0.005:
        raise ValueError("current_liab cannot exceed total debt (total_assets - equity)")

    re_val = DEFAULT_RETAINED_EARNINGS_SHARE * equity if retained_earnings is None else retained_earnings
    comp = _altman_components(equity, total_assets, ebit, current_assets, current_liab, re_val)
    z = comp["z_score"]
    if z > ALTMAN_SAFE_THRESHOLD:
        zone = "SAFE"
    elif z >= ALTMAN_GREY_THRESHOLD:
        zone = "GREY"
    else:
        zone = "DISTRESS"

    implied_pd_1y = 1.0 / (1.0 + math.exp(z - 3.25))
    icr = ebit / interest if interest > 0 else None
    icr_mod = _icr_modifier(icr)
    adjusted_z = z + icr_mod

    # Closed-form counterfactual cash equity injection ΔE >= 0 holding debt D = total_assets - equity constant:
    # A' = A + ΔE, CA' = CA + ΔE, E' = E + ΔE => quadratic k*ΔE^2 + b*ΔE + c = 0
    if z > ALTMAN_SAFE_THRESHOLD:
        delta_e = 0.0
    else:
        d_eff = max(1.0, total_assets - equity)
        k = 1.05 / d_eff
        n0 = 6.56 * (current_assets - current_liab) + 3.26 * re_val + 6.72 * ebit
        a = k
        b = 3.96 + k * (total_assets + equity)
        c = n0 + k * total_assets * equity - 2.60 * total_assets
        disc = max(0.0, b * b - 4.0 * a * c)
        sqrt_disc = math.sqrt(disc)
        if b >= 0.0:
            delta_e = 0.0 if (b + sqrt_disc) == 0.0 else (-2.0 * c) / (b + sqrt_disc)
        else:
            delta_e = (-b + sqrt_disc) / (2.0 * a)
        delta_e = max(0.0, delta_e)

    z_after = _altman_components(
        equity + delta_e,
        total_assets + delta_e,
        ebit,
        current_assets + delta_e,
        current_liab,
        re_val,
    )["z_score"]

    return {
        "x1": comp["x1"],
        "x2": comp["x2"],
        "x3": comp["x3"],
        "x4": comp["x4"],
        "retained_earnings": re_val,
        "z_score": z,
        "zone": zone,
        "implied_pd_1y": implied_pd_1y,
        "interest_coverage": icr,
        "icr_modifier": icr_mod,
        "adjusted_z_score": adjusted_z,
        "target_safe_threshold": ALTMAN_SAFE_THRESHOLD,
        "counterfactual_equity_injection": delta_e,
        "z_score_after_injection": z_after,
    }


def demo() -> List[Dict]:
    return [analyze(b) for b in [
        BalanceSheet("Lindenhof Pharma GmbH", 9_600_000, 22_000_000, 3_100_000, 280_000, 11_500_000, 5_200_000),
        BalanceSheet("Falkenried Handels AG", 350_000, 6_900_000, -180_000, 340_000, 2_400_000, 3_300_000),
    ]]


if __name__ == "__main__":
    for r in demo():
        print(f"{r['company']}: EK-Quote {r['equity_ratio']}, "
              f"Liquidität 3. Grades {r['liquidity_3rd_degree']}, Rating {r['rating']}")
    az = altman_z(350_000, 6_900_000, -180_000, 340_000, 2_400_000, 3_300_000)
    print(f"Falkenried Altman Z''={az['z_score']:.4f} ({az['zone']}), PD_1Y={az['implied_pd_1y']:.2%}, "
          f"ΔE={az['counterfactual_equity_injection']:,.2f} EUR -> Z''_after={az['z_score_after_injection']:.6f}")
