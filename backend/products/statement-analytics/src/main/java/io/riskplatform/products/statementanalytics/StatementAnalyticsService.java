package io.riskplatform.products.statementanalytics;

import io.riskplatform.common.De;
import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.common.ValidationException;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.AltmanZResult;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Analysis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceAnalysis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceSheet;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Company;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Kpis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Peer;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Portfolio;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.RatingCount;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Threshold;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Statement Analytics - balance sheet analysis (ported from {@code products/statement-analytics/balance_analysis.py}).
 * <p>
 * Ratios: equity ratio = equity / total assets; current ratio = current assets /
 * current liabilities; interest coverage = EBIT / interest expense. Rating A for equity ratio ≥ 30% and
 * current ratio ≥ 1.5; B for ≥ 15% and ≥ 1.0; otherwise C.
 */
@Service
public class StatementAnalyticsService {

    public static final List<Threshold> THRESHOLDS = List.of(
            new Threshold("A", 0.30, 1.5),
            new Threshold("B", 0.15, 1.0));
    public static final List<String> RATINGS = List.of("A", "B", "C");
    public static final double MAX_VALUE = 1_000_000_000_000d;
    static final String EQUITY_RATIO = "equityRatio";
    static final String LIQUIDITY = "liquidity3rdDegree";

    private final StatementAnalyticsStore store;

    /** With the seed data in memory (unit tests). */
    public StatementAnalyticsService() {
        this(new InMemoryStatementAnalyticsStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public StatementAnalyticsService(StatementAnalyticsStore store) {
        this.store = store;
    }

    /** Analysis with validation of the inputs and of the balance sheet logic. */
    public Analysis analyze(double equity, double totalAssets, double ebit, double interest,
                            double currentAssets, double currentLiab) {
        validateBalanceSheet(equity, totalAssets, ebit, interest, currentAssets, currentLiab);
        return evaluate(new BalanceSheet(equity, totalAssets, ebit, interest, currentAssets, currentLiab));
    }

    static Analysis evaluate(BalanceSheet b) {
        double equityRatio = b.equity() / b.totalAssets();
        Double liquidity = b.currentLiab() > 0 ? b.currentAssets() / b.currentLiab() : null;
        Double coverage = b.interest() > 0 ? b.ebit() / b.interest() : null;

        String rating = "C";
        for (Threshold t : THRESHOLDS) {
            if (meets(t, equityRatio, liquidity)) {
                rating = t.rating();
                break;
            }
        }
        List<String> limiting = limiting(rating, equityRatio, liquidity);
        return new Analysis(b, Num.round4(equityRatio), Num.round2OrNull(liquidity), Num.round2OrNull(coverage),
                rating, reason(rating, equityRatio, liquidity), limiting, THRESHOLDS);
    }

    /** A current ratio of {@code null} (no current liabilities) counts as fulfilled. */
    static boolean meets(Threshold t, double equityRatio, Double liquidity) {
        return equityRatio >= t.minEquityRatio() && (liquidity == null || liquidity >= t.minLiquidity3rdDegree());
    }

    private static Threshold threshold(String rating) {
        return THRESHOLDS.stream().filter(t -> t.rating().equals(rating)).findFirst().orElseThrow();
    }

    /** Ratios that miss the threshold of the next better class. */
    static List<String> limiting(String rating, double equityRatio, Double liquidity) {
        List<String> out = new ArrayList<>();
        if (rating.equals("A")) {
            return out;
        }
        Threshold better = threshold(rating.equals("B") ? "A" : "B");
        if (equityRatio < better.minEquityRatio()) {
            out.add(EQUITY_RATIO);
        }
        if (liquidity != null && liquidity < better.minLiquidity3rdDegree()) {
            out.add(LIQUIDITY);
        }
        return out;
    }

    static String reason(String rating, double equityRatio, Double liquidity) {
        String ek = "EK-Quote " + De.pct(equityRatio);
        String lq = "Liquidität 3. Grades " + (liquidity == null ? "nicht definiert" : De.num(liquidity, 2));
        Threshold a = threshold("A");
        Threshold b = threshold("B");
        if (rating.equals("A")) {
            return "Rating A: " + ek + " ≥ " + De.pct(a.minEquityRatio()) + " und " + lq + " ≥ "
                    + De.num(a.minLiquidity3rdDegree(), 2);
        }
        Threshold missed = rating.equals("B") ? a : b;
        List<String> misses = new ArrayList<>();
        if (equityRatio < missed.minEquityRatio()) {
            misses.add(ek + " < " + De.pct(missed.minEquityRatio()));
        }
        if (liquidity != null && liquidity < missed.minLiquidity3rdDegree()) {
            misses.add(lq + " < " + De.num(missed.minLiquidity3rdDegree(), 2));
        }
        String text = "Rating " + rating + ": Schwelle für " + missed.rating() + " verfehlt ("
                + String.join("; ", misses) + ")";
        if (rating.equals("B")) {
            text += "; Schwelle für B erfüllt (EK-Quote ≥ " + De.pct(b.minEquityRatio())
                    + ", Liquidität 3. Grades ≥ " + De.num(b.minLiquidity3rdDegree(), 2) + ")";
        }
        return text;
    }

    public Portfolio portfolio() {
        return buildPortfolio(store.load());
    }

    /** Read model built from the data set; public for simulation and tests. */
    public static Portfolio buildPortfolio(StatementAnalyticsStore.Data data) {
        List<Company> companies = data.statements().stream().map(c -> {
            Analysis a = evaluate(c.balance());
            return new Company(c.company(), c.industry(), a.equityRatio(), a.liquidity3rdDegree(),
                    a.interestCoverage(), a.rating(), c.balance(), c.processingMinutes());
        }).toList();

        int n = companies.size();
        Peer peer = new Peer(
                Num.round4(Num.median(companies.stream().map(Company::equityRatio).toList())),
                Num.round2(Num.median(companies.stream().map(Company::liquidity3rdDegree).filter(Objects::nonNull).toList())),
                Num.round2(Num.median(companies.stream().map(Company::interestCoverage).filter(Objects::nonNull).toList())));
        List<RatingCount> distribution = RATINGS.stream()
                .map(r -> new RatingCount(r, (int) companies.stream().filter(c -> c.rating().equals(r)).count()))
                .toList();
        double avgMinutes = companies.stream().mapToInt(Company::processingMinutes).average().orElse(0);
        Kpis kpis = new Kpis(n, Num.round(avgMinutes, 1), Num.round4(distribution.get(0).count() / (double) n),
                Num.round4(distribution.get(2).count() / (double) n));
        return new Portfolio(kpis, companies, peer, distribution);
    }

    /** Existing endpoint; {@code liquidity} remains as an alias of {@code liquidity3rdDegree}. */
    public List<BalanceAnalysis> analyses() {
        return portfolio().companies().stream()
                .map(c -> new BalanceAnalysis(c.company(), c.equityRatio(), c.liquidity3rdDegree(),
                        c.liquidity3rdDegree(), c.interestCoverage(), c.rating()))
                .toList();
    }

    // -------------------------------------------------------------------------
    // Altman Z''-Score & Exact Closed-Form Counterfactual Equity Injection
    // -------------------------------------------------------------------------

    public static final double ALTMAN_SAFE_THRESHOLD = 5.85;
    public static final double ALTMAN_GREY_THRESHOLD = 4.15;
    public static final double DEFAULT_RETAINED_EARNINGS_SHARE = 0.65;

    /** Computes Altman Z''-score, implied 1-year logistic PD, ICR modifier, and closed-form ΔE ≥ 0 to reach SAFE (5.85). */
    public AltmanZResult altmanZ(double equity, double totalAssets, double ebit, double interest,
                                 double currentAssets, double currentLiab, Double retainedEarnings) {
        validateBalanceSheet(equity, totalAssets, ebit, interest, currentAssets, currentLiab);
        double reVal = retainedEarnings == null
                ? DEFAULT_RETAINED_EARNINGS_SHARE * equity
                : Params.range("retainedEarnings", retainedEarnings, -MAX_VALUE, MAX_VALUE);
        return evaluateAltmanZ(new BalanceSheet(equity, totalAssets, ebit, interest, currentAssets, currentLiab), reVal);
    }

    private static void validateBalanceSheet(double equity, double totalAssets, double ebit, double interest,
                                             double currentAssets, double currentLiab) {
        Params.positive("totalAssets", totalAssets, MAX_VALUE);
        Params.range("equity", equity, -MAX_VALUE, MAX_VALUE);
        Params.range("ebit", ebit, -MAX_VALUE, MAX_VALUE);
        Params.range("interest", interest, 0, MAX_VALUE);
        Params.range("currentAssets", currentAssets, 0, MAX_VALUE);
        Params.range("currentLiab", currentLiab, 0, MAX_VALUE);
        if (equity > totalAssets) {
            throw new ValidationException("Das Eigenkapital kann die Bilanzsumme nicht übersteigen.");
        }
        if (currentAssets > totalAssets) {
            throw new ValidationException("Das Umlaufvermögen kann die Bilanzsumme nicht übersteigen.");
        }
        if (currentLiab > totalAssets - equity + 0.005) {
            throw new ValidationException(
                    "Die kurzfristigen Verbindlichkeiten können das Fremdkapital (Bilanzsumme − Eigenkapital) nicht übersteigen.");
        }
    }

    static AltmanZResult evaluateAltmanZ(BalanceSheet b, double retainedEarnings) {
        double[] comp = altmanComponents(b.equity(), b.totalAssets(), b.ebit(),
                b.currentAssets(), b.currentLiab(), retainedEarnings);
        double x1 = comp[0];
        double x2 = comp[1];
        double x3 = comp[2];
        double x4 = comp[3];
        double z = comp[4];

        String zone = z > ALTMAN_SAFE_THRESHOLD ? "SAFE" : (z >= ALTMAN_GREY_THRESHOLD ? "GREY" : "DISTRESS");
        double impliedPd1y = 1.0 / (1.0 + Math.exp(z - 3.25));
        Double icr = b.interest() > 0 ? b.ebit() / b.interest() : null;
        double icrMod = icrModifier(icr);
        double adjustedZ = z + icrMod;

        double deltaE;
        if (z > ALTMAN_SAFE_THRESHOLD) {
            deltaE = 0.0;
        } else {
            double dEff = Math.max(1.0, b.totalAssets() - b.equity());
            double k = 1.05 / dEff;
            double n0 = 6.56 * (b.currentAssets() - b.currentLiab()) + 3.26 * retainedEarnings + 6.72 * b.ebit();
            double a = k;
            double bCoeff = 3.96 + k * (b.totalAssets() + b.equity());
            double c = n0 + k * b.totalAssets() * b.equity() - 2.60 * b.totalAssets();
            double disc = Math.max(0.0, bCoeff * bCoeff - 4.0 * a * c);
            double sqrtDisc = Math.sqrt(disc);
            if (bCoeff >= 0.0) {
                deltaE = (bCoeff + sqrtDisc) == 0.0 ? 0.0 : (-2.0 * c) / (bCoeff + sqrtDisc);
            } else {
                deltaE = (-bCoeff + sqrtDisc) / (2.0 * a);
            }
            deltaE = Math.max(0.0, deltaE);
        }

        double zAfter = altmanComponents(
                b.equity() + deltaE,
                b.totalAssets() + deltaE,
                b.ebit(),
                b.currentAssets() + deltaE,
                b.currentLiab(),
                retainedEarnings)[4];

        return new AltmanZResult(b, retainedEarnings, x1, x2, x3, x4, z, zone, impliedPd1y, icr, icrMod, adjustedZ,
                ALTMAN_SAFE_THRESHOLD, deltaE, zAfter);
    }

    private static double[] altmanComponents(double equity, double totalAssets, double ebit,
                                             double currentAssets, double currentLiab, double retainedEarnings) {
        double x1 = (currentAssets - currentLiab) / totalAssets;
        double x2 = retainedEarnings / totalAssets;
        double x3 = ebit / totalAssets;
        double x4 = equity / Math.max(1.0, totalAssets - equity);
        double z = 3.25 + 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4;
        return new double[] {x1, x2, x3, x4, z};
    }

    private static double icrModifier(Double icr) {
        if (icr == null || icr >= 3.0) {
            return 0.0;
        }
        if (icr >= 1.5) {
            return -0.25;
        }
        if (icr >= 1.0) {
            return -0.50;
        }
        return -1.0;
    }
}
