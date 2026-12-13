package io.riskplatform.products.tradecredit;

import java.util.List;

/** JSON structures of the API {@code /api/trade-credit}. Amounts in €, ratios 0..1. */
public final class TradeCreditDtos {

    private TradeCreditDtos() {}

    /**
     * Existing endpoint {@code GET /credit-limits}: credit decision per debtor of the portfolio.
     *
     * @param limit    granted credit limit in € (0 if rejected)
     * @param approved credit approval granted
     * @param reason   reason in German
     */
    public record CreditDecision(String customer, int score, int daysOverdue,
                                 double limit, boolean approved, String reason) {}

    /**
     * {@code GET /evaluate}: credit limit in real time (rule of thumb, not production logic).
     *
     * @param revenue         annual revenue in € (input)
     * @param score           credit bureau score 0..100 (input)
     * @param daysOverdue     days overdue from the payment experience (input)
     * @param base            base value: 10% of the annual revenue in €
     * @param scoreFactor     creditworthiness factor = score / 100
     * @param paymentFactor   payment factor = max(0, 1 - days overdue / 90)
     * @param calculatedLimit calculated limit = base · scoreFactor · paymentFactor in €
     * @param limit           granted limit in €: the calculated limit if approved, otherwise 0
     * @param approved        approved if score ≥ 50 and less than 90 days overdue
     * @param reason          reason for the decision in German
     */
    public record Evaluation(double revenue, int score, int daysOverdue, double base,
                             double scoreFactor, double paymentFactor, double calculatedLimit,
                             double limit, boolean approved, String reason) {}

    /** {@code GET /portfolio}: debtor portfolio with metrics and aging of the receivables. */
    public record Portfolio(Kpis kpis, List<Debtor> debtors, List<AgingBucket> aging) {}

    /**
     * @param debtors       number of debtors
     * @param totalExposure total open receivables in €
     * @param totalLimit    sum of the granted limits in €
     * @param utilization   limit utilization of the portfolio = totalExposure / totalLimit
     * @param overdueShare  share of overdue receivables in the total (from the aging structure)
     * @param blocked       number of blocked debtors (no credit approval)
     */
    public record Kpis(int debtors, double totalExposure, double totalLimit, double utilization,
                       double overdueShare, int blocked) {}

    /**
     * @param revenue     annual revenue in €
     * @param score       credit bureau score 0..100
     * @param daysOverdue days overdue from the payment experience
     * @param exposure    open receivables in €
     * @param limit       granted credit limit in € (0 if blocked)
     * @param utilization exposure / limit; {@code null} if the limit is 0 (blocked debtor)
     * @param approved    credit approval granted; {@code false} = blocked
     */
    public record Debtor(String customer, String industry, double revenue, int score, int daysOverdue,
                         double exposure, double limit, Double utilization, boolean approved) {}

    /**
     * @param bucket "nicht fällig", "1–30 Tage", "31–60 Tage", "61–90 Tage", "> 90 Tage" (not due, 1-30 days, ...)
     * @param amount open receivables in this aging bucket in €; the sum over all buckets is totalExposure
     */
    public record AgingBucket(String bucket, double amount) {}
}
