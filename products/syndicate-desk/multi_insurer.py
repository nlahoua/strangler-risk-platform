"""Multi-Insurer Desk - Syndicate Trade Credit Desk (multi-insurer management).

Simulates the allocation of a credit risk across several trade credit insurers:
1. Baseline capped proportional allocation (water-filling) to free capacity, max 50% per insurer.
2. Convex quadratic concentration-penalized optimization via 80-iteration KKT dual bisection:
       min_x  sum_i c_i * x_i + (lambda / 2) * sum_i (x_i^2 / K_i)
       s.t.   sum_i x_i = D_cov = min(D, sum_i u_i),  0 <= x_i <= u_i = min(K_i, 0.50 * D)
Equivalent to backend/.../syndicate-desk/SyndicateDeskService.java.
"""
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence

INSURERS = ["Allianz Trade", "Coface", "Atradius"]
INSURER_BPS = [82.0, 91.0, 96.0]
MAX_SHARE = 0.5
DEFAULT_FREE = [8_000_000.0, 3_500_000.0, 2_500_000.0]
KKT_ITERATIONS = 80


@dataclass
class RiskRequest:
    customer: str
    total_limit: float


def allocate(total: float, free: List[float]) -> List[float]:
    """Capped proportional allocation; returns the share per insurer (rounded to the cent)."""
    caps = [min(max(0.0, f), MAX_SHARE * total) for f in free]
    alloc = [0.0] * len(free)
    active = [i for i, c in enumerate(caps) if c > 0]
    remaining = total
    while remaining > 1e-9 and active:
        active_free = sum(free[i] for i in active)
        tentative = {i: remaining * free[i] / active_free for i in active}
        saturated = [i for i in active if alloc[i] + tentative[i] >= caps[i] - 1e-9]
        if not saturated:
            for i in active:
                alloc[i] += tentative[i]
            remaining = 0.0
        else:
            for i in saturated:
                remaining -= caps[i] - alloc[i]
                alloc[i] = caps[i]
            active = [i for i in active if i not in saturated]
    return [round(a, 2) for a in alloc]


def _portfolio_stats(shares: Sequence[float], bps_rates: Sequence[float]) -> Dict[str, float]:
    covered = sum(shares)
    if covered <= 0.0:
        return {"covered": 0.0, "weighted_avg_bps": 0.0, "hhi": 0.0, "effective_insurers": 0.0}
    weighted_bps = sum(x * c for x, c in zip(shares, bps_rates)) / covered
    hhi = sum((x / covered) ** 2 for x in shares)
    eff = 1.0 / hhi if hhi > 0.0 else 0.0
    return {
        "covered": covered,
        "weighted_avg_bps": weighted_bps,
        "hhi": hhi,
        "effective_insurers": eff,
    }


def optimize(
    total: float,
    free: Optional[Sequence[float]] = None,
    risk_aversion: float = 50.0,
    bps_rates: Optional[Sequence[float]] = None,
) -> Dict:
    """Convex quadratic concentration-penalized syndicate allocation via 80-iteration KKT dual bisection."""
    if total <= 0.0:
        raise ValueError("total must be positive")
    if not (1.0 <= risk_aversion <= 1000.0):
        raise ValueError("risk_aversion must be in [1.0, 1000.0]")

    capacities = list(DEFAULT_FREE if free is None else free)
    rates = list(INSURER_BPS if bps_rates is None else bps_rates)
    n = len(capacities)
    u = [min(max(0.0, capacities[i]), MAX_SHARE * total) for i in range(n)]
    d_cov = min(total, sum(u))

    def primal_from_nu(nu: float) -> List[float]:
        out = [0.0] * n
        for i in range(n):
            if capacities[i] > 0.0 and u[i] > 0.0:
                val = capacities[i] * (nu - rates[i]) / risk_aversion
                out[i] = max(0.0, min(u[i], val))
        return out

    active_indices = [i for i in range(n) if capacities[i] > 0.0 and u[i] > 0.0]
    if d_cov <= 0.0 or not active_indices:
        x_opt = [0.0] * n
        nu = 0.0
        kkt_residual = 0.0
    elif d_cov >= sum(u) - 1e-12:
        x_opt = list(u)
        nu = max(rates[i] + risk_aversion * u[i] / capacities[i] for i in active_indices)
        kkt_residual = abs(sum(x_opt) - d_cov)
    else:
        nu_lo = min(rates[i] for i in active_indices) - 1.0
        nu_hi = max(rates[i] + risk_aversion * u[i] / capacities[i] for i in active_indices) + 1.0
        for _ in range(KKT_ITERATIONS):
            nu_mid = 0.5 * (nu_lo + nu_hi)
            if sum(primal_from_nu(nu_mid)) < d_cov:
                nu_lo = nu_mid
            else:
                nu_hi = nu_mid
        nu = 0.5 * (nu_lo + nu_hi)
        x_opt = primal_from_nu(nu)

        primal_err = abs(sum(x_opt) - d_cov)
        dual_err = 0.0
        for i in active_indices:
            grad = rates[i] + risk_aversion * x_opt[i] / capacities[i]
            if x_opt[i] <= 1e-12:
                dual_err = max(dual_err, max(0.0, nu - grad))
            elif x_opt[i] >= u[i] - 1e-12:
                dual_err = max(dual_err, max(0.0, grad - nu))
            else:
                dual_err = max(dual_err, abs(grad - nu))
        kkt_residual = max(primal_err, dual_err)

    baseline_shares = allocate(total, capacities)
    base_stats = _portfolio_stats(baseline_shares, rates)
    opt_stats = _portfolio_stats(x_opt, rates)
    savings_bps = base_stats["weighted_avg_bps"] - opt_stats["weighted_avg_bps"]
    savings_eur = opt_stats["covered"] * (savings_bps / 10_000.0)

    insurer_rows = [
        {
            "insurer": INSURERS[i] if i < len(INSURERS) else f"Insurer-{i}",
            "bps_rate": rates[i],
            "free_capacity": capacities[i],
            "upper_bound": u[i],
            "baseline_share": baseline_shares[i],
            "optimized_share": x_opt[i],
            "capacity_left": max(0.0, capacities[i] - x_opt[i]),
        }
        for i in range(n)
    ]

    return {
        "total_limit": total,
        "risk_aversion": risk_aversion,
        "covered": opt_stats["covered"],
        "uncovered": max(0.0, total - opt_stats["covered"]),
        "max_share_per_insurer": MAX_SHARE,
        "dual_multiplier_nu": nu,
        "kkt_residual": kkt_residual,
        "baseline_weighted_avg_bps": base_stats["weighted_avg_bps"],
        "optimized_weighted_avg_bps": opt_stats["weighted_avg_bps"],
        "premium_savings_bps": savings_bps,
        "premium_savings_eur": savings_eur,
        "baseline_hhi": base_stats["hhi"],
        "optimized_hhi": opt_stats["hhi"],
        "baseline_effective_insurers": base_stats["effective_insurers"],
        "optimized_effective_insurers": opt_stats["effective_insurers"],
        "shares": insurer_rows,
    }


def demo() -> List[dict]:
    req = RiskRequest("Konzernkunde AG", 1_000_000)
    shares = allocate(req.total_limit, [8_000_000, 3_500_000, 2_500_000])
    out = [{"insurer": i, "share": s} for i, s in zip(INSURERS, shares)]
    out.append({"insurer": "ungedeckt", "share": round(req.total_limit - sum(shares), 2)})
    return out


if __name__ == "__main__":
    for a in demo():
        print(f"{a['insurer']}: {a['share']:,.2f} €")
    opt = optimize(1_000_000, DEFAULT_FREE, 50.0)
    print(f"Optimized (λ=50): bps {opt['baseline_weighted_avg_bps']:.2f} -> {opt['optimized_weighted_avg_bps']:.2f} "
          f"(savings {opt['premium_savings_bps']:.2f} bps / {opt['premium_savings_eur']:,.2f} €), "
          f"HHI={opt['optimized_hhi']:.4f}, Eff={opt['optimized_effective_insurers']:.2f}, KKT={opt['kkt_residual']:.2e}")
