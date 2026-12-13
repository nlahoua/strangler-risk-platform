package io.riskplatform.products.creditunderwriting;

import io.riskplatform.common.De;
import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Application;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Kpis;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Policy;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Result;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.ScoreBand;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Underwriting;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Core Credit Underwriting - underwriting / straight-through policy processing
 * (ported from {@code products/credit-underwriting/underwriting.py}).
 * <p>
 * Rules: granted limit = min(requested, score × €5,000); premium rate 0.8% from score 80, otherwise 1.5%;
 * straight-through processing for score ≥ 60 and an application up to the underwriting authority of €250,000;
 * above that an underwriter decides (authority matrix).
 */
@Service
public class CreditUnderwritingService {

    public static final int AUTO_MIN_SCORE = 60;
    public static final double AUTO_MAX_REQUEST = 250_000;
    public static final double LIMIT_PER_SCORE_POINT = 5_000;
    public static final int GOOD_SCORE = 80;
    public static final double PREMIUM_GOOD = 0.8;
    public static final double PREMIUM_STANDARD = 1.5;
    public static final double MAX_REQUEST = 100_000_000;
    public static final List<String> BANDS = List.of("< 40", "40–59", "60–79", "≥ 80");

    private final CreditUnderwritingStore store;

    /** With the seed data in memory (unit tests). */
    public CreditUnderwritingService() {
        this(new InMemoryCreditUnderwritingStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public CreditUnderwritingService(CreditUnderwritingStore store) {
        this.store = store;
    }

    /** Underwriting with input validation. */
    public Result underwrite(double requestedLimit, int buyerScore) {
        Params.positive("requestedLimit", requestedLimit, MAX_REQUEST);
        Params.range("buyerScore", buyerScore, 0, 100);
        return evaluate(requestedLimit, buyerScore);
    }

    static Result evaluate(double requested, int score) {
        double cap = score * LIMIT_PER_SCORE_POINT;
        double granted = Math.min(requested, cap);
        boolean capped = requested > cap;
        double premium = score >= GOOD_SCORE ? PREMIUM_GOOD : PREMIUM_STANDARD;
        boolean auto = score >= AUTO_MIN_SCORE && requested <= AUTO_MAX_REQUEST;
        return new Result(Num.round2(requested), score, Num.round2(cap), Num.round2(granted), premium, auto,
                capped, reason(requested, score, auto, capped, granted));
    }

    static String reason(double requested, int score, boolean auto, boolean capped, double granted) {
        String text;
        if (auto) {
            text = "Dunkelverarbeitung: Score " + score + " ≥ " + AUTO_MIN_SCORE + ", Antrag bis "
                    + De.eur(AUTO_MAX_REQUEST);
        } else {
            List<String> causes = new ArrayList<>();
            if (score < AUTO_MIN_SCORE) {
                causes.add("Score " + score + " unter " + AUTO_MIN_SCORE);
            }
            if (requested > AUTO_MAX_REQUEST) {
                causes.add("Antrag über der Zeichnungsgrenze von " + De.eur(AUTO_MAX_REQUEST));
            }
            text = "Manuelle Prüfung: " + String.join(" und ", causes);
        }
        if (capped) {
            text += "; Limit auf " + De.eur(granted) + " gekappt (Score × " + De.eur(LIMIT_PER_SCORE_POINT) + ")";
        }
        return text;
    }

    static String band(int score) {
        if (score < 40) {
            return BANDS.get(0);
        }
        if (score < 60) {
            return BANDS.get(1);
        }
        return score < 80 ? BANDS.get(2) : BANDS.get(3);
    }

    public Underwriting underwriting() {
        List<Application> apps = store.load().applications().stream().map(a -> {
            Result r = evaluate(a.requestedLimit(), a.buyerScore());
            String reason = a.underwriterNote() == null ? r.reason() : r.reason() + "; " + a.underwriterNote();
            return new Application(a.id(), a.buyer(), r.requestedLimit(), r.grantedLimit(), a.buyerScore(),
                    r.premiumRate(), r.autoProcessed(), r.cappedByScore(), reason);
        }).toList();

        int n = apps.size();
        long auto = apps.stream().filter(Application::autoProcessed).count();
        double granted = apps.stream().mapToDouble(Application::grantedLimit).sum();
        double avgPremium = apps.stream().mapToDouble(Application::premiumRate).average().orElse(0);

        List<ScoreBand> bands = BANDS.stream().map(b -> new ScoreBand(b,
                (int) apps.stream().filter(a -> band(a.buyerScore()).equals(b) && a.autoProcessed()).count(),
                (int) apps.stream().filter(a -> band(a.buyerScore()).equals(b) && !a.autoProcessed()).count()))
                .toList();

        Kpis kpis = new Kpis(n, Num.round4(auto / (double) n), Num.round2(granted), Num.round4(avgPremium));
        return new Underwriting(kpis, apps, bands);
    }

    /** Existing endpoint: policies in the old format. */
    public List<Policy> policies() {
        return underwriting().applications().stream()
                .map(a -> new Policy(a.applicationId(), a.buyer(), a.grantedLimit(), a.premiumRate(), a.autoProcessed()))
                .toList();
    }
}
