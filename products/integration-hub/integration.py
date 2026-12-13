"""Core Integration Hub - Core Integration Hub (data transformation).

Simulates: SAP IDoc (XML-like) → canonical Core Risk model → credit bureau request (REST).
The simulated score is derived deterministically from the name:
40 + (sum of the character codes mod 56), i.e. 40..95.
Equivalent to backend/.../integrationhub/IntegrationHubService.java.
"""
from dataclasses import dataclass
from typing import Dict, List


@dataclass
class Idoc:
    """Simplified SAP IDoc (debtor)."""
    debtor_no: str
    name: str
    amount: float


def transform(idoc: Idoc) -> Dict:
    """Mapping to the canonical Core Risk model."""
    return {
        "customer": {"id": idoc.debtor_no, "name": idoc.name},
        "exposure": round(idoc.amount, 2),
        "source": "SAP",
    }


def agency_score(name: str) -> int:
    return 40 + sum(ord(c) for c in name) % 56


def recommendation(score: int) -> str:
    if score >= 70:
        return "kreditwürdig"
    return "eingeschränkt kreditwürdig" if score >= 50 else "nicht kreditwürdig"


def query_credit_agency(canonical_model: Dict, provider: str = "Creditreform") -> Dict:
    """Simulated credit bureau request (one of 45+)."""
    name = canonical_model["customer"]["name"]
    score = agency_score(name)
    return {
        "provider": provider,
        "customer": name,
        "score": score,
        "recommendation": recommendation(score),
    }


def demo() -> List[Dict]:
    idocs = [Idoc("DE-1001", "Handel Nord GmbH", 120_000),
             Idoc("DE-1002", "Bau Süd AG", 340_000)]
    out = []
    for i in idocs:
        m = transform(i)
        r = query_credit_agency(m)
        out.append({"idoc": i.debtor_no, "canonical": m, "agency": r})
    return out


if __name__ == "__main__":
    for o in demo():
        print(f"{o['idoc']}: {o['canonical']['customer']['name']} "
              f"-> {o['agency']['provider']} Score={o['agency']['score']} ({o['agency']['recommendation']})")
