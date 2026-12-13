package io.riskplatform.products.creditunderwriting;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Result;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.ScoreBand;
import io.riskplatform.products.creditunderwriting.CreditUnderwritingDtos.Underwriting;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CreditUnderwritingServiceTest {

    private final CreditUnderwritingService service = new CreditUnderwritingService();

    @Test
    void mockupReferenceCases() {
        Result alpha = service.underwrite(100_000, 85);
        assertThat(alpha.grantedLimit()).isEqualTo(100_000.0);
        assertThat(alpha.premiumRate()).isEqualTo(0.8);
        assertThat(alpha.autoProcessed()).isTrue();
        assertThat(alpha.cappedByScore()).isFalse();

        Result beta = service.underwrite(50_000, 40);
        assertThat(beta.grantedLimit()).isEqualTo(50_000.0);
        assertThat(beta.premiumRate()).isEqualTo(1.5);
        assertThat(beta.autoProcessed()).isFalse();
    }

    @Test
    void capAndBoundaries() {
        Result capped = service.underwrite(240_000, 46);
        assertThat(capped.scoreCap()).isEqualTo(230_000.0);
        assertThat(capped.grantedLimit()).isEqualTo(230_000.0);
        assertThat(capped.cappedByScore()).isTrue();
        assertThat(capped.reason()).contains("gekappt");

        assertThat(service.underwrite(100_000, 60).autoProcessed()).isTrue();
        assertThat(service.underwrite(100_000, 59).autoProcessed()).isFalse();
        assertThat(service.underwrite(250_000, 90).autoProcessed()).isTrue();
        Result large = service.underwrite(250_000.01, 90);
        assertThat(large.autoProcessed()).isFalse();
        assertThat(large.reason()).contains("Zeichnungsgrenze");
        assertThat(service.underwrite(100_000, 80).premiumRate()).isEqualTo(0.8);
        assertThat(service.underwrite(100_000, 79).premiumRate()).isEqualTo(1.5);
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.underwrite(0, 50)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.underwrite(1_000, -1)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.underwrite(1_000, 101)).isInstanceOf(ValidationException.class);
    }

    @Test
    void underwritingPortfolio() {
        Underwriting u = service.underwriting();
        assertThat(u.applications()).hasSize(12);
        assertThat(u.kpis().autoRate()).isEqualTo(0.6667);
        assertThat(u.kpis().grantedVolume()).isEqualTo(2_050_000.0);
        assertThat(u.kpis().avgPremium()).isEqualTo(1.2667);
        assertThat(u.byScoreBand()).extracting(ScoreBand::band).containsExactly("< 40", "40–59", "60–79", "≥ 80");
        assertThat(u.byScoreBand()).extracting(ScoreBand::auto).containsExactly(0, 0, 5, 3);
        assertThat(u.byScoreBand()).extracting(ScoreBand::manual).containsExactly(1, 1, 1, 1);
        assertThat(service.policies()).hasSize(12);
    }
}
