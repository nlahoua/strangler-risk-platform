package io.riskplatform.products.loanorigination;

import io.riskplatform.common.De;
import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Application;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Decision;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Kpis;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.Pipeline;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.RatingBreakdown;
import io.riskplatform.products.loanorigination.LoanOriginationDtos.StpDecision;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Core Loan Origination - STP credit decision (ported from
 * {@code products/loan-origination/stp_decision.py}).
 * <p>
 * Workflow: application → check rating (A/B ok) → check collateral (≥ 50% ok) → decision.
 * Both checks passed → APPROVE; rating C → DECLINE; otherwise → REVIEW (manual review).
 */
@Service
public class LoanOriginationService {

    public static final String APPROVE = "APPROVE";
    public static final String REVIEW = "REVIEW";
    public static final String DECLINE = "DECLINE";
    public static final List<String> RATINGS = List.of("A", "B", "C");
    public static final double MIN_COLLATERAL = 0.5;
    public static final double MAX_AMOUNT = 100_000_000;

    private final LoanOriginationStore store;

    /** With the seed data in memory (unit tests). */
    public LoanOriginationService() {
        this(new InMemoryLoanOriginationStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public LoanOriginationService(LoanOriginationStore store) {
        this.store = store;
    }

    /** Decision with input validation. */
    public Decision decide(double amount, String rating, double collateralRatio) {
        Params.positive("amount", amount, MAX_AMOUNT);
        String r = Params.oneOf("rating", rating, RATINGS);
        Params.range("collateral", collateralRatio, 0, 1);
        return evaluate(amount, r, collateralRatio);
    }

    /** Business logic without validation (inputs from the demo data or already validated). */
    static Decision evaluate(double amount, String rating, double collateralRatio) {
        List<String> trail = new ArrayList<>();
        trail.add("Workflow gestartet: Antrag über " + De.eur(amount));

        boolean ratingOk = rating.equals("A") || rating.equals("B");
        trail.add("Rating " + rating + " → " + (ratingOk ? "ok" : "nicht ok") + " (zulässig: A, B)");

        boolean collateralOk = collateralRatio >= MIN_COLLATERAL;
        trail.add("Besicherungsquote " + De.pct(collateralRatio) + " → " + (collateralOk ? "ok" : "nicht ok")
                + " (Mindestquote " + De.pct(MIN_COLLATERAL) + ")");

        String result;
        if (ratingOk && collateralOk) {
            result = APPROVE;
        } else if (rating.equals("C")) {
            result = DECLINE;
        } else {
            result = REVIEW;
        }
        trail.add("Entscheidung: " + label(result) + " (" + result + ")");

        return new Decision(Num.round2(amount), rating, Num.round4(collateralRatio), ratingOk, collateralOk,
                result, seconds(amount, rating, result), List.copyOf(trail));
    }

    /**
     * Simulated run time of the pipeline in seconds: base load 1.1 s, +0.25 s per step down the rating classes
     * (additional data lookups), large-volume applications up to +0.5 s, hand-over to manual review +0.4 s.
     */
    static double seconds(double amount, String rating, String result) {
        int ratingIndex = RATINGS.indexOf(rating);
        double s = 1.1 + 0.25 * ratingIndex + 0.5 * Math.min(1.0, amount / 2_000_000)
                + (REVIEW.equals(result) ? 0.4 : 0.0);
        return Num.round2(s);
    }

    static String label(String result) {
        return switch (result) {
            case APPROVE -> "Zusage";
            case REVIEW -> "manuelle Prüfung";
            default -> "Ablehnung";
        };
    }

    public Pipeline pipeline() {
        return buildPipeline(store.load());
    }

    /** Read model built from the data set; a closed review case carries the case handler's result in its trail. */
    public static Pipeline buildPipeline(LoanOriginationStore.Data data) {
        List<LoanOriginationStore.Request> requests = data.requests();
        List<Application> apps = requests.stream().map(r -> {
            Decision d = evaluate(r.amount(), r.rating(), r.collateralRatio());
            if (r.manualResult() == null) {
                return new Application(r.requestId(), r.product(), d.amount(), d.rating(), d.collateralRatio(),
                        d.result(), d.seconds(), d.trail());
            }
            List<String> trail = new ArrayList<>(d.trail());
            trail.add("Manuelle Prüfung abgeschlossen: " + label(r.manualResult()) + " durch die Sachbearbeitung");
            return new Application(r.requestId(), r.product(), d.amount(), d.rating(), d.collateralRatio(),
                    r.manualResult(), d.seconds(), List.copyOf(trail));
        }).toList();

        int n = apps.size();
        // STP and review rates count the automatic decision of the pipeline, not the later result of the case handling
        long review = requests.stream().filter(r -> REVIEW.equals(evaluate(r.amount(), r.rating(), r.collateralRatio()).result())).count();
        double volumeApproved = apps.stream().filter(a -> APPROVE.equals(a.result()))
                .mapToDouble(Application::amount).sum();
        double avgSeconds = apps.stream().mapToDouble(Application::seconds).average().orElse(0);

        List<RatingBreakdown> byRating = RATINGS.stream().map(rating -> new RatingBreakdown(rating,
                count(apps, rating, APPROVE), count(apps, rating, REVIEW), count(apps, rating, DECLINE))).toList();

        Kpis kpis = new Kpis(n, Num.round4((n - review) / (double) n), Num.round2(avgSeconds),
                Num.round4(review / (double) n), Num.round2(volumeApproved));
        return new Pipeline(kpis, apps, byRating);
    }

    private static int count(List<Application> apps, String rating, String result) {
        return (int) apps.stream().filter(a -> a.rating().equals(rating) && a.result().equals(result)).count();
    }

    /** Existing endpoint: all applications of the pipeline in the old format. */
    public List<StpDecision> decisions() {
        return pipeline().applications().stream()
                .map(a -> new StpDecision(a.requestId(), a.amount(), a.rating(), a.result(), a.trail()))
                .toList();
    }
}
