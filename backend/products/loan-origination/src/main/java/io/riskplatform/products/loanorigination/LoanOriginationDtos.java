package io.riskplatform.products.loanorigination;

import java.util.List;

/**
 * JSON structures of the API {@code /api/loan-origination}. Amounts in €, ratios 0..1.
 * Result codes: {@code APPROVE} (approval), {@code REVIEW} (manual review), {@code DECLINE} (rejection).
 */
public final class LoanOriginationDtos {

    private LoanOriginationDtos() {}

    /** Existing endpoint {@code GET /decisions}: STP decisions with audit trail. */
    public record StpDecision(String requestId, double amount, String rating, String result, List<String> trail) {}

    /** {@code GET /pipeline}: application pipeline with metrics and decisions per rating class. */
    public record Pipeline(Kpis kpis, List<Application> applications, List<RatingBreakdown> byRating) {}

    /**
     * @param applications   number of applications
     * @param stpRate        share of applications decided fully automatically (approval or rejection) 0..1
     * @param avgSeconds     mean decision time in seconds
     * @param reviewRate     share of applications in manual review 0..1
     * @param volumeApproved sum of the approved amounts in €
     */
    public record Kpis(int applications, double stpRate, double avgSeconds, double reviewRate,
                       double volumeApproved) {}

    /**
     * @param product         "Kredit", "Leasing" or "Factoring"
     * @param rating          rating class A, B or C
     * @param collateralRatio collateral ratio 0..1
     * @param result          APPROVE, REVIEW or DECLINE
     * @param seconds         simulated decision time in seconds (service promise: under 3 s)
     * @param trail           audit-proof decision path (steps in German)
     */
    public record Application(String requestId, String product, double amount, String rating,
                              double collateralRatio, String result, double seconds, List<String> trail) {}

    /** Number of decisions per result for one rating class. */
    public record RatingBreakdown(String rating, int approve, int review, int decline) {}

    /**
     * {@code GET /decide}: one STP decision.
     *
     * @param ratingOk     check step rating passed (A or B)
     * @param collateralOk check step collateral passed (ratio ≥ 50%)
     * @param result       APPROVE, REVIEW or DECLINE
     * @param seconds      simulated decision time in seconds
     * @param trail        audit-proof decision path (steps in German)
     */
    public record Decision(double amount, String rating, double collateralRatio, boolean ratingOk,
                           boolean collateralOk, String result, double seconds, List<String> trail) {}
}
