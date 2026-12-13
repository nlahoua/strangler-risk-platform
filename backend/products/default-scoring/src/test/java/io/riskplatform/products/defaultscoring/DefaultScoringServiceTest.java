package io.riskplatform.products.defaultscoring;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Company;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Contribution;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.HistoryPoint;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Portfolio;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.Prediction;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.PredictionResult;
import io.riskplatform.products.defaultscoring.DefaultScoringDtos.RiskCapitalResult;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class DefaultScoringServiceTest {

    private final DefaultScoringService service = new DefaultScoringService();

    @Test
    void referenceValues() {
        PredictionResult reliable = service.predict(3, 0, 0.05);
        assertThat(reliable.defaultProbability()).isEqualTo(0.02);
        assertThat(reliable.logit()).isEqualTo(-3.89);
        assertThat(reliable.band()).isEqualTo("LOW");
        assertThat(reliable.humanReview()).isFalse();

        PredictionResult risky = service.predict(45, 5, 0.6);
        assertThat(risky.logit()).isEqualTo(1.0);
        assertThat(risky.defaultProbability()).isEqualTo(0.7311);
        assertThat(risky.band()).isEqualTo("HIGH");
        assertThat(risky.humanReview()).isTrue();
        assertThat(risky.contributions()).extracting(Contribution::value).containsExactly(3.15, 0.85, 1.2);
        assertThat(risky.contributions()).extracting(Contribution::label)
                .containsExactly("Ø Überfälligkeit (Tage)", "Stornierte Aufträge", "Anteil verspäteter Zahlungen");
    }

    @Test
    void biasGivesBaseRisk() {
        PredictionResult zero = service.predict(0, 0, 0);
        assertThat(zero.logit()).isEqualTo(-4.2);
        assertThat(zero.defaultProbability()).isEqualTo(0.0148);
        assertThat(zero.baseProbability()).isEqualTo(0.0148);
        assertThat(zero.modelVersion()).isEqualTo("2.0.0");
        assertThat(zero.inputs().daysPastDue()).isEqualTo(0.0);
    }

    @Test
    void logitIsBiasPlusContributions() {
        PredictionResult r = service.predict(17.5, 3, 0.42);
        double sum = r.bias() + r.contributions().stream().mapToDouble(Contribution::value).sum();
        assertThat(r.logit()).isCloseTo(sum, within(0.0002));
    }

    @Test
    void bandBoundaries() {
        assertThat(DefaultScoringService.band(0.0499)).isEqualTo("LOW");
        assertThat(DefaultScoringService.band(0.05)).isEqualTo("ELEVATED");
        assertThat(DefaultScoringService.band(0.1999)).isEqualTo("ELEVATED");
        assertThat(DefaultScoringService.band(0.20)).isEqualTo("HIGH");
        assertThat(service.predict(40, 0, 0).humanReview()).isFalse();
        assertThat(service.predict(41, 0, 0).humanReview()).isTrue();
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.predict(-1, 0, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.predict(366, 0, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.predict(0, 51, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.predict(0, 0, 1.01)).isInstanceOf(ValidationException.class);
    }

    @Test
    void portfolioWithEarlyWarning() {
        Portfolio p = service.portfolio();
        assertThat(p.companies()).hasSize(8);
        assertThat(p.model().weights()).hasSize(3);
        assertThat(p.model().reviewThreshold()).isEqualTo(0.2);
        for (Company c : p.companies()) {
            assertThat(c.history()).hasSize(12);
            assertThat(c.history().get(0).week()).isEqualTo("KW 35");
            assertThat(c.history().get(11).week()).isEqualTo("KW 46");
            assertThat(c.history().get(11).probability()).isEqualTo(c.defaultProbability());
        }
        Company brueckner = p.companies().stream().filter(c -> c.company().startsWith("Brückner")).findFirst().orElseThrow();
        List<Double> probs = brueckner.history().stream().map(HistoryPoint::probability).toList();
        for (int i = 1; i < probs.size(); i++) {
            assertThat(probs.get(i)).isGreaterThan(probs.get(i - 1));
        }
        HistoryPoint crossing = brueckner.history().stream().filter(h -> h.probability() >= 0.2).findFirst().orElseThrow();
        assertThat(crossing.week()).isEqualTo("KW 41");
        assertThat(brueckner.band()).isEqualTo("HIGH");
        assertThat(brueckner.humanReview()).isTrue();

        assertThat(p.kpis().highRisk()).isEqualTo(3);
        assertThat(p.kpis().earlyWarnings()).isEqualTo(2);
    }

    @Test
    void legacyPredictionsUseTheNewModel() {
        List<Prediction> list = service.predictions();
        assertThat(list).hasSize(8);
        assertThat(list.get(0).contributions()).containsOnlyKeys("days_past_due", "cancellations", "late_ratio");
        assertThat(list).allSatisfy(pr -> assertThat(pr.explainable()).isTrue());
        assertThat(list.stream().filter(pr -> pr.company().equals("Musterbau GmbH")).findFirst().orElseThrow()
                .defaultProbability()).isLessThan(0.05);
    }

    @Test
    void normalCdfAndInvRoundTrip() {
        double[] probs = {1e-4, 1e-3, 0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99, 0.999, 0.9999};
        for (double p : probs) {
            double x = DefaultScoringService.normInv(p);
            double roundTrip = DefaultScoringService.normCdf(x);
            assertThat(roundTrip).isCloseTo(p, within(1e-9));
        }
    }

    @Test
    void riskCapitalVasicekMonteCarloAndStabilityParity() {
        RiskCapitalResult rc = service.riskCapital(0.999, 10_000, 0.45, 2.5);
        assertThat(rc.vasicek().totalEad()).isEqualTo(16_000_000.0);
        assertThat(rc.vasicek().portfolioEl()).isCloseTo(1_607_215.5, within(1e-9));
        assertThat(rc.vasicek().vasicekUl()).isCloseTo(1_801_406.6844655103, within(1e-8));
        assertThat(rc.vasicek().rwa()).isCloseTo(22_517_583.555818878, within(1e-7));
        assertThat(rc.vasicek().rwa()).isCloseTo(rc.vasicek().vasicekUl() * 12.5, within(1e-9));
        assertThat(rc.vasicek().expectedLossRate()).isCloseTo(1_607_215.5 / 16_000_000.0, within(1e-12));

        assertThat(rc.antitheticMc().scenarios()).isEqualTo(10_000);
        assertThat(rc.antitheticMc().var99()).isCloseTo(3_690_000.0, within(1e-9));
        assertThat(rc.antitheticMc().varConfidence()).isCloseTo(4_635_000.0, within(1e-9));
        assertThat(rc.antitheticMc().esConfidence()).isCloseTo(5_022_000.0, within(1e-9));
        assertThat(rc.antitheticMc().esConfidence()).isGreaterThanOrEqualTo(rc.antitheticMc().varConfidence());
        assertThat(rc.antitheticMc().varianceReductionRatio()).isCloseTo(1.772578739846765, within(1e-9));
        assertThat(rc.antitheticMc().varianceReductionRatio()).isGreaterThan(1.0);
        assertThat(rc.antitheticMc().standardError()).isLessThan(rc.crudeMc().standardError());

        assertThat(rc.stability().psi()).isCloseTo(0.5493061443340549, within(1e-9));
        assertThat(rc.stability().psiStatus()).isEqualTo("SIGNIFICANT_SHIFT");
        assertThat(rc.stability().brierScore()).isCloseTo(0.10017016708333333, within(1e-9));
        assertThat(rc.stability().auroc()).isCloseTo(0.7714072970960536, within(1e-9));
        assertThat(rc.stability().ksStatistic()).isCloseTo(0.5502606105733433, within(1e-9));
    }

    @Test
    void riskCapitalValidation() {
        assertThatThrownBy(() -> service.riskCapital(0.89, 1000, 0.45, 2.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.riskCapital(0.99999, 1000, 0.45, 2.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.riskCapital(0.999, 499, 0.45, 2.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.riskCapital(0.999, 100_001, 0.45, 2.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.riskCapital(0.999, 1000, 0.04, 2.5)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.riskCapital(0.999, 1000, 0.45, 0.9)).isInstanceOf(ValidationException.class);
    }
}
