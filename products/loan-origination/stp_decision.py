"""Core Loan Origination - STP credit decision (BPMN workflow, fully automated).

Simulates a straight-through processing decision (financing approval in < 3 s).
Equivalent to backend/.../loanorigination/LoanOriginationService.java.
"""
from dataclasses import dataclass
from typing import List

RATINGS = ["A", "B", "C"]
MIN_COLLATERAL = 0.5
LABELS = {"APPROVE": "Zusage", "REVIEW": "manuelle Prüfung", "DECLINE": "Ablehnung"}


@dataclass
class LoanRequest:
    id: str
    amount: float
    rating: str              # A, B, C
    collateral_ratio: float  # 0..1 (collateral ratio)


@dataclass
class Decision:
    request_id: str
    result: str          # APPROVE, REVIEW, DECLINE
    seconds: float
    trail: List[str]     # workflow steps (audit trail)


def _eur(v: float) -> str:
    s = f"{v:,.0f}" if abs(v - round(v)) < 0.005 else f"{v:,.2f}"
    return s.replace(",", "X").replace(".", ",").replace("X", ".") + " €"


def _pct(ratio: float) -> str:
    s = f"{ratio * 100:.2f}".rstrip("0").rstrip(".")
    return s.replace(".", ",") + " %"


def seconds(amount: float, rating: str, result: str) -> float:
    """Simulated run time: base load, rating class, volume, hand-over to manual review."""
    s = 1.1 + 0.25 * RATINGS.index(rating) + 0.5 * min(1.0, amount / 2_000_000) \
        + (0.4 if result == "REVIEW" else 0.0)
    return round(s, 2)


def stp_decision(req: LoanRequest) -> Decision:
    trail: List[str] = [f"Workflow gestartet: Antrag über {_eur(req.amount)}"]

    # Step 1: check rating
    rating_ok = req.rating in ("A", "B")
    trail.append(f"Rating {req.rating} → {'ok' if rating_ok else 'nicht ok'} (zulässig: A, B)")

    # Step 2: collateral
    collateral_ok = req.collateral_ratio >= MIN_COLLATERAL
    trail.append(f"Besicherungsquote {_pct(req.collateral_ratio)} → {'ok' if collateral_ok else 'nicht ok'} "
                 f"(Mindestquote {_pct(MIN_COLLATERAL)})")

    # Step 3: automatic decision
    if rating_ok and collateral_ok:
        result = "APPROVE"
    elif req.rating == "C":
        result = "DECLINE"
    else:
        result = "REVIEW"
    trail.append(f"Entscheidung: {LABELS[result]} ({result})")

    return Decision(req.id, result, seconds(req.amount, req.rating, result), trail)


def demo() -> List[Decision]:
    return [stp_decision(r) for r in [
        LoanRequest("L-1001", 250_000, "A", 0.8),
        LoanRequest("L-1002", 500_000, "C", 0.3),
        LoanRequest("L-1003", 150_000, "B", 0.4),
    ]]


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")  # Windows: umlauts/arrows even with redirected output
    for d in demo():
        print(f"{d.request_id}: {d.result} in {d.seconds}s")
        for step in d.trail:
            print(f"   - {step}")
