package io.riskplatform.products.tradecredit;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.tradecredit.TradeCreditDtos.AgingBucket;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Debtor;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Evaluation;
import io.riskplatform.products.tradecredit.TradeCreditDtos.Portfolio;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class TradeCreditServiceTest {

    private final TradeCreditService service = new TradeCreditService();

    @Test
    void referenceValues() {
        Evaluation a = service.evaluate(5_000_000, 92, 0);
        assertThat(a.limit()).isEqualTo(460_000.0);
        assertThat(a.approved()).isTrue();
        assertThat(a.base()).isEqualTo(500_000.0);
        assertThat(a.scoreFactor()).isEqualTo(0.92);
        assertThat(a.paymentFactor()).isEqualTo(1.0);

        Evaluation b = service.evaluate(8_000_000, 85, 5);
        assertThat(b.limit()).isEqualTo(642_222.22);
        assertThat(b.approved()).isTrue();

        Evaluation c = service.evaluate(3_000_000, 45, 120);
        assertThat(c.limit()).isEqualTo(0.0);
        assertThat(c.approved()).isFalse();
        assertThat(c.reason()).startsWith("abgelehnt").contains("Mindestscore 50").contains("120 Tage");
    }

    @Test
    void boundaries() {
        assertThat(service.evaluate(1_000_000, 50, 0).approved()).isTrue();
        Evaluation lowScore = service.evaluate(1_000_000, 49, 0);
        assertThat(lowScore.approved()).isFalse();
        assertThat(lowScore.limit()).isEqualTo(0.0);
        assertThat(lowScore.calculatedLimit()).isEqualTo(49_000.0);

        Evaluation day89 = service.evaluate(1_000_000, 80, 89);
        assertThat(day89.approved()).isTrue();
        assertThat(day89.limit()).isEqualTo(888.89);
        assertThat(service.evaluate(1_000_000, 80, 90).approved()).isFalse();
        assertThat(service.evaluate(0, 80, 0).limit()).isEqualTo(0.0);
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.evaluate(-1, 50, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.evaluate(10_000_000_001d, 50, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.evaluate(1_000, 101, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.evaluate(1_000, 50, 366)).isInstanceOf(ValidationException.class);
    }

    @Test
    void portfolioIsConsistentWithTheRule() {
        Portfolio p = service.portfolio();
        assertThat(p.debtors()).hasSize(12);
        assertThat(p.debtors()).extracting(Debtor::customer).contains("Musterbau GmbH");
        for (Debtor d : p.debtors()) {
            Evaluation e = service.evaluate(d.revenue(), d.score(), d.daysOverdue());
            assertThat(d.limit()).isEqualTo(e.limit());
            assertThat(d.approved()).isEqualTo(e.approved());
            if (d.limit() > 0) {
                assertThat(d.utilization()).isCloseTo(d.exposure() / d.limit(), within(0.0001));
            } else {
                assertThat(d.utilization()).isNull();
            }
        }
        assertThat(p.kpis().blocked()).isEqualTo(2);
        assertThat(p.debtors().stream().filter(d -> d.utilization() != null && d.utilization() > 1.0)).hasSize(2);
        assertThat(p.kpis().totalExposure()).isEqualTo(6_408_500.0);
        assertThat(p.kpis().totalLimit()).isEqualTo(8_828_477.77);
        assertThat(p.kpis().utilization()).isEqualTo(0.7259);
        assertThat(p.kpis().overdueShare()).isEqualTo(0.2534);
    }

    @Test
    void agingBucketsSumToTotalExposure() {
        Portfolio p = service.portfolio();
        assertThat(p.aging()).extracting(AgingBucket::bucket)
                .containsExactly("nicht fällig", "1–30 Tage", "31–60 Tage", "61–90 Tage", "> 90 Tage");
        double sum = p.aging().stream().mapToDouble(AgingBucket::amount).sum();
        assertThat(sum).isCloseTo(p.kpis().totalExposure(), within(0.001));
        assertThat(p.aging().get(4).amount()).isEqualTo(44_500.0);
    }

    @Test
    void creditLimitsKeepsTheLegacyShape() {
        assertThat(service.creditLimits()).hasSize(12);
        assertThat(service.creditLimits().get(0).customer()).isEqualTo("Musterbau GmbH");
        assertThat(service.creditLimits().get(0).limit()).isEqualTo(460_000.0);
    }
}
