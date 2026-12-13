package io.riskplatform.products.syndicatedesk;

import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Allocation;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.AllocationResult;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Customer;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Insurer;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.InsurerShare;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Kpis;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.OptimizationResult;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.OptimizedInsurerShare;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Portfolio;
import io.riskplatform.products.syndicatedesk.SyndicateDeskDtos.Share;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Multi-Insurer Desk - multi-insurer management (ported from {@code products/syndicate-desk/multi_insurer.py}).
 * <p>
 * Allocation: proportional to the free capacity of the insurers, at most 50% of the request per insurer
 * and never above its free capacity. Whatever an insurer does not underwrite because of these limits is
 * redistributed proportionally to the others; whatever nobody can underwrite stays uncovered.
 */
@Service
public class SyndicateDeskService {

    public static final double MAX_SHARE = 0.5;
    public static final double MAX_LIMIT = 100_000_000;
    public static final List<String> INSURERS = List.of("Allianz Trade", "Coface", "Atradius");
    private final SyndicateDeskStore store;

    /** With the seed data in memory (unit tests). */
    public SyndicateDeskService() {
        this(new InMemorySyndicateDeskStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public SyndicateDeskService(SyndicateDeskStore store) {
        this.store = store;
    }

    /** Portfolio and the free capacity per insurer that remains afterwards. */
    public record State(Portfolio portfolio, double[] freeAfterPortfolio) {}

    /** Read model built from the data set: customers in their order, allocated against the free capacity. */
    public static State build(SyndicateDeskStore.Data data) {
        List<String> names = data.insurers().stream().map(SyndicateDeskStore.InsurerInput::insurer).toList();
        double[] capacity = data.insurers().stream().mapToDouble(SyndicateDeskStore.InsurerInput::capacity).toArray();
        double[] free = capacity.clone();
        List<Customer> customers = new ArrayList<>();
        double required = 0;
        double covered = 0;
        for (SyndicateDeskStore.CustomerInput c : data.customers()) {
            double[] shares = allocate(c.requiredLimit(), free);
            List<Share> list = new ArrayList<>();
            double sum = 0;
            for (int i = 0; i < shares.length; i++) {
                list.add(new Share(names.get(i), shares[i]));
                free[i] = Math.max(0, Num.round2(free[i] - shares[i]));
                sum += shares[i];
            }
            double cov = Num.round2(sum);
            customers.add(new Customer(c.customer(), c.requiredLimit(), cov, Num.round2(c.requiredLimit() - cov),
                    List.copyOf(list)));
            required += c.requiredLimit();
            covered += cov;
        }
        List<Insurer> insurers = new ArrayList<>();
        for (int i = 0; i < capacity.length; i++) {
            double allocated = Num.round2(capacity[i] - free[i]);
            insurers.add(new Insurer(names.get(i), capacity[i], allocated, free[i], Num.round4(allocated / capacity[i])));
        }
        Kpis kpis = new Kpis(customers.size(), Num.round2(required), Num.round2(covered),
                required == 0 ? 1.0 : Num.round4(covered / required));
        return new State(new Portfolio(kpis, List.copyOf(insurers), List.copyOf(customers)), free);
    }

    /**
     * Capped proportional allocation. Returns the share per insurer (rounded to the cent) in the
     * order of {@code free}.
     */
    public static double[] allocate(double total, double[] free) {
        int n = free.length;
        double[] cap = new double[n];
        double[] alloc = new double[n];
        List<Integer> active = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            cap[i] = Math.min(Math.max(0, free[i]), MAX_SHARE * total);
            if (cap[i] > 0) {
                active.add(i);
            }
        }
        double remaining = total;
        while (remaining > 1e-9 && !active.isEmpty()) {
            double activeFree = 0;
            for (int i : active) {
                activeFree += free[i];
            }
            List<Integer> saturated = new ArrayList<>();
            double[] tentative = new double[n];
            for (int i : active) {
                tentative[i] = remaining * free[i] / activeFree;
                if (alloc[i] + tentative[i] >= cap[i] - 1e-9) {
                    saturated.add(i);
                }
            }
            if (saturated.isEmpty()) {
                for (int i : active) {
                    alloc[i] += tentative[i];
                }
                remaining = 0;
            } else {
                for (int i : saturated) {
                    remaining -= cap[i] - alloc[i];
                    alloc[i] = cap[i];
                }
                active.removeAll(saturated);
            }
        }
        double[] out = new double[n];
        for (int i = 0; i < n; i++) {
            out[i] = Num.round2(alloc[i]);
        }
        return out;
    }

    public Portfolio portfolio() {
        return build(store.load()).portfolio();
    }

    /** Allocates an additional limit against the capacity remaining after the portfolio. */
    public AllocationResult allocateAdditional(double totalLimit) {
        Params.positive("totalLimit", totalLimit, MAX_LIMIT);
        return allocateAgainst(totalLimit, build(store.load()).freeAfterPortfolio());
    }

    static AllocationResult allocateAgainst(double totalLimit, double[] free) {
        double[] shares = allocate(totalLimit, free);
        List<InsurerShare> list = new ArrayList<>();
        double sum = 0;
        for (int i = 0; i < shares.length; i++) {
            list.add(new InsurerShare(INSURERS.get(i), shares[i], Num.round2(Math.max(0, free[i] - shares[i]))));
            sum += shares[i];
        }
        double covered = Num.round2(sum);
        return new AllocationResult(Num.round2(totalLimit), covered, Num.round2(totalLimit - covered), MAX_SHARE,
                List.copyOf(list));
    }

    /** Existing endpoint: limit allocation per customer in the old format. */
    public List<Allocation> allocations() {
        return portfolio().customers().stream()
                .map(c -> new Allocation(c.customer(), c.requiredLimit(), c.shares()))
                .toList();
    }

    // -------------------------------------------------------------------------
    // Convex Quadratic Concentration-Penalized Syndicate Optimization (KKT)
    // -------------------------------------------------------------------------

    public static final double[] INSURER_BPS = {82.0, 91.0, 96.0};
    public static final int KKT_ITERATIONS = 80;

    /** Convex optimization against the capacity remaining after the portfolio. */
    public OptimizationResult optimize(double totalLimit, double riskAversion) {
        Params.positive("totalLimit", totalLimit, MAX_LIMIT);
        Params.range("riskAversion", riskAversion, 1.0, 1000.0);
        return optimizeAgainst(totalLimit, build(store.load()).freeAfterPortfolio(), riskAversion);
    }

    /** Solves the convex QP via 80-iteration KKT dual bisection against explicit free capacities {@code free}. */
    public static OptimizationResult optimizeAgainst(double totalLimit, double[] free, double riskAversion) {
        int n = free.length;
        double[] rates = new double[n];
        for (int i = 0; i < n; i++) {
            rates[i] = i < INSURER_BPS.length ? INSURER_BPS[i] : INSURER_BPS[INSURER_BPS.length - 1];
        }
        double[] u = new double[n];
        double uSum = 0.0;
        List<Integer> activeIndices = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            u[i] = Math.min(Math.max(0.0, free[i]), MAX_SHARE * totalLimit);
            uSum += u[i];
            if (free[i] > 0.0 && u[i] > 0.0) {
                activeIndices.add(i);
            }
        }
        double dCov = Math.min(totalLimit, uSum);

        double[] xOpt = new double[n];
        double nu;
        double kktResidual;

        if (dCov <= 0.0 || activeIndices.isEmpty()) {
            nu = 0.0;
            kktResidual = 0.0;
        } else if (dCov >= uSum - 1e-12) {
            System.arraycopy(u, 0, xOpt, 0, n);
            nu = Double.NEGATIVE_INFINITY;
            for (int i : activeIndices) {
                nu = Math.max(nu, rates[i] + riskAversion * u[i] / free[i]);
            }
            double sum = 0.0;
            for (double v : xOpt) {
                sum += v;
            }
            kktResidual = Math.abs(sum - dCov);
        } else {
            double nuLo = Double.POSITIVE_INFINITY;
            double nuHi = Double.NEGATIVE_INFINITY;
            for (int i : activeIndices) {
                nuLo = Math.min(nuLo, rates[i]);
                nuHi = Math.max(nuHi, rates[i] + riskAversion * u[i] / free[i]);
            }
            nuLo -= 1.0;
            nuHi += 1.0;

            for (int iter = 0; iter < KKT_ITERATIONS; iter++) {
                double nuMid = 0.5 * (nuLo + nuHi);
                double sumMid = 0.0;
                for (int i : activeIndices) {
                    double val = free[i] * (nuMid - rates[i]) / riskAversion;
                    sumMid += Math.max(0.0, Math.min(u[i], val));
                }
                if (sumMid < dCov) {
                    nuLo = nuMid;
                } else {
                    nuHi = nuMid;
                }
            }
            nu = 0.5 * (nuLo + nuHi);
            double sumOpt = 0.0;
            for (int i : activeIndices) {
                double val = free[i] * (nu - rates[i]) / riskAversion;
                xOpt[i] = Math.max(0.0, Math.min(u[i], val));
                sumOpt += xOpt[i];
            }
            double primalErr = Math.abs(sumOpt - dCov);
            double dualErr = 0.0;
            for (int i : activeIndices) {
                double grad = rates[i] + riskAversion * xOpt[i] / free[i];
                if (xOpt[i] <= 1e-12) {
                    dualErr = Math.max(dualErr, Math.max(0.0, nu - grad));
                } else if (xOpt[i] >= u[i] - 1e-12) {
                    dualErr = Math.max(dualErr, Math.max(0.0, grad - nu));
                } else {
                    dualErr = Math.max(dualErr, Math.abs(grad - nu));
                }
            }
            kktResidual = Math.max(primalErr, dualErr);
        }

        double[] baselineShares = allocate(totalLimit, free);
        double[] baseStats = portfolioStats(baselineShares, rates);
        double[] optStats = portfolioStats(xOpt, rates);
        double savingsBps = baseStats[1] - optStats[1];
        double savingsEur = optStats[0] * (savingsBps / 10_000.0);

        List<OptimizedInsurerShare> rows = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            String name = i < INSURERS.size() ? INSURERS.get(i) : "Insurer-" + i;
            rows.add(new OptimizedInsurerShare(name, rates[i], free[i], u[i],
                    baselineShares[i], xOpt[i], Math.max(0.0, free[i] - xOpt[i])));
        }

        return new OptimizationResult(
                totalLimit,
                riskAversion,
                optStats[0],
                Math.max(0.0, totalLimit - optStats[0]),
                MAX_SHARE,
                nu,
                kktResidual,
                baseStats[1],
                optStats[1],
                savingsBps,
                savingsEur,
                baseStats[2],
                optStats[2],
                baseStats[3],
                optStats[3],
                List.copyOf(rows)
        );
    }

    private static double[] portfolioStats(double[] shares, double[] rates) {
        double covered = 0.0;
        double weightedSum = 0.0;
        for (int i = 0; i < shares.length; i++) {
            covered += shares[i];
            weightedSum += shares[i] * rates[i];
        }
        if (covered <= 0.0) {
            return new double[] {0.0, 0.0, 0.0, 0.0};
        }
        double weightedBps = weightedSum / covered;
        double hhi = 0.0;
        for (double s : shares) {
            double w = s / covered;
            hhi += w * w;
        }
        double eff = hhi > 0.0 ? 1.0 / hhi : 0.0;
        return new double[] {covered, weightedBps, hhi, eff};
    }
}
