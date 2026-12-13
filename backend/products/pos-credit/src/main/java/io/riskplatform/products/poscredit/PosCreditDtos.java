package io.riskplatform.products.poscredit;

import java.util.List;

/** JSON structures of the API {@code /api/pos-credit}. Amounts in €, ratios 0..1. */
public final class PosCreditDtos {

    private PosCreditDtos() {}

    /**
     * Existing endpoint {@code GET /pos}: sample decisions at the goods counter.
     *
     * @param customerLimit construction site limit in €
     * @param result        "freigegeben" (approved) or "abgelehnt (Limit überschritten)" (rejected, limit exceeded)
     */
    public record PosDecision(String site, double amount, double customerLimit, String result) {}

    /** {@code GET /sites}: construction site limits and POS requests of the simulated business day. */
    public record Sites(Kpis kpis, List<Site> sites, List<HourlyRequests> hourly) {}

    /**
     * @param requestsToday  POS requests today (7 am to 5 pm)
     * @param approvalRate   share of approved requests 0..1
     * @param avgResponseMs  mean response time of the credit check in ms
     * @param sitesNearLimit sites with a utilization ≥ 80%
     */
    public record Kpis(int requestsToday, double approvalRate, double avgResponseMs, int sitesNearLimit) {}

    /**
     * State after the simulated business day.
     *
     * @param limit       construction site limit in €
     * @param used        used (open items + purchases approved today) in €
     * @param available   available = limit - used, in €
     * @param utilization used / limit
     */
    public record Site(String site, String customer, double limit, double used, double available,
                       double utilization) {}

    /** @param hour full hour 7..17 (requests from hour:00 to hour:59) */
    public record HourlyRequests(int hour, int approved, int declined) {}

    /**
     * {@code GET /check}: checks a basket against the available construction site limit.
     *
     * @param approved       approved if amount ≤ available
     * @param result         "freigegeben" (approved) or "abgelehnt (Limit überschritten)" (rejected, limit exceeded)
     * @param remainingAfter available limit after the purchase (unchanged if rejected) in €
     */
    public record Check(String site, String customer, double amount, double limit, double used,
                        double available, boolean approved, String result, double remainingAfter) {}
}
