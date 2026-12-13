package io.riskplatform.products.defaultscoring;

import java.util.List;
import java.util.Map;

/**
 * JSON structures of the API {@code /api/default-scoring}. Probabilities 0..1; contributions, weights and bias in log-odds.
 * Risk band: {@code LOW} (p &lt; 5%), {@code ELEVATED} (5% ≤ p &lt; 20%), {@code HIGH} (p ≥ 20%).
 * Features: {@code daysPastDue}, {@code cancellations}, {@code lateRatio}.
 */
public final class DefaultScoringDtos {

    private DefaultScoringDtos() {}

    /**
     * Existing endpoint {@code GET /predictions}.
     *
     * @param contributions contributions in log-odds per feature, keys "days_past_due", "cancellations", "late_ratio"
     */
    public record Prediction(String company, double defaultProbability, Map<String, Double> contributions,
                             boolean explainable) {}

    /** {@code GET /portfolio}: monitored companies, model card and history. */
    public record Portfolio(Kpis kpis, Model model, List<Company> companies) {}

    /**
     * @param companies      monitored companies
     * @param highRisk       companies in band HIGH
     * @param avgProbability mean default probability 0..1
     * @param earlyWarnings  companies whose risk band worsened during the observation period (12 weeks)
     */
    public record Kpis(int companies, int highRisk, double avgProbability, int earlyWarnings) {}

    /**
     * Model card.
     *
     * @param bias              intercept in log-odds (-4.2)
     * @param baseProbability   base risk σ(bias) ≈ 1.5%
     * @param elevatedThreshold boundary LOW/ELEVATED (0.05)
     * @param reviewThreshold   boundary ELEVATED/HIGH and threshold for manual review (0.20)
     */
    public record Model(String name, String type, String version, double bias, double baseProbability,
                        List<Weight> weights, double elevatedThreshold, double reviewThreshold) {}

    /** @param weight weight in log-odds per unit; @param unit unit of the feature */
    public record Weight(String feature, String label, double weight, String unit) {}

    /**
     * Current state (CW 46) of a company.
     *
     * @param daysPastDue        average days past due
     * @param cancellations      cancelled orders
     * @param lateRatio          share of late payments 0..1
     * @param logit              risk score in log-odds = bias + sum of the contributions
     * @param defaultProbability default probability 0..1
     * @param band               LOW, ELEVATED or HIGH
     * @param humanReview        manual review required (p ≥ 20%)
     * @param history            12 weeks "KW 35" ... "KW 46"
     */
    public record Company(String company, double daysPastDue, int cancellations, double lateRatio, double logit,
                          double defaultProbability, String band, boolean humanReview,
                          List<Contribution> contributions, List<HistoryPoint> history) {}

    /** Contribution of one feature to the risk score in log-odds (weight × feature value). */
    public record Contribution(String feature, String label, double value) {}

    public record HistoryPoint(String week, double probability) {}

    /**
     * {@code GET /predict}: prediction for one payment history. Every response contains the inputs, the contributions
     * and the model version (traceability).
     */
    public record PredictionResult(Inputs inputs, String modelVersion, double bias, double baseProbability,
                                   List<Contribution> contributions, double logit, double defaultProbability,
                                   String band, boolean humanReview) {}

    public record Inputs(double daysPastDue, int cancellations, double lateRatio) {}

    /**
     * {@code GET /risk-capital}: Basel III IRB Vasicek capital model, Monte-Carlo tail risk &amp; stability metrics.
     */
    public record RiskCapitalResult(RiskCapitalParams parameters, VasicekSummary vasicek,
                                    MonteCarloResult crudeMc, MonteCarloResult antitheticMc,
                                    StabilityMetrics stability) {}

    public record RiskCapitalParams(double confidence, int scenarios, double lgd, double maturityYears) {}

    public record VasicekSummary(double totalEad, double portfolioEl, double vasicekUl, double rwa,
                                 double expectedLossRate, List<ObligorCapital> obligors) {}

    public record ObligorCapital(String company, double ead, double pd, double assetCorrelation,
                                 double maturityAdjustment, double expectedLoss, double vasicekUl, double rwa) {}

    public record MonteCarloResult(int scenarios, double expectedLoss, double var99, double varConfidence,
                                   double esConfidence, double standardError, Double varianceReductionRatio) {}

    public record StabilityMetrics(double psi, String psiStatus, double brierScore, double auroc,
                                   double ksStatistic) {}
}
