"""Default Risk AI - AI platform: default prediction from payment experiences & Basel III IRB risk-capital model.

Calibrated logistic model in log-odds (illustrative weights):
    logit = -4.2 + 0.07 · avg days past due + 0.17 · cancelled orders + 2.0 · share of late payments
    p     = 1 / (1 + e^-logit)
The bias yields the base risk σ(-4.2) ≈ 1.5%; the three summands are the contributions of the features.
Bands: LOW < 5% ≤ ELEVATED < 20% ≤ HIGH; manual review (human review) from 20%.

Quantitative Risk-Capital Engine:
- Basel III IRB Asymptotic Single Risk Factor (Vasicek) Capital Model (CRR Art. 153)
- Antithetic-Variates Single-Factor Gaussian Copula Monte-Carlo Tail-Risk Engine (SplitMix64 + Box-Muller)
- Population Stability Index (PSI), Brier Score, AUROC, and KS validation metrics
Equivalent to backend/.../default-scoring/DefaultScoringService.java.
"""
import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

BIAS = -4.2
WEIGHTS = {"days_past_due": 0.07, "cancellations": 0.17, "late_ratio": 2.0}
ELEVATED_THRESHOLD = 0.05
REVIEW_THRESHOLD = 0.20
MODEL_VERSION = "2.0.0"

DEFAULT_EAD = 1_000_000.0
MC_SEED = 2026
VALIDATION_SEED = 20260401
FIRST_WEEK = 35
WEEKS = 12
WEEKLY_NOISE_DAYS = (0.0, 0.6, -0.4, 0.3, -0.2, 0.5, -0.5, 0.2, 0.4, -0.3, 0.1, 0.0)

PORTFOLIO_SERIES: List[Tuple[str, Tuple[float, float, float], Tuple[float, float, float], float]] = [
    ("Lindenhof Pharma GmbH", (2.0, 0.0, 0.03), (2.0, 0.0, 0.03), 2_500_000.0),
    ("Musterbau GmbH", (4.0, 0.0, 0.06), (4.0, 0.0, 0.06), 1_800_000.0),
    ("Elbtal Maschinenbau AG", (5.0, 1.0, 0.08), (6.0, 1.0, 0.10), 3_200_000.0),
    ("Weserland Agrar eG", (17.0, 1.0, 0.24), (18.0, 1.0, 0.25), 1_400_000.0),
    ("Kessler Kunststoffwerke GmbH", (25.0, 2.0, 0.35), (10.0, 1.0, 0.15), 2_100_000.0),
    ("Brückner Elektrotechnik GmbH", (12.0, 1.0, 0.15), (40.0, 4.0, 0.55), 1_600_000.0),
    ("Alpenblick Holzbau GmbH", (8.0, 0.0, 0.10), (30.0, 2.0, 0.40), 1_200_000.0),
    ("Falkenried Handels AG", (55.0, 3.0, 0.50), (62.0, 3.0, 0.55), 2_200_000.0),
]
EXPOSURES_EUR: Dict[str, float] = {name: ead for name, _, _, ead in PORTFOLIO_SERIES}

_MASK64 = 0xFFFFFFFFFFFFFFFF
_INV_2_53 = 2.0 ** -53
_ONE_MINUS_EXP_M50 = 1.0 - math.exp(-50.0)

# Acklam rational inverse-normal coefficients (max error < 1.15e-9)
_ACKLAM_A = (
    -3.969683028665376e+01,
    2.209460984245205e+02,
    -2.759285104469687e+02,
    1.383577518672690e+02,
    -3.066479806614716e+01,
    2.506628277459239e+00,
)
_ACKLAM_B = (
    -5.447609879822406e+01,
    1.615858368580409e+02,
    -1.556989798598866e+02,
    6.680131188771972e+01,
    -1.328068155288572e+01,
)
_ACKLAM_C = (
    -7.784894002430293e-03,
    -3.223964580411365e-01,
    -2.400758277161838e+00,
    -2.549732539343734e+00,
    4.374664141464968e+00,
    2.938163982698783e+00,
)
_ACKLAM_D = (
    7.784695709041462e-03,
    3.224671290700398e-01,
    2.445134137142996e+00,
    3.754408661907416e+00,
)


@dataclass
class PaymentHistory:
    company: str
    days_past_due_avg: float     # avg days past due
    order_cancellations: int     # cancelled orders
    late_payment_ratio: float    # share of late payments 0..1


class SplitMix64:
    """Deterministic 64-bit SplitMix64 + buffered Box-Muller Gaussian generator (1:1 parity with Java)."""

    def __init__(self, seed: int) -> None:
        self._state = seed & _MASK64
        self._has_spare = False
        self._spare = 0.0

    def next_long(self) -> int:
        self._state = (self._state + 0x9E3779B97F4A7C15) & _MASK64
        z = self._state
        z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & _MASK64
        z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & _MASK64
        return (z ^ (z >> 31)) & _MASK64

    def next_uniform_open(self) -> float:
        return ((self.next_long() >> 11) + 0.5) * _INV_2_53

    def next_gaussian(self) -> float:
        if self._has_spare:
            self._has_spare = False
            return self._spare
        u1 = self.next_uniform_open()
        u2 = self.next_uniform_open()
        r = math.sqrt(-2.0 * math.log(u1))
        theta = 2.0 * math.pi * u2
        self._spare = r * math.sin(theta)
        self._has_spare = True
        return r * math.cos(theta)


def norm_cdf(x: float) -> float:
    return 0.5 * math.erfc(-x / math.sqrt(2.0))


def norm_inv(p: float) -> float:
    if p <= 0.0 or p >= 1.0:
        raise ValueError(f"p must be in (0, 1), got {p}")
    p_low = 0.02425
    p_high = 1.0 - p_low
    if p < p_low:
        q = math.sqrt(-2.0 * math.log(p))
        return (((((_ACKLAM_C[0] * q + _ACKLAM_C[1]) * q + _ACKLAM_C[2]) * q + _ACKLAM_C[3]) * q + _ACKLAM_C[4]) * q + _ACKLAM_C[5]) / \
               ((((_ACKLAM_D[0] * q + _ACKLAM_D[1]) * q + _ACKLAM_D[2]) * q + _ACKLAM_D[3]) * q + 1.0)
    if p <= p_high:
        q = p - 0.5
        r = q * q
        return (((((_ACKLAM_A[0] * r + _ACKLAM_A[1]) * r + _ACKLAM_A[2]) * r + _ACKLAM_A[3]) * r + _ACKLAM_A[4]) * r + _ACKLAM_A[5]) * q / \
               (((((_ACKLAM_B[0] * r + _ACKLAM_B[1]) * r + _ACKLAM_B[2]) * r + _ACKLAM_B[3]) * r + _ACKLAM_B[4]) * r + 1.0)
    q = math.sqrt(-2.0 * math.log(1.0 - p))
    return -(((((_ACKLAM_C[0] * q + _ACKLAM_C[1]) * q + _ACKLAM_C[2]) * q + _ACKLAM_C[3]) * q + _ACKLAM_C[4]) * q + _ACKLAM_C[5]) / \
            ((((_ACKLAM_D[0] * q + _ACKLAM_D[1]) * q + _ACKLAM_D[2]) * q + _ACKLAM_D[3]) * q + 1.0)


def band(p: float) -> str:
    if p < ELEVATED_THRESHOLD:
        return "LOW"
    return "ELEVATED" if p < REVIEW_THRESHOLD else "HIGH"


def predict_default(ph: PaymentHistory) -> Dict:
    # Feature contributions in log-odds
    contributions = {
        "days_past_due": WEIGHTS["days_past_due"] * ph.days_past_due_avg,
        "cancellations": WEIGHTS["cancellations"] * ph.order_cancellations,
        "late_ratio": WEIGHTS["late_ratio"] * ph.late_payment_ratio,
    }
    logit = BIAS + sum(contributions.values())
    prob = 1.0 / (1.0 + math.exp(-logit))

    return {
        "company": ph.company,
        "model_version": MODEL_VERSION,
        "logit": round(logit, 4),
        "default_probability": round(prob, 4),
        "band": band(prob),
        "human_review": prob >= REVIEW_THRESHOLD,
        "contributions": {k: round(v, 4) for k, v in contributions.items()},
        "explainable": True,
    }


def _round_half_up(value: float, scale: int) -> float:
    from decimal import Decimal, ROUND_HALF_UP
    return float(Decimal(str(value)).quantize(Decimal(10) ** -scale, rounding=ROUND_HALF_UP))


def default_portfolio_weeks() -> List[Tuple[str, int, float]]:
    """Reproduces the 12-week default portfolio PD trajectories identically to DefaultScoringStartbestand."""
    rows: List[Tuple[str, int, float]] = []
    for company, start, end, _ in PORTFOLIO_SERIES:
        for i in range(WEEKS):
            t = i / (WEEKS - 1)
            days = _round_half_up(max(0.0, start[0] + (end[0] - start[0]) * t + WEEKLY_NOISE_DAYS[i]), 1)
            canc = round(start[1] + (end[1] - start[1]) * t)
            late = _round_half_up(start[2] + (end[2] - start[2]) * t, 2)
            pred = predict_default(PaymentHistory(company, days, canc, late))
            rows.append((company, FIRST_WEEK + i, pred["default_probability"]))
    return rows


def basel_asset_correlation(pd: float) -> float:
    pd_c = max(1e-6, min(1.0 - 1e-6, pd))
    w = (1.0 - math.exp(-50.0 * pd_c)) / _ONE_MINUS_EXP_M50
    return 0.12 * w + 0.24 * (1.0 - w)


def basel_maturity_b(pd: float) -> float:
    pd_c = max(1e-6, min(1.0 - 1e-6, pd))
    return (0.11852 - 0.05478 * math.log(pd_c)) ** 2


def basel_irb_capital(pd: float, confidence: float, lgd: float, maturity_years: float) -> Tuple[float, float, float]:
    """Returns (asset_correlation_rho, maturity_adjustment_ma, capital_factor_k)."""
    pd_c = max(1e-6, min(1.0 - 1e-6, pd))
    rho = basel_asset_correlation(pd_c)
    b = basel_maturity_b(pd_c)
    ma = (1.0 + (maturity_years - 2.5) * b) / (1.0 - 1.5 * b)
    cond_pd = norm_cdf((norm_inv(pd_c) + math.sqrt(rho) * norm_inv(confidence)) / math.sqrt(1.0 - rho))
    k = max(0.0, (lgd * cond_pd - pd_c * lgd) * ma)
    return rho, ma, k


def _sample_std(values: Sequence[float], mean: float) -> float:
    if len(values) <= 1:
        return 0.0
    var = sum((v - mean) ** 2 for v in values) / (len(values) - 1)
    return math.sqrt(var)


def _tail_metrics(losses: Sequence[float], confidence: float) -> Tuple[float, float, float]:
    n = len(losses)
    sorted_losses = sorted(losses)
    idx99 = min(n - 1, int(math.floor(0.99 * n)))
    idx_conf = min(n - 1, int(math.floor(confidence * n)))
    var99 = sorted_losses[idx99]
    var_conf = sorted_losses[idx_conf]
    tail = sorted_losses[idx_conf:]
    es_conf = sum(tail) / len(tail)
    return var99, var_conf, es_conf


def _psi(baseline_pds: Sequence[float], current_pds: Sequence[float]) -> Tuple[float, str]:
    buckets = ("LOW", "ELEVATED", "HIGH")
    n_base = max(1, len(baseline_pds))
    n_curr = max(1, len(current_pds))
    base_counts = {b: 0 for b in buckets}
    curr_counts = {b: 0 for b in buckets}
    for p in baseline_pds:
        base_counts[band(p)] += 1
    for p in current_pds:
        curr_counts[band(p)] += 1
    psi_val = 0.0
    for b in buckets:
        pb = max(1e-4, base_counts[b] / n_base)
        pc = max(1e-4, curr_counts[b] / n_curr)
        psi_val += (pc - pb) * math.log(pc / pb)
    status = "STABLE" if psi_val < 0.10 else ("MODERATE_SHIFT" if psi_val < 0.25 else "SIGNIFICANT_SHIFT")
    return psi_val, status


def _validation_metrics(observations: Sequence[Tuple[float, int]]) -> Tuple[float, float, float]:
    """Computes (brier_score, auroc, ks_statistic) on (pd, y) pairs."""
    if not observations:
        return 0.0, 0.5, 0.0
    brier = sum((p - y) ** 2 for p, y in observations) / len(observations)
    pos = [p for p, y in observations if y == 1]
    neg = [p for p, y in observations if y == 0]
    if not pos or not neg:
        return brier, 0.5, 0.0
    wins = 0.0
    for pp in pos:
        for pn in neg:
            if pp > pn:
                wins += 1.0
            elif pp == pn:
                wins += 0.5
    auroc = wins / (len(pos) * len(neg))
    thresholds = sorted({p for p, _ in observations})
    n_pos = len(pos)
    n_neg = len(neg)
    ks = 0.0
    for t in thresholds:
        cdf_pos = sum(1 for p in pos if p <= t) / n_pos
        cdf_neg = sum(1 for p in neg if p <= t) / n_neg
        ks = max(ks, abs(cdf_pos - cdf_neg))
    return brier, auroc, ks


def risk_capital(
    confidence: float = 0.999,
    scenarios: int = 10000,
    lgd: float = 0.45,
    maturity_years: float = 2.5,
    exposures: Optional[Dict[str, float]] = None,
    portfolio_weeks: Optional[Sequence[Tuple[str, int, float]]] = None,
) -> Dict:
    """Basel III IRB Vasicek capital model + Antithetic-Variates Gaussian Copula MC + PSI/Brier/AUROC/KS."""
    if not (0.90 <= confidence <= 0.9999):
        raise ValueError("confidence must be in [0.90, 0.9999]")
    if not (500 <= scenarios <= 100000):
        raise ValueError("scenarios must be in [500, 100000]")
    if not (0.05 <= lgd <= 1.0):
        raise ValueError("lgd must be in [0.05, 1.0]")
    if not (1.0 <= maturity_years <= 5.0):
        raise ValueError("maturity_years must be in [1.0, 5.0]")

    exp_map = EXPOSURES_EUR if exposures is None else exposures
    weeks = list(default_portfolio_weeks() if portfolio_weeks is None else portfolio_weeks)

    by_company: Dict[str, List[Tuple[int, float]]] = {}
    company_order: List[str] = []
    for comp, wk, pd in weeks:
        if comp not in by_company:
            by_company[comp] = []
            company_order.append(comp)
        by_company[comp].append((wk, pd))

    baseline_pds: List[float] = []
    current_pds: List[float] = []
    obligors: List[Dict] = []
    total_ead = 0.0
    portfolio_el = 0.0
    vasicek_ul = 0.0

    for comp in company_order:
        pts = sorted(by_company[comp], key=lambda x: x[0])
        pts = pts[-WEEKS:]
        base_pd = pts[0][1]
        curr_pd = pts[-1][1]
        baseline_pds.append(base_pd)
        current_pds.append(curr_pd)
        ead = exp_map.get(comp, DEFAULT_EAD)
        rho, ma, k = basel_irb_capital(curr_pd, confidence, lgd, maturity_years)
        el = ead * curr_pd * lgd
        ul = ead * k
        total_ead += ead
        portfolio_el += el
        vasicek_ul += ul
        obligors.append({
            "company": comp,
            "ead": ead,
            "pd": curr_pd,
            "asset_correlation": rho,
            "maturity_adjustment": ma,
            "expected_loss": el,
            "vasicek_ul": ul,
            "rwa": ul * 12.5,
        })

    rwa = vasicek_ul * 12.5
    expected_loss_rate = (portfolio_el / total_ead) if total_ead > 0 else 0.0

    # Precompute copula thresholds & loadings
    n_obs = len(obligors)
    thresholds = [norm_inv(max(1e-6, min(1.0 - 1e-6, o["pd"]))) for o in obligors]
    sqrt_rho = [math.sqrt(o["asset_correlation"]) for o in obligors]
    sqrt_one_m_rho = [math.sqrt(1.0 - o["asset_correlation"]) for o in obligors]
    lgd_ead = [o["ead"] * lgd for o in obligors]

    # 1) Crude Monte Carlo
    crude_rng = SplitMix64(MC_SEED)
    crude_losses: List[float] = []
    for _ in range(scenarios):
        z = crude_rng.next_gaussian()
        loss = 0.0
        for i in range(n_obs):
            eps = crude_rng.next_gaussian()
            a = sqrt_rho[i] * z + sqrt_one_m_rho[i] * eps
            if a <= thresholds[i]:
                loss += lgd_ead[i]
        crude_losses.append(loss)
    crude_el = sum(crude_losses) / len(crude_losses)
    crude_se = _sample_std(crude_losses, crude_el) / math.sqrt(len(crude_losses))
    crude_var99, crude_var_conf, crude_es_conf = _tail_metrics(crude_losses, confidence)

    # 2) Antithetic-Variates Monte Carlo
    pairs = scenarios // 2
    anti_rng = SplitMix64(MC_SEED)
    anti_losses: List[float] = []
    pair_means: List[float] = []
    for _ in range(pairs):
        z = anti_rng.next_gaussian()
        loss_pos = 0.0
        loss_neg = 0.0
        for i in range(n_obs):
            eps = anti_rng.next_gaussian()
            sr = sqrt_rho[i]
            se = sqrt_one_m_rho[i]
            thr = thresholds[i]
            le = lgd_ead[i]
            if sr * z + se * eps <= thr:
                loss_pos += le
            if -sr * z - se * eps <= thr:
                loss_neg += le
        anti_losses.append(loss_pos)
        anti_losses.append(loss_neg)
        pair_means.append(0.5 * (loss_pos + loss_neg))

    anti_el = sum(pair_means) / len(pair_means)
    anti_se = _sample_std(pair_means, anti_el) / math.sqrt(pairs)
    anti_var99, anti_var_conf, anti_es_conf = _tail_metrics(anti_losses, confidence)
    variance_reduction_ratio = (crude_se * crude_se) / (anti_se * anti_se) if anti_se > 0 else 1.0

    # 3) PSI & Portfolio History Validation Metrics
    psi_val, psi_status = _psi(baseline_pds, current_pds)
    val_rng = SplitMix64(VALIDATION_SEED)
    val_obs: List[Tuple[float, int]] = []
    for comp in company_order:
        pts = sorted(by_company[comp], key=lambda x: x[0])[-WEEKS:]
        for _, pd in pts:
            y = 1 if val_rng.next_uniform_open() < pd else 0
            val_obs.append((pd, y))
    brier, auroc, ks = _validation_metrics(val_obs)

    return {
        "parameters": {
            "confidence": confidence,
            "scenarios": scenarios,
            "lgd": lgd,
            "maturity_years": maturity_years,
        },
        "vasicek": {
            "total_ead": total_ead,
            "portfolio_el": portfolio_el,
            "vasicek_ul": vasicek_ul,
            "rwa": rwa,
            "expected_loss_rate": expected_loss_rate,
            "obligors": obligors,
        },
        "crude_mc": {
            "scenarios": len(crude_losses),
            "expected_loss": crude_el,
            "var99": crude_var99,
            "var_confidence": crude_var_conf,
            "es_confidence": crude_es_conf,
            "standard_error": crude_se,
        },
        "antithetic_mc": {
            "scenarios": len(anti_losses),
            "expected_loss": anti_el,
            "var99": anti_var99,
            "var_confidence": anti_var_conf,
            "es_confidence": anti_es_conf,
            "standard_error": anti_se,
            "variance_reduction_ratio": variance_reduction_ratio,
        },
        "stability": {
            "psi": psi_val,
            "psi_status": psi_status,
            "brier_score": brier,
            "auroc": auroc,
            "ks_statistic": ks,
        },
    }


def demo() -> List[Dict]:
    return [predict_default(p) for p in [
        PaymentHistory("Zuverlässig GmbH", 3.0, 0, 0.05),
        PaymentHistory("Risiko GmbH", 45.0, 5, 0.6),
    ]]


if __name__ == "__main__":
    for r in demo():
        print(f"{r['company']}: Ausfallwahrsch. {r['default_probability']:.1%} ({r['band']}, "
              f"manuelle Prüfung: {'ja' if r['human_review'] else 'nein'}) Beiträge: {r['contributions']}")
    rc = risk_capital()
    print(f"Basel III IRB: EAD={rc['vasicek']['total_ead']:,.0f} EUR, EL={rc['vasicek']['portfolio_el']:,.2f} EUR, "
          f"Vasicek UL={rc['vasicek']['vasicek_ul']:,.2f} EUR, RWA={rc['vasicek']['rwa']:,.2f} EUR")
    print(f"Antithetic MC: VaR99={rc['antithetic_mc']['var99']:,.2f}, ES={rc['antithetic_mc']['es_confidence']:,.2f}, "
          f"VRR={rc['antithetic_mc']['variance_reduction_ratio']:.2f}x")
    print(f"Stability: PSI={rc['stability']['psi']:.4f} ({rc['stability']['psi_status']}), "
          f"Brier={rc['stability']['brier_score']:.4f}, AUROC={rc['stability']['auroc']:.4f}, KS={rc['stability']['ks_statistic']:.4f}")
