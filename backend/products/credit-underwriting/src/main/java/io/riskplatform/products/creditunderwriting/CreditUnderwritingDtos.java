package io.riskplatform.products.creditunderwriting;

import java.util.List;

/**
 * JSON structures of the API {@code /api/credit-underwriting}. Amounts in €, ratios 0..1.
 * Exception: {@code premiumRate} is a percentage (0.8 = 0.8% of the limit).
 */
public final class CreditUnderwritingDtos {

    private CreditUnderwritingDtos() {}

    /**
     * Existing endpoint {@code GET /policies}.
     *
     * @param premiumRate premium rate in percent (0.8 = 0.8%)
     */
    public record Policy(String applicationId, String buyer, double grantedLimit, double premiumRate,
                         boolean autoProcessed) {}

    /** {@code GET /underwriting}: limit applications with metrics and straight-through processing per score band. */
    public record Underwriting(Kpis kpis, List<Application> applications, List<ScoreBand> byScoreBand) {}

    /**
     * @param applications  number of limit applications
     * @param autoRate      straight-through processing rate 0..1
     * @param grantedVolume sum of the granted limits in €
     * @param avgPremium    mean premium rate in percent
     */
    public record Kpis(int applications, double autoRate, double grantedVolume, double avgPremium) {}

    /**
     * @param buyerScore    buyer score 0..100
     * @param grantedLimit  granted limit in € (for manual handling: proposal for the underwriter)
     * @param premiumRate   premium rate in percent
     * @param autoProcessed processed straight through (without an underwriter)
     * @param cappedByScore requested limit above the score cap (score × €5,000)
     * @param reason        reason in German
     */
    public record Application(String applicationId, String buyer, double requestedLimit, double grantedLimit,
                              int buyerScore, double premiumRate, boolean autoProcessed,
                              boolean cappedByScore, String reason) {}

    /** @param band "&lt; 40", "40–59", "60–79" or "≥ 80"; auto/manual = number of applications */
    public record ScoreBand(String band, int auto, int manual) {}

    /**
     * {@code GET /underwrite}: underwriting of one limit application.
     *
     * @param scoreCap      maximum limit that can be underwritten = score × €5,000, in €
     * @param grantedLimit  min(requested, scoreCap) in €
     * @param premiumRate   premium rate in percent (0.8% from score 80, otherwise 1.5%)
     * @param autoProcessed processed straight through: score ≥ 60 and application ≤ €250,000
     * @param cappedByScore the requested limit was capped at scoreCap
     * @param reason        reason in German
     */
    public record Result(double requestedLimit, int buyerScore, double scoreCap, double grantedLimit,
                         double premiumRate, boolean autoProcessed, boolean cappedByScore, String reason) {}
}
