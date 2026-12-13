package io.riskplatform.products.defaultscoring;

import io.riskplatform.common.Num;
import io.riskplatform.common.Params;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Company;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Contribution;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.HistoryPoint;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Inputs;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Kpis;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Model;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.MonteCarloResult;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.ObligorCapital;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Portfolio;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Prediction;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.PredictionResult;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.RiskCapitalParams;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.RiskCapitalResult;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.StabilityMetrics;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.VasicekSummary;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Weight;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

/**
 * Default Risk AI - default prediction from payment experiences (ported from {@code products/default-scoring/predict_default.py}).
 * <p>
 * Calibrated logistic model in log-odds:
 * {@code logit = -4.2 + 0.07 · avg days past due + 0.17 · cancellations + 2.0 · share of late payments},
 * {@code p = 1 / (1 + e^-logit)}. The bias yields the base risk σ(-4.2) ≈ 1.5%; the three summands are
 * the contributions of the features. Bands: LOW &lt; 5% ≤ ELEVATED &lt; 20% ≤ HIGH; manual review from 20%.
 */
@Service
public class DefaultScoringService {

    public static final double BIAS = -4.2;
    public static final double W_DAYS_PAST_DUE = 0.07;
    public static final double W_CANCELLATIONS = 0.17;
    public static final double W_LATE_RATIO = 2.0;
    public static final double ELEVATED_THRESHOLD = 0.05;
    public static final double REVIEW_THRESHOLD = 0.20;
    public static final String LOW = "LOW";
    public static final String ELEVATED = "ELEVATED";
    public static final String HIGH = "HIGH";
    public static final String MODEL_VERSION = "2.0.0";
    public static final int FIRST_WEEK = 35;
    public static final int WEEKS = 12;

    static final String F_DAYS = "daysPastDue";
    static final String F_CANCELLATIONS = "cancellations";
    static final String F_LATE = "lateRatio";
    static final String L_DAYS = "Ø Überfälligkeit (Tage)";
    static final String L_CANCELLATIONS = "Stornierte Aufträge";
    static final String L_LATE = "Anteil verspäteter Zahlungen";

    public static final Model MODEL = new Model(
            "Ausfallprognose aus Zahlungserfahrungen",
            "Logistisches Scoring-Modell (Log-Odds) mit Prüfregel – hybrid aus Regeln und ML (Demonstrator)",
            MODEL_VERSION, BIAS, Num.round4(sigmoid(BIAS)),
            List.of(new Weight(F_DAYS, L_DAYS, W_DAYS_PAST_DUE, "je Tag"),
                    new Weight(F_CANCELLATIONS, L_CANCELLATIONS, W_CANCELLATIONS, "je Auftrag"),
                    new Weight(F_LATE, L_LATE, W_LATE_RATIO, "je Anteil 1,0 (100 %)")),
            ELEVATED_THRESHOLD, REVIEW_THRESHOLD);

    private final DefaultScoringStore store;

    /** With the seed data in memory (unit tests). */
    public DefaultScoringService() {
        this(new InMemoryDefaultScoringStore());
    }

    /** Data set from the process's store: in memory in the monolith, from PostgreSQL in the product container (ADR-0006). */
    @Autowired
    public DefaultScoringService(DefaultScoringStore store) {
        this.store = store;
    }

    static double sigmoid(double z) {
        return 1.0 / (1.0 + Math.exp(-z));
    }

    public static String band(double p) {
        if (p < ELEVATED_THRESHOLD) {
            return LOW;
        }
        return p < REVIEW_THRESHOLD ? ELEVATED : HIGH;
    }

    /** Prediction with input validation. */
    public PredictionResult predict(double daysPastDue, int cancellations, double lateRatio) {
        Params.range("daysPastDue", daysPastDue, 0, 365);
        Params.range("cancellations", cancellations, 0, 50);
        Params.range("lateRatio", lateRatio, 0, 1);
        return score(daysPastDue, cancellations, lateRatio);
    }

    static PredictionResult score(double daysPastDue, int cancellations, double lateRatio) {
        double cDays = W_DAYS_PAST_DUE * daysPastDue;
        double cCancellations = W_CANCELLATIONS * cancellations;
        double cLate = W_LATE_RATIO * lateRatio;
        double logit = BIAS + cDays + cCancellations + cLate;
        double p = sigmoid(logit);
        List<Contribution> contributions = List.of(
                new Contribution(F_DAYS, L_DAYS, Num.round4(cDays)),
                new Contribution(F_CANCELLATIONS, L_CANCELLATIONS, Num.round4(cCancellations)),
                new Contribution(F_LATE, L_LATE, Num.round4(cLate)));
        return new PredictionResult(new Inputs(daysPastDue, cancellations, lateRatio), MODEL_VERSION, BIAS,
                MODEL.baseProbability(), contributions, Num.round4(logit), Num.round4(p), band(p),
                p >= REVIEW_THRESHOLD);
    }

    /** Calendar week from the running week number: 35 → "KW 35", 53 → "KW 1". */
    public static String weekLabel(int week) {
        return "KW " + ((week - 1) % 52 + 1);
    }

    /** Read model built from the data set: the latest twelve weeks per company; public for simulation and tests. */
    public static Portfolio buildPortfolio(DefaultScoringStore.Data data) {
        List<Company> companies = new ArrayList<>();
        int earlyWarnings = 0;
        for (String company : data.companies()) {
            List<DefaultScoringStore.WeekInput> weeks = data.weeks().stream().filter(w -> w.company().equals(company))
                    .sorted(java.util.Comparator.comparingInt(DefaultScoringStore.WeekInput::week)).toList();
            weeks = weeks.subList(Math.max(0, weeks.size() - WEEKS), weeks.size());
            if (weeks.isEmpty()) {
                continue;
            }
            List<HistoryPoint> history = new ArrayList<>();
            PredictionResult first = null;
            PredictionResult last = null;
            for (int i = 0; i < weeks.size(); i++) {
                DefaultScoringStore.WeekInput in = weeks.get(i);
                PredictionResult r = score(in.daysPastDue(), in.cancellations(), in.lateRatio());
                history.add(new HistoryPoint(weekLabel(in.week()), r.defaultProbability()));
                if (i == 0) {
                    first = r;
                }
                last = r;
            }
            if (rank(last.band()) > rank(first.band())) {
                earlyWarnings++;
            }
            Inputs now = last.inputs();
            companies.add(new Company(company, now.daysPastDue(), now.cancellations(), now.lateRatio(),
                    last.logit(), last.defaultProbability(), last.band(), last.humanReview(),
                    last.contributions(), List.copyOf(history)));
        }
        int high = (int) companies.stream().filter(c -> HIGH.equals(c.band())).count();
        double avg = companies.stream().mapToDouble(Company::defaultProbability).average().orElse(0);
        Kpis kpis = new Kpis(companies.size(), high, Num.round4(avg), earlyWarnings);
        return new Portfolio(kpis, MODEL, List.copyOf(companies));
    }

    private static int rank(String band) {
        return List.of(LOW, ELEVATED, HIGH).indexOf(band);
    }

    public Portfolio portfolio() {
        return buildPortfolio(store.load());
    }

    /** Existing endpoint: current state per company, contributions as a map with the old keys. */
    public List<Prediction> predictions() {
        return portfolio().companies().stream().map(c -> {
            Map<String, Double> contributions = new LinkedHashMap<>();
            contributions.put("days_past_due", c.contributions().get(0).value());
            contributions.put("cancellations", c.contributions().get(1).value());
            contributions.put("late_ratio", c.contributions().get(2).value());
            return new Prediction(c.company(), c.defaultProbability(), contributions, true);
        }).toList();
    }

    // -------------------------------------------------------------------------
    // Basel III IRB Vasicek Capital Model + Antithetic Gaussian Copula MC + PSI
    // -------------------------------------------------------------------------

    public static final double DEFAULT_EAD = 1_000_000.0;
    public static final long MC_SEED = 2026L;
    public static final long VALIDATION_SEED = 20260401L;
    private static final double ONE_MINUS_EXP_M50 = 1.0 - Math.exp(-50.0);
    private static final double INV_SQRT_2 = 1.0 / Math.sqrt(2.0);
    private static final double INV_SQRT_PI = 1.0 / Math.sqrt(Math.PI);

    /** Deterministic corporate EAD schedule in EUR (matches {@code EXPOSURES_EUR} in {@code predict_default.py}). */
    public static final Map<String, Double> EXPOSURES_EUR = Map.of(
            "Lindenhof Pharma GmbH", 2_500_000.0,
            "Musterbau GmbH", 1_800_000.0,
            "Elbtal Maschinenbau AG", 3_200_000.0,
            "Weserland Agrar eG", 1_400_000.0,
            "Kessler Kunststoffwerke GmbH", 2_100_000.0,
            "Brückner Elektrotechnik GmbH", 1_600_000.0,
            "Alpenblick Holzbau GmbH", 1_200_000.0,
            "Falkenried Handels AG", 2_200_000.0
    );

    private static final double[] ACKLAM_A = {
            -3.969683028665376e+01,
            2.209460984245205e+02,
            -2.759285104469687e+02,
            1.383577518672690e+02,
            -3.066479806614716e+01,
            2.506628277459239e+00
    };
    private static final double[] ACKLAM_B = {
            -5.447609879822406e+01,
            1.615858368580409e+02,
            -1.556989798598866e+02,
            6.680131188771972e+01,
            -1.328068155288572e+01
    };
    private static final double[] ACKLAM_C = {
            -7.784894002430293e-03,
            -3.223964580411365e-01,
            -2.400758277161838e+00,
            -2.549732539343734e+00,
            4.374664141464968e+00,
            2.938163982698783e+00
    };
    private static final double[] ACKLAM_D = {
            7.784695709041462e-03,
            3.224671290700398e-01,
            2.445134137142996e+00,
            3.754408661907416e+00
    };

    // Cody (1969) rational Chebyshev coefficients for erfc(z) (machine-precision < 1e-15)
    private static final double[] CODY_A = {
            3.16112374387056560e00, 1.13864154151050156e02, 3.77485237685302021e02,
            3.20937758913846947e03, 1.85777706184603153e-01
    };
    private static final double[] CODY_B = {
            2.36012909523441209e01, 2.44024637934444173e02, 1.28261652607737228e03,
            2.84423683343917062e03
    };
    private static final double[] CODY_C = {
            5.64188496988670089e-01, 8.88314979438837594e00, 6.61191906371416295e01,
            2.98635138197400131e02, 8.81952221241769090e02, 1.71204761263407058e03,
            2.05107837782607147e03, 1.23033935479799725e03, 2.15311535474403846e-08
    };
    private static final double[] CODY_D = {
            1.57449261107098347e01, 1.17693950891312499e02, 5.37181101862009858e02,
            1.62138957456669019e03, 3.29079923573345963e03, 4.36261909014324716e03,
            3.43936767414372164e03, 1.23033935480374942e03
    };
    private static final double[] CODY_P = {
            3.05326634961232344e-01, 3.60344899949804439e-01, 1.25781726111229246e-01,
            1.60837851487422766e-02, 6.58749161529837803e-04, 1.63153871373020978e-02
    };
    private static final double[] CODY_Q = {
            2.56852019228982235e00, 1.87295284992346047e00, 5.27905102951428412e-01,
            6.05183413124413191e-02, 2.33520497626869185e-03
    };

    /** Complementary error function {@code erfc(x)} via Cody (1969) rational Chebyshev approximation. */
    static double erfc(double x) {
        double y = Math.abs(x);
        double res;
        if (y <= 0.46875) {
            double z = y * y;
            double num = CODY_A[4] * z;
            double den = z;
            for (int i = 0; i < 3; i++) {
                num = (num + CODY_A[i]) * z;
                den = (den + CODY_B[i]) * z;
            }
            double erfVal = y * (num + CODY_A[3]) / (den + CODY_B[3]);
            res = x < 0.0 ? 1.0 + erfVal : 1.0 - erfVal;
        } else if (y <= 4.0) {
            double num = CODY_C[8] * y;
            double den = y;
            for (int i = 0; i < 7; i++) {
                num = (num + CODY_C[i]) * y;
                den = (den + CODY_D[i]) * y;
            }
            res = Math.exp(-y * y) * (num + CODY_C[7]) / (den + CODY_D[7]);
            if (x < 0.0) {
                res = 2.0 - res;
            }
        } else if (y < 26.6) {
            double z = 1.0 / (y * y);
            double num = CODY_P[5] * z;
            double den = z;
            for (int i = 0; i < 4; i++) {
                num = (num + CODY_P[i]) * z;
                den = (den + CODY_Q[i]) * z;
            }
            res = Math.exp(-y * y) * (INV_SQRT_PI - z * (num + CODY_P[4]) / (den + CODY_Q[4])) / y;
            if (x < 0.0) {
                res = 2.0 - res;
            }
        } else {
            res = x < 0.0 ? 2.0 : 0.0;
        }
        return res;
    }

    /** Standard normal CDF accurate to &lt; 1e-15. */
    public static double normCdf(double x) {
        return 0.5 * erfc(-x * INV_SQRT_2);
    }

    /** Acklam rational inverse standard normal CDF accurate to &lt; 1.15e-9. */
    public static double normInv(double p) {
        if (p <= 0.0 || p >= 1.0) {
            throw new IllegalArgumentException("p must be in (0, 1), got " + p);
        }
        double pLow = 0.02425;
        double pHigh = 1.0 - pLow;
        if (p < pLow) {
            double q = Math.sqrt(-2.0 * Math.log(p));
            return (((((ACKLAM_C[0] * q + ACKLAM_C[1]) * q + ACKLAM_C[2]) * q + ACKLAM_C[3]) * q + ACKLAM_C[4]) * q + ACKLAM_C[5])
                    / ((((ACKLAM_D[0] * q + ACKLAM_D[1]) * q + ACKLAM_D[2]) * q + ACKLAM_D[3]) * q + 1.0);
        }
        if (p <= pHigh) {
            double q = p - 0.5;
            double r = q * q;
            return (((((ACKLAM_A[0] * r + ACKLAM_A[1]) * r + ACKLAM_A[2]) * r + ACKLAM_A[3]) * r + ACKLAM_A[4]) * r + ACKLAM_A[5]) * q
                    / (((((ACKLAM_B[0] * r + ACKLAM_B[1]) * r + ACKLAM_B[2]) * r + ACKLAM_B[3]) * r + ACKLAM_B[4]) * r + 1.0);
        }
        double q = Math.sqrt(-2.0 * Math.log(1.0 - p));
        return -(((((ACKLAM_C[0] * q + ACKLAM_C[1]) * q + ACKLAM_C[2]) * q + ACKLAM_C[3]) * q + ACKLAM_C[4]) * q + ACKLAM_C[5])
                / ((((ACKLAM_D[0] * q + ACKLAM_D[1]) * q + ACKLAM_D[2]) * q + ACKLAM_D[3]) * q + 1.0);
    }

    /** Deterministic 64-bit SplitMix64 + buffered Box-Muller Gaussian generator (1:1 parity with Python). */
    static final class SplitMix64 {
        private long state;
        private boolean hasSpare = false;
        private double spare = 0.0;

        SplitMix64(long seed) {
            this.state = seed;
        }

        long nextLong() {
            state += 0x9E3779B97F4A7C15L;
            long z = state;
            z = (z ^ (z >>> 30)) * 0xBF58476D1CE4E5B9L;
            z = (z ^ (z >>> 27)) * 0x94D049BB133111EBL;
            return z ^ (z >>> 31);
        }

        double nextUniformOpen() {
            return ((nextLong() >>> 11) + 0.5) * 0x1.0p-53;
        }

        double nextGaussian() {
            if (hasSpare) {
                hasSpare = false;
                return spare;
            }
            double u1 = nextUniformOpen();
            double u2 = nextUniformOpen();
            double r = Math.sqrt(-2.0 * Math.log(u1));
            double theta = 2.0 * Math.PI * u2;
            spare = r * Math.sin(theta);
            hasSpare = true;
            return r * Math.cos(theta);
        }
    }

    /** CRR Art. 153 corporate asset correlation rho(PD). */
    public static double baselAssetCorrelation(double pd) {
        double pdC = Math.max(1e-6, Math.min(1.0 - 1e-6, pd));
        double w = (1.0 - Math.exp(-50.0 * pdC)) / ONE_MINUS_EXP_M50;
        return 0.12 * w + 0.24 * (1.0 - w);
    }

    /** CRR Art. 153 maturity adjustment b(PD). */
    public static double baselMaturityB(double pd) {
        double pdC = Math.max(1e-6, Math.min(1.0 - 1e-6, pd));
        double term = 0.11852 - 0.05478 * Math.log(pdC);
        return term * term;
    }

    /** Computes Basel III IRB Vasicek unexpected loss capital factor K, correlation rho, and maturity factor MA. */
    public static double[] baselIrbCapital(double pd, double confidence, double lgd, double maturityYears) {
        double pdC = Math.max(1e-6, Math.min(1.0 - 1e-6, pd));
        double rho = baselAssetCorrelation(pdC);
        double b = baselMaturityB(pdC);
        double ma = (1.0 + (maturityYears - 2.5) * b) / (1.0 - 1.5 * b);
        double condPd = normCdf((normInv(pdC) + Math.sqrt(rho) * normInv(confidence)) / Math.sqrt(1.0 - rho));
        double k = Math.max(0.0, (lgd * condPd - pdC * lgd) * ma);
        return new double[] {rho, ma, k};
    }

    public RiskCapitalResult riskCapital(double confidence, int scenarios, double lgd, double maturityYears) {
        Params.range("confidence", confidence, 0.90, 0.9999);
        Params.range("scenarios", scenarios, 500, 100_000);
        Params.range("lgd", lgd, 0.05, 1.0);
        Params.range("maturityYears", maturityYears, 1.0, 5.0);
        return buildRiskCapital(store.load(), confidence, scenarios, lgd, maturityYears);
    }

    public static RiskCapitalResult buildRiskCapital(DefaultScoringStore.Data data, double confidence, int scenarios,
                                                     double lgd, double maturityYears) {
        List<ObligorCapital> obligors = new ArrayList<>();
        List<Double> baselinePds = new ArrayList<>();
        List<Double> currentPds = new ArrayList<>();
        List<Double> allPds = new ArrayList<>();

        double totalEad = 0.0;
        double portfolioEl = 0.0;
        double vasicekUl = 0.0;

        for (String company : data.companies()) {
            List<DefaultScoringStore.WeekInput> weeks = data.weeks().stream()
                    .filter(w -> w.company().equals(company))
                    .sorted(Comparator.comparingInt(DefaultScoringStore.WeekInput::week))
                    .toList();
            weeks = weeks.subList(Math.max(0, weeks.size() - WEEKS), weeks.size());
            if (weeks.isEmpty()) {
                continue;
            }
            List<Double> companyPds = new ArrayList<>(weeks.size());
            for (DefaultScoringStore.WeekInput in : weeks) {
                double p = score(in.daysPastDue(), in.cancellations(), in.lateRatio()).defaultProbability();
                companyPds.add(p);
                allPds.add(p);
            }
            double basePd = companyPds.get(0);
            double currPd = companyPds.get(companyPds.size() - 1);
            baselinePds.add(basePd);
            currentPds.add(currPd);

            double ead = EXPOSURES_EUR.getOrDefault(company, DEFAULT_EAD);
            double[] irb = baselIrbCapital(currPd, confidence, lgd, maturityYears);
            double rho = irb[0];
            double ma = irb[1];
            double k = irb[2];
            double el = ead * currPd * lgd;
            double ul = ead * k;
            totalEad += ead;
            portfolioEl += el;
            vasicekUl += ul;
            obligors.add(new ObligorCapital(company, ead, currPd, rho, ma, el, ul, ul * 12.5));
        }

        double rwa = vasicekUl * 12.5;
        double expectedLossRate = totalEad > 0 ? portfolioEl / totalEad : 0.0;
        VasicekSummary vasicek = new VasicekSummary(totalEad, portfolioEl, vasicekUl, rwa, expectedLossRate,
                List.copyOf(obligors));

        int nObs = obligors.size();
        double[] thresholds = new double[nObs];
        double[] sqrtRho = new double[nObs];
        double[] sqrtOneMRho = new double[nObs];
        double[] lgdEad = new double[nObs];
        for (int i = 0; i < nObs; i++) {
            ObligorCapital o = obligors.get(i);
            double pdC = Math.max(1e-6, Math.min(1.0 - 1e-6, o.pd()));
            thresholds[i] = normInv(pdC);
            sqrtRho[i] = Math.sqrt(o.assetCorrelation());
            sqrtOneMRho[i] = Math.sqrt(1.0 - o.assetCorrelation());
            lgdEad[i] = o.ead() * lgd;
        }

        // 1) Crude Monte Carlo
        SplitMix64 crudeRng = new SplitMix64(MC_SEED);
        double[] crudeLosses = new double[scenarios];
        double crudeSum = 0.0;
        for (int s = 0; s < scenarios; s++) {
            double z = crudeRng.nextGaussian();
            double loss = 0.0;
            for (int i = 0; i < nObs; i++) {
                double eps = crudeRng.nextGaussian();
                double a = sqrtRho[i] * z + sqrtOneMRho[i] * eps;
                if (a <= thresholds[i]) {
                    loss += lgdEad[i];
                }
            }
            crudeLosses[s] = loss;
            crudeSum += loss;
        }
        double crudeEl = scenarios > 0 ? crudeSum / scenarios : 0.0;
        double crudeSe = scenarios > 1 ? sampleStd(crudeLosses, crudeEl) / Math.sqrt(scenarios) : 0.0;
        double[] crudeTail = tailMetrics(crudeLosses, confidence);
        MonteCarloResult crudeMc = new MonteCarloResult(scenarios, crudeEl, crudeTail[0], crudeTail[1],
                crudeTail[2], crudeSe, null);

        // 2) Antithetic-Variates Monte Carlo
        int pairs = scenarios / 2;
        SplitMix64 antiRng = new SplitMix64(MC_SEED);
        double[] antiLosses = new double[pairs * 2];
        double[] pairMeans = new double[pairs];
        double antiSum = 0.0;
        for (int k = 0; k < pairs; k++) {
            double z = antiRng.nextGaussian();
            double lossPos = 0.0;
            double lossNeg = 0.0;
            for (int i = 0; i < nObs; i++) {
                double eps = antiRng.nextGaussian();
                double sr = sqrtRho[i];
                double se = sqrtOneMRho[i];
                double thr = thresholds[i];
                double le = lgdEad[i];
                if (sr * z + se * eps <= thr) {
                    lossPos += le;
                }
                if (-sr * z - se * eps <= thr) {
                    lossNeg += le;
                }
            }
            antiLosses[2 * k] = lossPos;
            antiLosses[2 * k + 1] = lossNeg;
            double pm = 0.5 * (lossPos + lossNeg);
            pairMeans[k] = pm;
            antiSum += pm;
        }
        double antiEl = pairs > 0 ? antiSum / pairs : 0.0;
        double antiSe = pairs > 1 ? sampleStd(pairMeans, antiEl) / Math.sqrt(pairs) : 0.0;
        double[] antiTail = tailMetrics(antiLosses, confidence);
        double vrr = antiSe > 0 ? (crudeSe * crudeSe) / (antiSe * antiSe) : 1.0;
        MonteCarloResult antitheticMc = new MonteCarloResult(antiLosses.length, antiEl, antiTail[0], antiTail[1],
                antiTail[2], antiSe, vrr);

        // 3) PSI & Portfolio History Validation Metrics
        double psiVal = computePsi(baselinePds, currentPds);
        String psiStatus = psiVal < 0.10 ? "STABLE" : (psiVal < 0.25 ? "MODERATE_SHIFT" : "SIGNIFICANT_SHIFT");

        SplitMix64 valRng = new SplitMix64(VALIDATION_SEED);
        int m = allPds.size();
        int[] ys = new int[m];
        for (int i = 0; i < m; i++) {
            ys[i] = valRng.nextUniformOpen() < allPds.get(i) ? 1 : 0;
        }
        double[] valMetrics = validationMetrics(allPds, ys);

        StabilityMetrics stability = new StabilityMetrics(psiVal, psiStatus, valMetrics[0], valMetrics[1], valMetrics[2]);
        return new RiskCapitalResult(new RiskCapitalParams(confidence, scenarios, lgd, maturityYears),
                vasicek, crudeMc, antitheticMc, stability);
    }

    private static double sampleStd(double[] values, double mean) {
        if (values.length <= 1) {
            return 0.0;
        }
        double sq = 0.0;
        for (double v : values) {
            double d = v - mean;
            sq += d * d;
        }
        return Math.sqrt(sq / (values.length - 1));
    }

    private static double[] tailMetrics(double[] losses, double confidence) {
        if (losses.length == 0) {
            return new double[] {0.0, 0.0, 0.0};
        }
        double[] sorted = losses.clone();
        Arrays.sort(sorted);
        int n = sorted.length;
        int idx99 = Math.min(n - 1, (int) Math.floor(0.99 * n));
        int idxConf = Math.min(n - 1, (int) Math.floor(confidence * n));
        double sumTail = 0.0;
        for (int i = idxConf; i < n; i++) {
            sumTail += sorted[i];
        }
        return new double[] {sorted[idx99], sorted[idxConf], sumTail / (n - idxConf)};
    }

    private static double computePsi(List<Double> baselinePds, List<Double> currentPds) {
        int[] baseCounts = new int[3];
        int[] currCounts = new int[3];
        for (double p : baselinePds) {
            baseCounts[rank(band(p))]++;
        }
        for (double p : currentPds) {
            currCounts[rank(band(p))]++;
        }
        double nBase = Math.max(1, baselinePds.size());
        double nCurr = Math.max(1, currentPds.size());
        double psi = 0.0;
        for (int b = 0; b < 3; b++) {
            double pb = Math.max(1e-4, baseCounts[b] / nBase);
            double pc = Math.max(1e-4, currCounts[b] / nCurr);
            psi += (pc - pb) * Math.log(pc / pb);
        }
        return psi;
    }

    private static double[] validationMetrics(List<Double> pds, int[] ys) {
        int n = pds.size();
        if (n == 0) {
            return new double[] {0.0, 0.5, 0.0};
        }
        double brierSum = 0.0;
        List<Double> pos = new ArrayList<>();
        List<Double> neg = new ArrayList<>();
        TreeSet<Double> thresholds = new TreeSet<>();
        for (int i = 0; i < n; i++) {
            double p = pds.get(i);
            int y = ys[i];
            double diff = p - y;
            brierSum += diff * diff;
            if (y == 1) {
                pos.add(p);
            } else {
                neg.add(p);
            }
            thresholds.add(p);
        }
        double brier = brierSum / n;
        if (pos.isEmpty() || neg.isEmpty()) {
            return new double[] {brier, 0.5, 0.0};
        }
        double wins = 0.0;
        for (double pp : pos) {
            for (double pn : neg) {
                if (pp > pn) {
                    wins += 1.0;
                } else if (pp == pn) {
                    wins += 0.5;
                }
            }
        }
        double auroc = wins / ((double) pos.size() * neg.size());
        double ks = 0.0;
        for (double t : thresholds) {
            long cntPos = pos.stream().filter(p -> p <= t).count();
            long cntNeg = neg.stream().filter(p -> p <= t).count();
            double diff = Math.abs((double) cntPos / pos.size() - (double) cntNeg / neg.size());
            if (diff > ks) {
                ks = diff;
            }
        }
        return new double[] {brier, auroc, ks};
    }
}
