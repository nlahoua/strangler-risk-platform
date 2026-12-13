package io.riskplatform.products.statementanalytics;

import java.util.List;

/**
 * JSON structures of the API {@code /api/statement-analytics}. Amounts in €, equity ratio 0..1;
 * current ratio (current assets / current liabilities) and interest coverage (EBIT / interest expense)
 * are factors (2 decimal places). Rating classes: A, B, C.
 */
public final class StatementAnalyticsDtos {

    private StatementAnalyticsDtos() {}

    /**
     * Existing endpoint {@code GET /analyses}.
     *
     * @param liquidity3rdDegree current ratio ("Liquidität 3. Grades")
     * @param liquidity          deprecated alias of liquidity3rdDegree (only for the old page)
     */
    public record BalanceAnalysis(String company, double equityRatio, Double liquidity3rdDegree, Double liquidity,
                                  Double interestCoverage, String rating) {}

    /** {@code GET /portfolio}: analyzed annual financial statements, peer median and rating distribution. */
    public record Portfolio(Kpis kpis, List<Company> companies, Peer peer, List<RatingCount> ratingDistribution) {}

    /**
     * @param analyses   number of analyzed annual financial statements
     * @param avgMinutes mean lead time from PDF to ratios in minutes
     * @param shareA     share of rating A 0..1
     * @param shareC     share of rating C 0..1
     */
    public record Kpis(int analyses, double avgMinutes, double shareA, double shareC) {}

    /**
     * @param liquidity3rdDegree {@code null} if there are no current liabilities
     * @param interestCoverage   {@code null} if there is no interest expense
     * @param processingMinutes  lead time of the AI-assisted evaluation in minutes
     */
    public record Company(String company, String industry, double equityRatio, Double liquidity3rdDegree,
                          Double interestCoverage, String rating, BalanceSheet balance, int processingMinutes) {}

    /** Balance sheet values in €: equity, total assets, EBIT, interest expense, current assets, current liabilities. */
    public record BalanceSheet(double equity, double totalAssets, double ebit, double interest, double currentAssets,
                               double currentLiab) {}

    /** Median of the portfolio companies per ratio. */
    public record Peer(double equityRatio, double liquidity3rdDegree, double interestCoverage) {}

    public record RatingCount(String rating, int count) {}

    /**
     * {@code GET /analyze}: analysis of one annual financial statement.
     *
     * @param ratingReason   reason in German explaining which threshold decided the rating
     * @param limitingRatios ratios that miss the threshold of the next better class:
     *                       "equityRatio" and/or "liquidity3rdDegree" (empty for rating A)
     * @param thresholds     minimum values per rating class (A, B; otherwise C). Interest coverage is reported,
     *                       but does not feed into the rating in the demonstrator.
     */
    public record Analysis(BalanceSheet balance, double equityRatio, Double liquidity3rdDegree, Double interestCoverage,
                           String rating, String ratingReason, List<String> limitingRatios,
                           List<Threshold> thresholds) {}

    /** Minimum values for one rating class. */
    public record Threshold(String rating, double minEquityRatio, double minLiquidity3rdDegree) {}

    /** {@code GET /altman-z}: Altman Z''-score, implied 1Y logistic PD &amp; exact counterfactual equity injection. */
    public record AltmanZResult(BalanceSheet balance, double retainedEarnings, double x1, double x2, double x3, double x4,
                                double zScore, String zone, double impliedPd1y, Double interestCoverage,
                                double icrModifier, double adjustedZScore, double targetSafeThreshold,
                                double counterfactualEquityInjection, double zScoreAfterInjection) {}
}
