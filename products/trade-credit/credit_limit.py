"""Core Trade Credit - credit check + credit limit (real-time scoring).

Simulates the core function: check creditworthiness and derive a credit limit in real time.
(Pure modeling - no real Schufa/Creditreform data.)
Equivalent to backend/.../tradecredit/TradeCreditService.java.
"""
from dataclasses import dataclass, field
from typing import List

LIMIT_SHARE_OF_REVENUE = 0.10
MIN_SCORE = 50
PAYMENT_HORIZON_DAYS = 90


@dataclass
class Customer:
    name: str
    revenue: float          # annual revenue in €
    days_overdue: int       # days overdue (payment experience)
    score_external: int     # credit bureau score 0..100


@dataclass
class CreditDecision:
    approved: bool
    limit: float            # granted limit (0 if rejected)
    calculated_limit: float  # calculated limit before the approval check
    reason: str
    factors: dict = field(default_factory=dict)


def _days(d: int) -> str:
    return "1 Tag" if d == 1 else f"{d} Tage"


def reason(score: int, days_overdue: int, approved: bool) -> str:
    if approved:
        return (f"freigegeben: Score {score} ≥ {MIN_SCORE}, {_days(days_overdue)} überfällig "
                f"(Grenze {PAYMENT_HORIZON_DAYS} Tage)")
    causes = []
    if score < MIN_SCORE:
        causes.append(f"Score {score} unter Mindestscore {MIN_SCORE}")
    if days_overdue >= PAYMENT_HORIZON_DAYS:
        causes.append(f"{_days(days_overdue)} überfällig (Grenze {PAYMENT_HORIZON_DAYS} Tage)")
    return "abgelehnt: " + " und ".join(causes)


def evaluate(customer: Customer, requested: float = 0.0) -> CreditDecision:
    """Simplified credit limit model (rule of thumb, not production logic)."""
    # 1) Creditworthiness: score + payment behavior
    score_factor = customer.score_external / 100.0
    payment_factor = max(0.0, 1.0 - customer.days_overdue / PAYMENT_HORIZON_DAYS)

    # 2) Limit as a share of revenue, weighted with creditworthiness and payment behavior
    base = customer.revenue * LIMIT_SHARE_OF_REVENUE
    calculated = base * score_factor * payment_factor

    # 3) Approval: minimum score and less than 90 days in arrears; rejection -> limit 0
    approved = customer.score_external >= MIN_SCORE and payment_factor > 0.0
    limit = calculated if approved else 0.0

    return CreditDecision(
        approved=approved,
        limit=round(limit, 2),
        calculated_limit=round(calculated, 2),
        reason=reason(customer.score_external, customer.days_overdue, approved),
        factors={"base": round(base, 2),
                 "score_factor": round(score_factor, 4),
                 "payment_factor": round(payment_factor, 4)},
    )


def demo() -> List[CreditDecision]:
    customers = [
        Customer("Musterbau GmbH", 5_000_000, 0, 92),
        Customer("Falkenried Handels AG", 3_000_000, 120, 45),
        Customer("Hansa Stahlhandel KG", 8_000_000, 5, 85),
    ]
    return [evaluate(c) for c in customers]


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")  # Windows: umlauts/arrows even with redirected output
    for d in demo():
        print(f"{d.reason} -> Limit {d.limit:,.2f} €  {d.factors}")
