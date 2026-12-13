package io.riskplatform.products.partnercompliance;

import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.common.ValidationException;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.AdvancedCandidate;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.AdvancedScreening;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Candidate;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Kpis;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.ListCount;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.MetricBreakdown;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Monitoring;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Partner;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.RiskCount;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.ScreeningResult;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Screening;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Partner Screening - sanctions list/PEP screening (ported from {@code products/partner-compliance/screening.py}).
 * <p>
 * Fuzzy matching: normalization (lower case, ä/ö/ü/ß → ae/oe/ue/ss, strip punctuation, collapse
 * whitespace, drop legal forms such as GmbH/AG/Ltd/Limited), similarity =
 * 1 - Levenshtein distance / length of the longer name. Match from 85%, possible match from 70%.
 */
@Service
public class PartnerComplianceService {

    public static final double MATCH_THRESHOLD = 0.85;
    public static final double REVIEW_THRESHOLD = 0.70;
    public static final double CANDIDATE_THRESHOLD = 0.50;
    public static final int MAX_CANDIDATES = 3;
    public static final String HIT = "HIT";
    public static final String POSSIBLE = "POSSIBLE";
    public static final String CLEAR = "CLEAR";
    public static final List<String> LIST_TYPES = List.of("PEP", "SANCTIONS", "WATCHLIST");
    public static final List<String> RISKS = List.of("LOW", "MEDIUM", "HIGH");

    /** Legal forms that are ignored when matching. */
    public static final Set<String> LEGAL_FORMS = Set.of("gmbh", "mbh", "ag", "kg", "kgaa", "ohg", "ug", "se",
            "co", "ltd", "limited", "inc", "llc", "plc", "corp", "sa", "bv", "nv");

    /** Countries with a low country risk (assumption for the demonstrator: EU/EEA, CH, GB, US, CA, JP, AU, NZ). */
    private static final Set<String> LOW_RISK_COUNTRIES = Set.of("DE", "AT", "CH", "NL", "BE", "LU", "FR", "IT",
            "ES", "PT", "DK", "SE", "FI", "NO", "IS", "LI", "IE", "GB", "PL", "CZ", "SK", "SI", "HU", "EE", "LV",
            "LT", "CY", "MT", "GR", "HR", "RO", "BG", "US", "CA", "JP", "AU", "NZ");
    /** Industry risk (assumption for the demonstrator). */
    private static final Set<String> HIGH_RISK_SECTORS = Set.of("Rohstoffhandel", "Textil", "Bergbau");
    private static final Set<String> MEDIUM_RISK_SECTORS = Set.of("Logistik", "Bau", "Chemie/Pharma",
            "Metallverarbeitung", "Landwirtschaft");

    private final PartnerComplianceStore store;

    /** With the seed data in memory (unit tests). */
    public PartnerComplianceService() {
        this(new InMemoryPartnerComplianceStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public PartnerComplianceService(PartnerComplianceStore store) {
        this.store = store;
    }

    /** Normalizes a name for matching, e.g. "Shadow-Trading Ltd." → "shadow trading". */
    public static String normalize(String name) {
        String s = name.toLowerCase(Locale.ROOT)
                .replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss");
        s = s.replaceAll("[^\\p{L}\\p{N}\\s]", " ");
        return Arrays.stream(s.trim().split("\\s+"))
                .filter(t -> !t.isEmpty() && !LEGAL_FORMS.contains(t))
                .collect(Collectors.joining(" "));
    }

    /** Levenshtein distance over Unicode code points. */
    public static int levenshtein(String a, String b) {
        int[] x = a.codePoints().toArray();
        int[] y = b.codePoints().toArray();
        int[] prev = new int[y.length + 1];
        int[] cur = new int[y.length + 1];
        for (int j = 0; j <= y.length; j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= x.length; i++) {
            cur[0] = i;
            for (int j = 1; j <= y.length; j++) {
                int cost = x[i - 1] == y[j - 1] ? 0 : 1;
                cur[j] = Math.min(Math.min(prev[j] + 1, cur[j - 1] + 1), prev[j - 1] + cost);
            }
            int[] t = prev;
            prev = cur;
            cur = t;
        }
        return prev[y.length];
    }

    /** Similarity of two already normalized names: 1 - Levenshtein / length of the longer name. */
    public static double similarity(String a, String b) {
        int max = Math.max(a.codePointCount(0, a.length()), b.codePointCount(0, b.length()));
        return max == 0 ? 1.0 : 1.0 - (double) levenshtein(a, b) / max;
    }

    static String status(double similarity) {
        if (similarity >= MATCH_THRESHOLD) {
            return HIT;
        }
        return similarity >= REVIEW_THRESHOLD ? POSSIBLE : CLEAR;
    }

    /** Country risk LOW/MEDIUM combined with the industry risk; the higher one prevails. */
    static String lksgRisk(String country, String sector) {
        int countryRisk = LOW_RISK_COUNTRIES.contains(country) ? 0 : 1;
        int sectorRisk = HIGH_RISK_SECTORS.contains(sector) ? 2 : MEDIUM_RISK_SECTORS.contains(sector) ? 1 : 0;
        return RISKS.get(Math.max(countryRisk, sectorRisk));
    }

    /** Screening with input validation. */
    public Screening screen(String name, String country) {
        String n = Params.text("name", name);
        String c = Params.pattern("country", country, "[A-Za-z]{2}", "zweistelliger ISO-Ländercode, z. B. DE")
                .toUpperCase(Locale.ROOT);
        if (normalize(n).isEmpty()) {
            throw new ValidationException("Parameter „name“ enthält nach dem Entfernen von Rechtsformen und Satzzeichen keinen Namen.");
        }
        return run(n, c, store.load().watchlist());
    }

    private record Scored(PartnerComplianceStore.Entry entry, double similarity) {}

    static Screening run(String name, String country, List<PartnerComplianceStore.Entry> watchlist) {
        String q = normalize(name);
        List<Scored> ranked = watchlist.stream()
                .map(e -> new Scored(e, similarity(q, normalize(e.name()))))
                .sorted(Comparator.comparingDouble(Scored::similarity).reversed()
                        .thenComparing(s -> s.entry().name()))
                .toList();
        List<Candidate> candidates = ranked.stream()
                .filter(s -> s.similarity() >= CANDIDATE_THRESHOLD)
                .limit(MAX_CANDIDATES)
                .map(s -> new Candidate(s.entry().name(), s.entry().listType(), Num.round4(s.similarity())))
                .toList();
        double best = ranked.isEmpty() ? 0.0 : ranked.get(0).similarity();
        String status = status(best);
        return new Screening(name, country, q, HIT.equals(status), status, MATCH_THRESHOLD, REVIEW_THRESHOLD,
                candidates.isEmpty() ? null : candidates.get(0), candidates);
    }

    /** Highest similarity (also below 0.5) for the partner overview. */
    private static Scored closest(String name, List<PartnerComplianceStore.Entry> watchlist) {
        String q = normalize(name);
        return watchlist.stream()
                .map(e -> new Scored(e, similarity(q, normalize(e.name()))))
                .max(Comparator.comparingDouble(Scored::similarity))
                .orElseThrow();
    }

    /** Read model built from a data set; public for simulation and tests. */
    public static Monitoring buildMonitoring(PartnerComplianceStore.Data data) {
        List<Partner> partners = data.partners().stream().map(p -> {
            Scored best = closest(p.name(), data.watchlist());
            // A clarification by compliance overrides the automatic matching
            String status = PartnerComplianceStore.CLEARED.equals(p.review()) ? CLEAR
                    : PartnerComplianceStore.CONFIRMED.equals(p.review()) ? HIT : status(best.similarity());
            boolean flagged = !CLEAR.equals(status);
            return new Partner(p.name(), p.country(), p.sector(), HIT.equals(status), status,
                    flagged ? best.entry().listType() : null, flagged ? best.entry().name() : null,
                    Num.round4(best.similarity()), lksgRisk(p.country(), p.sector()));
        }).toList();

        int hits = (int) partners.stream().filter(Partner::matched).count();
        int open = (int) partners.stream().filter(p -> !CLEAR.equals(p.status())).count();
        List<ListCount> byList = LIST_TYPES.stream().map(t -> new ListCount(t,
                (int) partners.stream().filter(p -> p.matched() && t.equals(p.listType())).count())).toList();
        List<RiskCount> lksg = RISKS.stream().map(r -> new RiskCount(r,
                (int) partners.stream().filter(p -> r.equals(p.lksgRisk())).count())).toList();
        Kpis kpis = new Kpis(partners.size(), hits, Num.round4(hits / (double) partners.size()), open);
        return new Monitoring(kpis, partners, byList, lksg);
    }

    public Monitoring monitoring() {
        return buildMonitoring(store.load());
    }

    /** Existing endpoint: screening results of the partners in the old format. */
    public List<ScreeningResult> screenings() {
        return monitoring().partners().stream()
                .map(p -> new ScreeningResult(p.name(), p.country(), p.matched(), p.matched() ? p.listType() : "CLEAN"))
                .toList();
    }

    // -------------------------------------------------------------------------
    // Advanced Screening: OSA Damerau-Levenshtein, Jaro-Winkler, Token-Set, Kölner Phonetik
    // -------------------------------------------------------------------------

    /** Optimal String Alignment (restricted Damerau-Levenshtein) distance over Unicode code points. */
    public static int damerauLevenshteinOsa(String a, String b) {
        int[] x = a.codePoints().toArray();
        int[] y = b.codePoints().toArray();
        int n = x.length;
        int m = y.length;
        int[][] dp = new int[n + 1][m + 1];
        for (int i = 0; i <= n; i++) {
            dp[i][0] = i;
        }
        for (int j = 0; j <= m; j++) {
            dp[0][j] = j;
        }
        for (int i = 1; i <= n; i++) {
            for (int j = 1; j <= m; j++) {
                int cost = x[i - 1] == y[j - 1] ? 0 : 1;
                int val = Math.min(Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1), dp[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && x[i - 1] == y[j - 2] && x[i - 2] == y[j - 1]) {
                    val = Math.min(val, dp[i - 2][j - 2] + cost);
                }
                dp[i][j] = val;
            }
        }
        return dp[n][m];
    }

    /** Normalized OSA Damerau-Levenshtein similarity in [0, 1]. */
    public static double damerauLevenshteinSimilarity(String a, String b) {
        int max = Math.max(a.codePointCount(0, a.length()), b.codePointCount(0, b.length()));
        return max == 0 ? 1.0 : 1.0 - (double) damerauLevenshteinOsa(a, b) / max;
    }

    /** Jaro-Winkler similarity (p = 0.1, max prefix length 4) over Unicode code points. */
    public static double jaroWinkler(String a, String b) {
        int[] x = a.codePoints().toArray();
        int[] y = b.codePoints().toArray();
        int la = x.length;
        int lb = y.length;
        if (la == 0 && lb == 0) {
            return 1.0;
        }
        if (la == 0 || lb == 0) {
            return 0.0;
        }
        int matchWindow = Math.max(0, Math.max(la, lb) / 2 - 1);
        boolean[] aMatched = new boolean[la];
        boolean[] bMatched = new boolean[lb];
        int matches = 0;
        for (int i = 0; i < la; i++) {
            int lo = Math.max(0, i - matchWindow);
            int hi = Math.min(lb, i + matchWindow + 1);
            for (int j = lo; j < hi; j++) {
                if (!bMatched[j] && x[i] == y[j]) {
                    aMatched[i] = true;
                    bMatched[j] = true;
                    matches++;
                    break;
                }
            }
        }
        if (matches == 0) {
            return 0.0;
        }
        int k = 0;
        int transpositions = 0;
        for (int i = 0; i < la; i++) {
            if (aMatched[i]) {
                while (!bMatched[k]) {
                    k++;
                }
                if (x[i] != y[k]) {
                    transpositions++;
                }
                k++;
            }
        }
        double jaro = ((double) matches / la + (double) matches / lb + (matches - transpositions / 2.0) / matches) / 3.0;
        int prefix = 0;
        int maxPref = Math.min(4, Math.min(la, lb));
        for (int i = 0; i < maxPref; i++) {
            if (x[i] == y[i]) {
                prefix++;
            } else {
                break;
            }
        }
        return jaro + prefix * 0.1 * (1.0 - jaro);
    }

    /** Order-invariant Jaccard similarity over whitespace-split normalized tokens. */
    public static double tokenSetSimilarity(String a, String b) {
        Set<String> ta = Arrays.stream(a.trim().split("\\s+")).filter(t -> !t.isEmpty()).collect(Collectors.toSet());
        Set<String> tb = Arrays.stream(b.trim().split("\\s+")).filter(t -> !t.isEmpty()).collect(Collectors.toSet());
        if (ta.isEmpty() && tb.isEmpty()) {
            return 1.0;
        }
        if (ta.isEmpty() || tb.isEmpty()) {
            return 0.0;
        }
        Set<String> intersection = new HashSet<>(ta);
        intersection.retainAll(tb);
        Set<String> union = new HashSet<>(ta);
        union.addAll(tb);
        return (double) intersection.size() / union.size();
    }

    /** Kölner Phonetik (Postel 1969) phonetic code for a single token. */
    public static String colognePhonetic(String token) {
        if (token == null || token.isEmpty()) {
            return "";
        }
        String s = token.replace("ß", "SS").replace("ẞ", "SS")
                .toUpperCase(Locale.ROOT)
                .replace("Ä", "AE").replace("Ö", "OE").replace("Ü", "UE")
                .replaceAll("[^A-Z]", "");
        if (s.isEmpty()) {
            return "";
        }
        StringBuilder raw = new StringBuilder();
        int n = s.length();
        for (int i = 0; i < n; i++) {
            char ch = s.charAt(i);
            char prev = i > 0 ? s.charAt(i - 1) : '\0';
            char nxt = i + 1 < n ? s.charAt(i + 1) : '\0';
            switch (ch) {
                case 'A', 'E', 'I', 'J', 'O', 'U', 'Y' -> raw.append('0');
                case 'H' -> { /* ignored */ }
                case 'B' -> raw.append('1');
                case 'P' -> raw.append(nxt == 'H' ? '3' : '1');
                case 'D', 'T' -> raw.append((nxt == 'C' || nxt == 'S' || nxt == 'Z') ? '8' : '2');
                case 'F', 'V', 'W' -> raw.append('3');
                case 'G', 'K', 'Q' -> raw.append('4');
                case 'C' -> {
                    if (i == 0) {
                        raw.append("AHKLOQRUX".indexOf(nxt) >= 0 ? '4' : '8');
                    } else if (prev == 'S' || prev == 'Z') {
                        raw.append('8');
                    } else if ("AHKOQUX".indexOf(nxt) >= 0) {
                        raw.append('4');
                    } else {
                        raw.append('8');
                    }
                }
                case 'X' -> raw.append((prev == 'C' || prev == 'K' || prev == 'Q') ? "8" : "48");
                case 'L' -> raw.append('5');
                case 'M', 'N' -> raw.append('6');
                case 'R' -> raw.append('7');
                case 'S', 'Z' -> raw.append('8');
                default -> { /* unreachable after A-Z filter */ }
            }
        }
        if (raw.isEmpty()) {
            return "";
        }
        StringBuilder dedup = new StringBuilder();
        dedup.append(raw.charAt(0));
        for (int i = 1; i < raw.length(); i++) {
            char d = raw.charAt(i);
            if (d != dedup.charAt(dedup.length() - 1)) {
                dedup.append(d);
            }
        }
        StringBuilder out = new StringBuilder();
        if (dedup.charAt(0) == '0') {
            out.append('0');
        }
        for (int i = 0; i < dedup.length(); i++) {
            char d = dedup.charAt(i);
            if (d != '0') {
                out.append(d);
            }
        }
        return out.toString();
    }

    public static String phoneticString(String normalizedText) {
        return Arrays.stream(normalizedText.trim().split("\\s+"))
                .filter(t -> !t.isEmpty())
                .map(PartnerComplianceService::colognePhonetic)
                .filter(c -> !c.isEmpty())
                .collect(Collectors.joining(" "));
    }

    public static double phoneticSimilarity(String a, String b) {
        Set<String> pa = Arrays.stream(a.trim().split("\\s+"))
                .filter(t -> !t.isEmpty())
                .map(PartnerComplianceService::colognePhonetic)
                .filter(c -> !c.isEmpty())
                .collect(Collectors.toSet());
        Set<String> pb = Arrays.stream(b.trim().split("\\s+"))
                .filter(t -> !t.isEmpty())
                .map(PartnerComplianceService::colognePhonetic)
                .filter(c -> !c.isEmpty())
                .collect(Collectors.toSet());
        if (pa.isEmpty() && pb.isEmpty()) {
            return 1.0;
        }
        if (pa.isEmpty() || pb.isEmpty()) {
            return 0.0;
        }
        Set<String> intersection = new HashSet<>(pa);
        intersection.retainAll(pb);
        Set<String> union = new HashSet<>(pa);
        union.addAll(pb);
        return (double) intersection.size() / union.size();
    }

    public static MetricBreakdown scorePairAdvanced(String queryNorm, String candidateNorm) {
        double sLev = similarity(queryNorm, candidateNorm);
        double sDl = damerauLevenshteinSimilarity(queryNorm, candidateNorm);
        double sJw = jaroWinkler(queryNorm, candidateNorm);
        double sTok = tokenSetSimilarity(queryNorm, candidateNorm);
        double sPhon = phoneticSimilarity(queryNorm, candidateNorm);
        double sHybrid = Math.max(sDl, 0.45 * sJw + 0.40 * sTok + 0.15 * sPhon);
        return new MetricBreakdown(sLev, sDl, sJw, sTok, sPhon, sHybrid,
                phoneticString(queryNorm), phoneticString(candidateNorm));
    }

    /** Multi-metric screening with input validation. */
    public AdvancedScreening screenAdvanced(String name, String country) {
        String n = Params.text("name", name);
        String c = Params.pattern("country", country, "[A-Za-z]{2}", "zweistelliger ISO-Ländercode, z. B. DE")
                .toUpperCase(Locale.ROOT);
        if (normalize(n).isEmpty()) {
            throw new ValidationException("Parameter „name“ enthält nach dem Entfernen von Rechtsformen und Satzzeichen keinen Namen.");
        }
        return runAdvanced(n, c, store.load().watchlist());
    }

    static AdvancedScreening runAdvanced(String name, String country, List<PartnerComplianceStore.Entry> watchlist) {
        String qNorm = normalize(name);
        List<AdvancedCandidate> ranked = watchlist.stream()
                .map(e -> {
                    String cNorm = normalize(e.name());
                    return new AdvancedCandidate(e.name(), e.listType(), cNorm, scorePairAdvanced(qNorm, cNorm));
                })
                .sorted(Comparator.comparingDouble((AdvancedCandidate ac) -> ac.metrics().hybridScore()).reversed()
                        .thenComparing(AdvancedCandidate::entry))
                .limit(MAX_CANDIDATES)
                .toList();
        AdvancedCandidate best = ranked.get(0);
        double bestScore = best.metrics().hybridScore();
        String st = status(bestScore);
        Candidate bestCandidate = new Candidate(best.entry(), best.listType(), bestScore);
        return new AdvancedScreening(name, country, qNorm, HIT.equals(st), st, MATCH_THRESHOLD, REVIEW_THRESHOLD,
                bestCandidate, best.metrics(), ranked);
    }
}
