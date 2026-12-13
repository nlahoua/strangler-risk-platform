package io.riskplatform.products.tradecredit;

import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.tradecredit.TradeCreditDtos.AgingBucket;
import io.riskplatform.products.tradecredit.TradeCreditDtos.CreditDecision;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Debtor;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Evaluation;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Kpis;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Portfolio;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Core Risk Industry &amp; Trade - credit limit in real time
 * (ported from {@code products/trade-credit/credit_limit.py}).
 * <p>
 * Rule of thumb: base value = 10% of the annual revenue, weighted with the creditworthiness factor (score / 100) and
 * the payment factor (1 - days overdue / 90). Approval only for score ≥ 50 and less than 90 days in arrears;
 * a rejected debtor gets limit 0.
 */
@Service
public class TradeCreditService {

    public static final double LIMIT_SHARE_OF_REVENUE = 0.10;
    public static final int MIN_SCORE = 50;
    public static final int PAYMENT_HORIZON_DAYS = 90;
    public static final double MAX_REVENUE = 10_000_000_000d;

    public static final List<String> AGING_BUCKETS =
            List.of("nicht fällig", "1–30 Tage", "31–60 Tage", "61–90 Tage", "> 90 Tage");

    /**
     * Distribution of the open items across the aging buckets depending on payment behavior
     * (shares in basis points, 10,000 per row). A row applies up to and including {@code maxDays}.
     */
    private record AgingProfile(int maxDays, int[] sharesBp) {}

    private static final List<AgingProfile> AGING_PROFILES = List.of(
            new AgingProfile(0, new int[] {9200, 800, 0, 0, 0}),
            new AgingProfile(15, new int[] {7500, 2000, 500, 0, 0}),
            new AgingProfile(30, new int[] {6000, 2500, 1000, 500, 0}),
            new AgingProfile(60, new int[] {4000, 2500, 2000, 1000, 500}),
            new AgingProfile(90, new int[] {2500, 2000, 2000, 2000, 1500}),
            new AgingProfile(Integer.MAX_VALUE, new int[] {1000, 1000, 1500, 2000, 4500})
    );

    private final TradeCreditStore store;

    /** With the seed data in memory (unit tests). */
    public TradeCreditService() {
        this(new InMemoryTradeCreditStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public TradeCreditService(TradeCreditStore store) {
        this.store = store;
    }

    /** Calculates the credit limit for a debtor; validates the inputs. */
    public Evaluation evaluate(double revenue, int score, int daysOverdue) {
        Params.range("revenue", revenue, 0, MAX_REVENUE);
        Params.range("score", score, 0, 100);
        Params.range("daysOverdue", daysOverdue, 0, 365);

        double base = revenue * LIMIT_SHARE_OF_REVENUE;
        double scoreFactor = score / 100.0;
        double paymentFactor = Math.max(0.0, 1.0 - daysOverdue / (double) PAYMENT_HORIZON_DAYS);
        double calculated = base * scoreFactor * paymentFactor;
        boolean approved = score >= MIN_SCORE && paymentFactor > 0.0;
        double limit = approved ? calculated : 0.0;

        return new Evaluation(Num.round2(revenue), score, daysOverdue, Num.round2(base),
                Num.round4(scoreFactor), Num.round4(paymentFactor), Num.round2(calculated),
                Num.round2(limit), approved, reason(score, daysOverdue, approved));
    }

    static String reason(int score, int daysOverdue, boolean approved) {
        if (approved) {
            return "freigegeben: Score " + score + " ≥ " + MIN_SCORE + ", " + days(daysOverdue)
                    + " überfällig (Grenze " + PAYMENT_HORIZON_DAYS + " Tage)";
        }
        List<String> causes = new ArrayList<>();
        if (score < MIN_SCORE) {
            causes.add("Score " + score + " unter Mindestscore " + MIN_SCORE);
        }
        if (daysOverdue >= PAYMENT_HORIZON_DAYS) {
            causes.add(days(daysOverdue) + " überfällig (Grenze " + PAYMENT_HORIZON_DAYS + " Tage)");
        }
        return "abgelehnt: " + String.join(" und ", causes);
    }

    private static String days(int d) {
        return d == 1 ? "1 Tag" : d + " Tage";
    }

    /** Existing endpoint: credit decision per debtor. */
    public List<CreditDecision> creditLimits() {
        return store.load().debtors().stream().map(d -> {
            Evaluation e = evaluate(d.revenue(), d.score(), d.daysOverdue());
            return new CreditDecision(d.customer(), d.score(), d.daysOverdue(), e.limit(), e.approved(), e.reason());
        }).toList();
    }

    /** Portfolio: every limit is calculated with {@link #evaluate} from the master data. */
    public Portfolio portfolio() {
        List<Debtor> debtors = new ArrayList<>();
        long[] agingCents = new long[AGING_BUCKETS.size()];
        long exposureCents = 0;
        double totalLimit = 0;
        int blocked = 0;

        for (TradeCreditStore.DebtorInput d : store.load().debtors()) {
            Evaluation e = evaluate(d.revenue(), d.score(), d.daysOverdue());
            Double utilization = e.limit() > 0 ? Num.round4(d.exposure() / e.limit()) : null;
            debtors.add(new Debtor(d.customer(), d.industry(), d.revenue(), d.score(), d.daysOverdue(),
                    Num.round2(d.exposure()), e.limit(), utilization, e.approved()));

            long[] parts = agingSplit(Math.round(d.exposure() * 100), d.daysOverdue());
            for (int i = 0; i < parts.length; i++) {
                agingCents[i] += parts[i];
            }
            exposureCents += Math.round(d.exposure() * 100);
            totalLimit += e.limit();
            if (!e.approved()) {
                blocked++;
            }
        }

        List<AgingBucket> aging = new ArrayList<>();
        for (int i = 0; i < AGING_BUCKETS.size(); i++) {
            aging.add(new AgingBucket(AGING_BUCKETS.get(i), agingCents[i] / 100.0));
        }
        double totalExposure = exposureCents / 100.0;
        double overdueShare = 1.0 - (double) agingCents[0] / exposureCents;
        Kpis kpis = new Kpis(debtors.size(), totalExposure, Num.round2(totalLimit),
                Num.round4(totalExposure / totalLimit), Num.round4(overdueShare), blocked);
        return new Portfolio(kpis, debtors, aging);
    }

    /** Splits an amount (in cents) according to the payment profile; the rounding remainder goes to "nicht fällig" (not due). */
    static long[] agingSplit(long exposureCents, int daysOverdue) {
        AgingProfile profile = AGING_PROFILES.stream()
                .filter(p -> daysOverdue <= p.maxDays())
                .findFirst()
                .orElseThrow();
        long[] parts = new long[profile.sharesBp().length];
        long rest = exposureCents;
        for (int i = 1; i < parts.length; i++) {
            parts[i] = Math.round(exposureCents * profile.sharesBp()[i] / 10_000.0);
            rest -= parts[i];
        }
        parts[0] = rest;
        return parts;
    }
}
