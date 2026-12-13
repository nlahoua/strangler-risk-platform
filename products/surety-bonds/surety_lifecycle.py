"""Core Surety Bonds - surety bond lifecycle (application → review → policy issuance → digital certificate).

A surety bond is only issued if it fits into the principal's free surety facility
(used + amount ≤ facility). Bond fee = amount × rate p.a. × term / 12.
Equivalent to backend/.../suretybonds/SuretyBondsService.java.
"""
from dataclasses import dataclass
from typing import List, Optional

ISSUED = "Urkunde ausgestellt"
REJECTED = "abgelehnt (Avalrahmen überschritten)"


@dataclass
class Facility:
    principal: str
    facility: float          # surety facility
    used: float              # used (policy issued + certificate issued)
    fee_rate: float          # bond fee in % p.a.


@dataclass
class SuretyApplication:
    id: str
    principal: str           # principal
    amount: float
    term_months: int


@dataclass
class Surety:
    id: str
    status: str
    document: Optional[str]  # digital certificate (None if rejected)
    within_facility: bool
    fee: float


def fee(amount: float, fee_rate_pct: float, term_months: int) -> float:
    return round(amount * fee_rate_pct / 100.0 * term_months / 12.0, 2)


def lifecycle(app: SuretyApplication, facility: Facility) -> Surety:
    # Review: does the surety bond fit into the free surety facility?
    within = facility.used + app.amount <= facility.facility
    if not within:
        return Surety(app.id, REJECTED, None, False, 0.0)
    # Policy issuance -> digital certificate (paperless, within minutes)
    return Surety(app.id, ISSUED, f"urkunde-{app.id}.pdf (digital signiert)", True,
                  fee(app.amount, facility.fee_rate, app.term_months))


def demo() -> List[Surety]:
    musterbau = Facility("Musterbau GmbH", 3_000_000, 1_950_000, 1.1)
    alpenland = Facility("Alpenland Tiefbau GmbH & Co. KG", 1_500_000, 1_170_000, 1.5)
    return [
        lifecycle(SuretyApplication("S-1023", musterbau.principal, 400_000, 24), musterbau),
        lifecycle(SuretyApplication("S-1024", alpenland.principal, 400_000, 24), alpenland),
    ]


if __name__ == "__main__":
    for s in demo():
        print(f"{s.id}: {s.status} -> {s.document} (Avalprovision {s.fee:,.2f} €)")
