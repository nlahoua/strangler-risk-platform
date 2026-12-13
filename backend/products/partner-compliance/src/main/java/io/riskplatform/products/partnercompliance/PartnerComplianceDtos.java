package io.riskplatform.products.partnercompliance;

import java.util.List;

/**
 * JSON structures of the API {@code /api/partner-compliance}. Similarities and ratios 0..1.
 * List types: {@code PEP}, {@code SANCTIONS}, {@code WATCHLIST}. Screening status: {@code HIT} (match, ≥ 85%),
 * {@code POSSIBLE} (possible match, 70-85%, manual clarification), {@code CLEAR} (no findings).
 * LkSG risk classes: {@code LOW}, {@code MEDIUM}, {@code HIGH}.
 */
public final class PartnerComplianceDtos {

    private PartnerComplianceDtos() {}

    /** Existing endpoint {@code GET /screenings}; {@code listType} is "CLEAN" without a match. */
    public record ScreeningResult(String name, String country, boolean matched, String listType) {}

    /** {@code GET /monitoring}: ongoing monitoring of the business partners. */
    public record Monitoring(Kpis kpis, List<Partner> partners, List<ListCount> byList, List<RiskCount> lksg) {}

    /**
     * @param checked   screened business partners
     * @param hits      matches (status HIT)
     * @param hitRate   hits / checked
     * @param openCases cases to clarify: matches and possible matches (HIT + POSSIBLE)
     */
    public record Kpis(int checked, int hits, double hitRate, int openCases) {}

    /**
     * @param country      ISO 3166 country code
     * @param sector       industry (feeds into the LkSG risk class)
     * @param matched      match (similarity ≥ 85%)
     * @param status       HIT, POSSIBLE or CLEAR
     * @param listType     list type of the most similar entry for HIT/POSSIBLE, otherwise {@code null}
     * @param closestEntry most similar list entry for HIT/POSSIBLE, otherwise {@code null}
     * @param similarity   highest similarity to any list entry 0..1
     * @param lksgRisk     LOW, MEDIUM or HIGH
     */
    public record Partner(String name, String country, String sector, boolean matched, String status,
                          String listType, String closestEntry, double similarity, String lksgRisk) {}

    /** Matches (HIT) per list type. */
    public record ListCount(String listType, int count) {}

    /** Business partners per LkSG risk class. */
    public record RiskCount(String risk, int count) {}

    /**
     * {@code GET /screen}: screens a name against the (fictitious) sanctions/PEP list.
     *
     * @param normalized      normalized search term (lower case, without punctuation and legal forms)
     * @param threshold       match threshold (0.85)
     * @param reviewThreshold threshold for a "possible match" (0.70)
     * @param bestMatch       most similar candidate or {@code null}
     * @param candidates      up to three candidates with similarity ≥ 0.5, in descending order
     */
    public record Screening(String query, String country, String normalized, boolean matched, String status,
                            double threshold, double reviewThreshold, Candidate bestMatch,
                            List<Candidate> candidates) {}

    public record Candidate(String entry, String listType, double similarity) {}

    /** Metric breakdown for advanced fuzzy + phonetic sanctions/PEP screening. */
    public record MetricBreakdown(double levenshtein, double damerauLevenshtein, double jaroWinkler,
                                  double tokenSet, double phoneticScore, double hybridScore,
                                  String queryPhonetic, String candidatePhonetic) {}

    public record AdvancedCandidate(String entry, String listType, String normalized, MetricBreakdown metrics) {}

    /** {@code GET /screen-advanced}: multi-metric screening with Damerau-Levenshtein, Jaro-Winkler, Token-Set &amp; Kölner Phonetik. */
    public record AdvancedScreening(String query, String country, String normalized, boolean matched, String status,
                                    double threshold, double reviewThreshold, Candidate bestMatch,
                                    MetricBreakdown metrics, List<AdvancedCandidate> candidates) {}
}
