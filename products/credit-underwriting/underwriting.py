"""Core Credit Underwriting - underwriting / straight-through policy processing.

Simulates the automatic processing of a limit application (underwriting rules):
granted limit = min(requested, score × €5,000); premium 0.8% from score 80, otherwise 1.5%;
straight-through processing for score ≥ 60 and an application up to the underwriting authority of €250,000.
Equivalent to backend/.../creditunderwriting/CreditUnderwritingService.java.
"""
from dataclasses import dataclass
from typing import List

AUTO_MIN_SCORE = 60
AUTO_MAX_REQUEST = 250_000
LIMIT_PER_SCORE_POINT = 5_000


@dataclass
class LimitApplication:
    id: str
    buyer: str
    requested_limit: float
    buyer_score: int
    existing_exposure: float = 0.0


@dataclass
class Policy:
    application_id: str
    granted_limit: float
    premium_rate: float  # in %
    auto_processed: bool
    capped_by_score: bool = False


def underwrite(app: LimitApplication) -> Policy:
    cap = app.buyer_score * LIMIT_PER_SCORE_POINT
    granted = min(app.requested_limit, cap)
    rate = 0.8 if app.buyer_score >= 80 else 1.5
    auto = app.buyer_score >= AUTO_MIN_SCORE and app.requested_limit <= AUTO_MAX_REQUEST
    return Policy(app.id, granted, rate, auto, app.requested_limit > cap)


def demo() -> List[Policy]:
    return [underwrite(a) for a in [
        LimitApplication("A-2401", "Nordwind Logistik GmbH", 100_000, 85, 200_000),
        LimitApplication("A-2407", "Kessler Kunststoffwerke GmbH", 240_000, 46, 30_000),
        LimitApplication("A-2410", "Rheinkraft Energiehandel GmbH", 600_000, 81, 400_000),
    ]]


if __name__ == "__main__":
    for p in demo():
        tag = "DUNKELVERARBEITET" if p.auto_processed else "MANUELL"
        capped = " (gekappt)" if p.capped_by_score else ""
        print(f"{p.application_id}: Limit {p.granted_limit:,.0f} €{capped}, "
              f"Prämie {p.premium_rate}% -> {tag}")
