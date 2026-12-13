package io.riskplatform.products.syndicatedesk;

import java.util.List;

/** JSON structures of the API {@code /api/syndicate-desk}. Amounts in €, ratios 0..1. */
public final class SyndicateDeskDtos {

    private SyndicateDeskDtos() {}

    /** Existing endpoint {@code GET /allocations}: limit allocation per customer. */
    public record Allocation(String customer, double totalLimit, List<Share> shares) {}

    /** Underwritten share of one insurer in €. */
    public record Share(String insurer, double share) {}

    /** {@code GET /portfolio}: customers allocated one after another against the remaining capacity of the insurers. */
    public record Portfolio(Kpis kpis, List<Insurer> insurers, List<Customer> customers) {}

    /**
     * @param customers     number of customers
     * @param requiredLimit total required limit in €
     * @param covered       covered by insurers in €
     * @param coverageRatio covered / requiredLimit
     */
    public record Kpis(int customers, double requiredLimit, double covered, double coverageRatio) {}

    /**
     * @param capacity    underwriting capacity of the insurer in the program in €
     * @param allocated   allocated in €
     * @param free        free = capacity - allocated, in €
     * @param utilization allocated / capacity
     */
    public record Insurer(String insurer, double capacity, double allocated, double free, double utilization) {}

    /** @param uncovered uninsured remainder in € */
    public record Customer(String customer, double requiredLimit, double covered, double uncovered,
                           List<Share> shares) {}

    /**
     * {@code GET /allocate}: allocation of an additional limit to the capacity left after the portfolio.
     *
     * @param maxSharePerInsurer maximum share of one insurer in the request (0.5)
     * @param shares             share per insurer and the capacity remaining afterwards
     */
    public record AllocationResult(double totalLimit, double covered, double uncovered, double maxSharePerInsurer,
                                   List<InsurerShare> shares) {}

    /** @param capacityLeft free capacity of the insurer after this allocation in € */
    public record InsurerShare(String insurer, double share, double capacityLeft) {}

    /** Per-insurer breakdown of baseline water-filling vs. KKT-optimal convex allocation. */
    public record OptimizedInsurerShare(String insurer, double bpsRate, double freeCapacity, double upperBound,
                                        double baselineShare, double optimizedShare, double capacityLeft) {}

    /**
     * {@code GET /optimize}: convex quadratic concentration-penalized syndicate allocation via 80-iteration KKT dual bisection.
     */
    public record OptimizationResult(double totalLimit, double riskAversion, double covered, double uncovered,
                                     double maxSharePerInsurer, double dualMultiplierNu, double kktResidual,
                                     double baselineWeightedAvgBps, double optimizedWeightedAvgBps,
                                     double premiumSavingsBps, double premiumSavingsEur,
                                     double baselineHhi, double optimizedHhi,
                                     double baselineEffectiveInsurers, double optimizedEffectiveInsurers,
                                     List<OptimizedInsurerShare> shares) {}
}
