package io.riskplatform.products.statementanalytics;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.AltmanZResult;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Analysis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.BalanceAnalysis;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.Portfolio;
import io.riskplatform.products.statementanalytics.StatementAnalyticsDtos.RatingCount;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class StatementAnalyticsServiceTest {

    private final StatementAnalyticsService service = new StatementAnalyticsService();

    @Test
    void mockupReferenceCases() {
        Analysis healthy = service.analyze(4_000_000, 10_000_000, 1_500_000, 200_000, 5_000_000, 2_000_000);
        assertThat(healthy.equityRatio()).isEqualTo(0.4);
        assertThat(healthy.liquidity3rdDegree()).isEqualTo(2.5);
        assertThat(healthy.interestCoverage()).isEqualTo(7.5);
        assertThat(healthy.rating()).isEqualTo("A");
        assertThat(healthy.limitingRatios()).isEmpty();
        assertThat(healthy.ratingReason()).startsWith("Rating A").contains("Liquidität 3. Grades");

        Analysis weak = service.analyze(500_000, 8_000_000, 100_000, 400_000, 1_500_000, 2_500_000);
        assertThat(weak.equityRatio()).isEqualTo(0.0625);
        assertThat(weak.liquidity3rdDegree()).isEqualTo(0.6);
        assertThat(weak.interestCoverage()).isEqualTo(0.25);
        assertThat(weak.rating()).isEqualTo("C");
        assertThat(weak.limitingRatios()).containsExactly("equityRatio", "liquidity3rdDegree");
    }

    @Test
    void thresholdBoundaries() {
        assertThat(service.analyze(3_000_000, 10_000_000, 1, 1, 1_500_000, 1_000_000).rating()).isEqualTo("A");
        Analysis b = service.analyze(2_999_999, 10_000_000, 1, 1, 1_500_000, 1_000_000);
        assertThat(b.rating()).isEqualTo("B");
        assertThat(b.limitingRatios()).containsExactly("equityRatio");
        assertThat(service.analyze(1_500_000, 10_000_000, 1, 1, 1_000_000, 1_000_000).rating()).isEqualTo("B");
        Analysis c = service.analyze(3_000_000, 10_000_000, 1, 1, 999_999, 1_000_000);
        assertThat(c.rating()).isEqualTo("C");
        assertThat(c.limitingRatios()).containsExactly("liquidity3rdDegree");
        assertThat(c.thresholds()).hasSize(2);
    }

    @Test
    void undefinedRatiosAreNull() {
        Analysis a = service.analyze(4_000_000, 10_000_000, 1_000_000, 0, 5_000_000, 0);
        assertThat(a.liquidity3rdDegree()).isNull();
        assertThat(a.interestCoverage()).isNull();
        assertThat(a.rating()).isEqualTo("A");
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.analyze(1, 0, 1, 1, 0, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.analyze(11, 10, 1, 1, 1, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.analyze(1, 10, 1, 1, 11, 1)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.analyze(5, 10, 1, 1, 1, 6)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.analyze(5, 10, 1, -1, 1, 1)).isInstanceOf(ValidationException.class);
    }

    @Test
    void portfolioAndPeerMedian() {
        Portfolio p = service.portfolio();
        assertThat(p.companies()).hasSize(8);
        assertThat(p.ratingDistribution()).extracting(RatingCount::count).containsExactly(2, 4, 2);
        assertThat(p.kpis().shareA()).isEqualTo(0.25);
        assertThat(p.kpis().shareC()).isEqualTo(0.25);
        assertThat(p.kpis().avgMinutes()).isEqualTo(7.0);
        assertThat(p.peer().equityRatio()).isEqualTo(0.2261);
        assertThat(p.peer().liquidity3rdDegree()).isEqualTo(1.22);
        assertThat(p.peer().interestCoverage()).isEqualTo(2.3);
    }

    @Test
    void legacyAliasEqualsLiquidity3rdDegree() {
        for (BalanceAnalysis a : service.analyses()) {
            assertThat(a.liquidity()).isEqualTo(a.liquidity3rdDegree());
        }
    }

    @Test
    void altmanZScoreAndExactCounterfactual() {
        AltmanZResult distress = service.altmanZ(350_000, 6_900_000, -180_000, 340_000, 2_400_000, 3_300_000, null);
        assertThat(distress.retainedEarnings()).isEqualTo(0.65 * 350_000);
        assertThat(distress.zone()).isEqualTo("DISTRESS");
        assertThat(distress.zScore()).isCloseTo(2.382635855736255, within(1e-9));
        assertThat(distress.impliedPd1y()).isCloseTo(0.7041969354088728, within(1e-9));
        assertThat(distress.counterfactualEquityInjection()).isCloseTo(4_135_546.2053497825, within(1e-8));
        assertThat(distress.zScoreAfterInjection()).isCloseTo(5.85, within(1e-9));

        // Re-evaluate directly with equity + ΔE, totalAssets + ΔE, currentAssets + ΔE
        double dE = distress.counterfactualEquityInjection();
        AltmanZResult after = service.altmanZ(350_000 + dE, 6_900_000 + dE, -180_000, 340_000,
                2_400_000 + dE, 3_300_000, distress.retainedEarnings());
        assertThat(after.zScore()).isCloseTo(5.85, within(1e-9));

        AltmanZResult safe = service.altmanZ(9_600_000, 22_000_000, 3_100_000, 280_000, 11_500_000, 5_200_000, null);
        assertThat(safe.zone()).isEqualTo("SAFE");
        assertThat(safe.counterfactualEquityInjection()).isEqualTo(0.0);

        assertThatThrownBy(() -> service.altmanZ(1, 0, 1, 1, 0, 0, null)).isInstanceOf(ValidationException.class);
    }
}
