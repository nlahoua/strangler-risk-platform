"""Core POS Credit - POS credit check (construction site limit, instant decision).

Simulates the fast credit decision at the goods counter: a basket is approved
if it does not exceed the available site limit (limit - already used).
Equivalent to backend/.../poscredit/PosCreditService.java.
"""
from dataclasses import dataclass
from typing import List

APPROVED = "freigegeben"
DECLINED = "abgelehnt (Limit überschritten)"


@dataclass
class PosRequest:
    site: str              # construction site
    amount: float          # basket
    customer_limit: float  # construction site limit
    used: float = 0.0      # already used (open items + today's purchases)


def approve(amount: float, limit: float, used: float) -> bool:
    return amount <= limit - used


def pos_check(req: PosRequest) -> str:
    return APPROVED if approve(req.amount, req.customer_limit, req.used) else DECLINED


def demo() -> List[str]:
    return [pos_check(r) for r in [
        PosRequest("Baustelle Nord", 4_500, 10_000, 4_240),
        PosRequest("Baustelle Süd", 12_000, 10_000, 9_950),
    ]]


if __name__ == "__main__":
    for i, r in enumerate(demo()):
        print(f"POS-{i}: {r}")
