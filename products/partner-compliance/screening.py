"""Partner Screening - Partner Screening & Compliance (sanctions list/PEP screening).

Fuzzy matching: normalization (lower case, ä/ö/ü/ß → ae/oe/ue/ss, strip punctuation, collapse
whitespace, drop legal forms), similarity = 1 - Levenshtein / length of the longer
name. Match from 85%, possible match from 70%, candidates from 50% (at most three).

Advanced Screening Engine:
- Optimal String Alignment (Damerau-Levenshtein) similarity S_DL
- Jaro-Winkler similarity S_JW (p = 0.1, max prefix 4)
- Token-Set Jaccard similarity S_tok (order-invariant over normalized tokens)
- Kölner Phonetik (Cologne Phonetics, Postel 1969) & phonetic token-set Jaccard S_phon
- Hybrid score S_hybrid = max(S_DL, 0.45 * S_JW + 0.40 * S_tok + 0.15 * S_phon)
Equivalent to backend/.../partner-compliance/PartnerComplianceService.java.
"""
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set, Tuple

MATCH_THRESHOLD = 0.85
REVIEW_THRESHOLD = 0.70
CANDIDATE_THRESHOLD = 0.50
MAX_CANDIDATES = 3

LEGAL_FORMS = {"gmbh", "mbh", "ag", "kg", "kgaa", "ohg", "ug", "se", "co", "ltd", "limited", "inc",
               "llc", "plc", "corp", "sa", "bv", "nv"}
_UMLAUTS = {"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}

# Simulated sanctions/PEP list (NO real data)
WATCHLIST: List[Tuple[str, str]] = [
    ("Max Mustermann", "PEP"),
    ("Erika Musterfrau", "PEP"),
    ("Hans Beispielmann", "PEP"),
    ("Shadow Trading Ltd", "SANCTIONS"),
    ("Phantom Export Holding AG", "SANCTIONS"),
    ("Nebula Metals Trading LLC", "SANCTIONS"),
    ("Musterreederei Atlantik GmbH", "WATCHLIST"),
    ("Schattenbank Invest Ltd", "WATCHLIST"),
]


@dataclass
class Entity:
    name: str
    country: str


@dataclass
class ScreeningResult:
    name: str
    matched: bool
    status: str                     # HIT, POSSIBLE, CLEAR
    list_type: Optional[str]
    similarity: float
    candidates: List[Tuple[str, str, float]] = field(default_factory=list)


def normalize(name: str) -> str:
    s = name.lower()
    for a, b in _UMLAUTS.items():
        s = s.replace(a, b)
    s = re.sub(r"[^\w\s]|_", " ", s)
    return " ".join(t for t in s.split() if t not in LEGAL_FORMS)


def levenshtein(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def similarity(a: str, b: str) -> float:
    longest = max(len(a), len(b))
    return 1.0 if longest == 0 else 1.0 - levenshtein(a, b) / longest


def damerau_levenshtein_osa(a: str, b: str) -> int:
    """Optimal String Alignment (restricted Damerau-Levenshtein) edit distance."""
    n, m = len(a), len(b)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1):
        dp[i][0] = i
    for j in range(m + 1):
        dp[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            val = min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                val = min(val, dp[i - 2][j - 2] + cost)
            dp[i][j] = val
    return dp[n][m]


def damerau_levenshtein_similarity(a: str, b: str) -> float:
    longest = max(len(a), len(b))
    return 1.0 if longest == 0 else 1.0 - damerau_levenshtein_osa(a, b) / longest


def jaro_winkler(a: str, b: str, prefix_weight: float = 0.1, max_prefix: int = 4) -> float:
    """Jaro-Winkler similarity (p = 0.1, max prefix length 4)."""
    la, lb = len(a), len(b)
    if la == 0 and lb == 0:
        return 1.0
    if la == 0 or lb == 0:
        return 0.0
    match_window = max(0, max(la, lb) // 2 - 1)
    a_matched = [False] * la
    b_matched = [False] * lb
    matches = 0
    for i in range(la):
        lo = max(0, i - match_window)
        hi = min(lb, i + match_window + 1)
        for j in range(lo, hi):
            if not b_matched[j] and a[i] == b[j]:
                a_matched[i] = True
                b_matched[j] = True
                matches += 1
                break
    if matches == 0:
        return 0.0
    k = 0
    transpositions = 0
    for i in range(la):
        if a_matched[i]:
            while not b_matched[k]:
                k += 1
            if a[i] != b[k]:
                transpositions += 1
            k += 1
    jaro = (matches / la + matches / lb + (matches - transpositions / 2.0) / matches) / 3.0
    prefix = 0
    for i in range(min(max_prefix, la, lb)):
        if a[i] == b[i]:
            prefix += 1
        else:
            break
    return jaro + prefix * prefix_weight * (1.0 - jaro)


def token_set_similarity(a: str, b: str) -> float:
    """Order-invariant Jaccard similarity over whitespace-split normalized tokens."""
    ta: Set[str] = {t for t in a.split() if t}
    tb: Set[str] = {t for t in b.split() if t}
    if not ta and not tb:
        return 1.0
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def cologne_phonetic(token: str) -> str:
    """Kölner Phonetik (Postel 1969) phonetic code for a single token."""
    s = token.upper()
    for a, b in (("Ä", "AE"), ("Ö", "OE"), ("Ü", "UE"), ("ß", "SS")):
        s = s.replace(a, b)
    s = re.sub(r"[^A-Z]", "", s)
    if not s:
        return ""
    raw: List[str] = []
    n = len(s)
    for i, ch in enumerate(s):
        prev = s[i - 1] if i > 0 else ""
        nxt = s[i + 1] if i + 1 < n else ""
        if ch in "AEIJOUY":
            code = "0"
        elif ch == "H":
            code = ""
        elif ch == "B":
            code = "1"
        elif ch == "P":
            code = "3" if nxt == "H" else "1"
        elif ch in ("D", "T"):
            code = "8" if nxt in ("C", "S", "Z") else "2"
        elif ch in ("F", "V", "W"):
            code = "3"
        elif ch in ("G", "K", "Q"):
            code = "4"
        elif ch == "C":
            if i == 0:
                code = "4" if nxt in "AHKLOQRUX" else "8"
            elif prev in ("S", "Z"):
                code = "8"
            elif nxt in "AHKOQUX":
                code = "4"
            else:
                code = "8"
        elif ch == "X":
            code = "8" if prev in ("C", "K", "Q") else "48"
        elif ch == "L":
            code = "5"
        elif ch in ("M", "N"):
            code = "6"
        elif ch == "R":
            code = "7"
        elif ch in ("S", "Z"):
            code = "8"
        else:
            code = ""
        raw.append(code)
    digits = "".join(raw)
    if not digits:
        return ""
    dedup = [digits[0]]
    for d in digits[1:]:
        if d != dedup[-1]:
            dedup.append(d)
    first = dedup[0]
    rest = [d for d in dedup[1:] if d != "0"]
    return first + "".join(rest) if first == "0" else "".join(d for d in dedup if d != "0")


def phonetic_string(normalized_text: str) -> str:
    codes = [cologne_phonetic(t) for t in normalized_text.split() if t]
    return " ".join(c for c in codes if c)


def phonetic_similarity(a: str, b: str) -> float:
    pa = {cologne_phonetic(t) for t in a.split() if t} - {""}
    pb = {cologne_phonetic(t) for t in b.split() if t} - {""}
    if not pa and not pb:
        return 1.0
    if not pa or not pb:
        return 0.0
    return len(pa & pb) / len(pa | pb)


def status(sim: float) -> str:
    if sim >= MATCH_THRESHOLD:
        return "HIT"
    return "POSSIBLE" if sim >= REVIEW_THRESHOLD else "CLEAR"


def screen(entity: Entity) -> ScreeningResult:
    q = normalize(entity.name)
    ranked = sorted(((similarity(q, normalize(e)), e, t) for e, t in WATCHLIST),
                    key=lambda x: (-x[0], x[1]))
    candidates = [(e, t, round(s, 4)) for s, e, t in ranked if s >= CANDIDATE_THRESHOLD][:MAX_CANDIDATES]
    best_sim, best_entry, best_type = ranked[0]
    st = status(best_sim)
    return ScreeningResult(entity.name, st == "HIT", st, best_type if st != "CLEAR" else None,
                           round(best_sim, 4), candidates)


def score_pair_advanced(query_norm: str, candidate_norm: str) -> Dict:
    s_lev = similarity(query_norm, candidate_norm)
    s_dl = damerau_levenshtein_similarity(query_norm, candidate_norm)
    s_jw = jaro_winkler(query_norm, candidate_norm)
    s_tok = token_set_similarity(query_norm, candidate_norm)
    s_phon = phonetic_similarity(query_norm, candidate_norm)
    s_hybrid = max(s_dl, 0.45 * s_jw + 0.40 * s_tok + 0.15 * s_phon)
    return {
        "levenshtein": s_lev,
        "damerau_levenshtein": s_dl,
        "jaro_winkler": s_jw,
        "token_set": s_tok,
        "phonetic_score": s_phon,
        "hybrid_score": s_hybrid,
        "query_phonetic": phonetic_string(query_norm),
        "candidate_phonetic": phonetic_string(candidate_norm),
    }


def screen_advanced(entity: Entity, watchlist: Optional[List[Tuple[str, str]]] = None) -> Dict:
    wl = WATCHLIST if watchlist is None else watchlist
    q_norm = normalize(entity.name)
    scored = []
    for entry, list_type in wl:
        c_norm = normalize(entry)
        metrics = score_pair_advanced(q_norm, c_norm)
        scored.append({
            "entry": entry,
            "list_type": list_type,
            "normalized": c_norm,
            "metrics": metrics,
        })
    scored.sort(key=lambda x: (-x["metrics"]["hybrid_score"], x["entry"]))
    top3 = scored[:MAX_CANDIDATES]
    best = top3[0]
    best_score = best["metrics"]["hybrid_score"]
    st = status(best_score)
    return {
        "query": entity.name,
        "country": entity.country.upper(),
        "normalized": q_norm,
        "matched": st == "HIT",
        "status": st,
        "threshold": MATCH_THRESHOLD,
        "review_threshold": REVIEW_THRESHOLD,
        "best_match": {
            "entry": best["entry"],
            "list_type": best["list_type"],
            "similarity": best_score,
        },
        "metrics": best["metrics"],
        "candidates": top3,
    }


def demo() -> List[ScreeningResult]:
    return [screen(e) for e in [
        Entity("Max Mustermann", "DE"),
        Entity("Lindenhof Pharma GmbH", "DE"),
        Entity("Shadow Trading Limited", "GB"),
        Entity("Erika Mustermann", "DE"),
    ]]


if __name__ == "__main__":
    for r in demo():
        label = {"HIT": f"TREFFER ({r.list_type})", "POSSIBLE": f"möglicher Treffer ({r.list_type})",
                 "CLEAR": "unauffällig"}[r.status]
        print(f"{r.name}: {label}, Ähnlichkeit {r.similarity:.0%}")
    adv = screen_advanced(Entity("Mustermann Max", "DE"))
    print(f"Advanced ('Mustermann Max'): {adv['status']} -> {adv['best_match']['entry']} "
          f"(hybrid={adv['metrics']['hybrid_score']:.4f}, phon={adv['metrics']['query_phonetic']})")
