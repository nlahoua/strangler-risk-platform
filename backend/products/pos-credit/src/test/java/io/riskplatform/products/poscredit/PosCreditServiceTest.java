package io.riskplatform.products.poscredit;

import io.riskplatform.common.NotFoundException;
import io.riskplatform.common.ValidationException;
import io.riskplatform.products.poscredit.PosCreditDtos.Check;
import io.riskplatform.products.poscredit.PosCreditDtos.HourlyRequests;
import io.riskplatform.products.poscredit.PosCreditDtos.Site;
import io.riskplatform.products.poscredit.PosCreditDtos.Sites;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PosCreditServiceTest {

    private final PosCreditService service = new PosCreditService();

    @Test
    void ruleBoundary() {
        assertThat(PosCreditService.approve(4_000, 10_000, 6_000)).isTrue();
        assertThat(PosCreditService.approve(4_000.01, 10_000, 6_000)).isFalse();
    }

    @Test
    void simulatedDay() {
        Sites s = service.sites();
        assertThat(s.sites()).hasSize(8);
        assertThat(s.hourly()).extracting(HourlyRequests::hour).containsExactly(7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17);
        int total = s.hourly().stream().mapToInt(h -> h.approved() + h.declined()).sum();
        int approved = s.hourly().stream().mapToInt(HourlyRequests::approved).sum();
        assertThat(total).isEqualTo(s.kpis().requestsToday()).isEqualTo(115);
        assertThat(approved).isEqualTo(107);
        assertThat(s.kpis().approvalRate()).isEqualTo(0.9304);
        assertThat(s.kpis().avgResponseMs()).isEqualTo(79.0);
        assertThat(s.kpis().sitesNearLimit()).isEqualTo(4);
        for (Site site : s.sites()) {
            assertThat(site.used()).isLessThanOrEqualTo(site.limit());
            assertThat(site.available()).isEqualTo(site.limit() - site.used());
        }
        Site nord = s.sites().get(0);
        assertThat(nord.site()).isEqualTo("Baustelle Nord");
        assertThat(nord.limit()).isEqualTo(10_000.0);
        assertThat(nord.used()).isEqualTo(4_240.0);
        assertThat(s.sites().get(1).site()).isEqualTo("Baustelle Süd");
        assertThat(s.sites().get(1).limit()).isEqualTo(10_000.0);
    }

    @Test
    void checkAgainstAvailableLimit() {
        Check ok = service.check("Baustelle Nord", 4_500);
        assertThat(ok.approved()).isTrue();
        assertThat(ok.result()).isEqualTo("freigegeben");
        assertThat(ok.available()).isEqualTo(5_760.0);
        assertThat(ok.remainingAfter()).isEqualTo(1_260.0);

        Check exact = service.check("baustelle nord", 5_760);
        assertThat(exact.approved()).isTrue();
        assertThat(exact.remainingAfter()).isEqualTo(0.0);

        Check declined = service.check("Baustelle Süd", 12_000);
        assertThat(declined.approved()).isFalse();
        assertThat(declined.result()).isEqualTo("abgelehnt (Limit überschritten)");
        assertThat(declined.remainingAfter()).isEqualTo(declined.available());
    }

    @Test
    void unknownSiteAndInvalidAmount() {
        assertThatThrownBy(() -> service.check("Baustelle West", 100)).isInstanceOf(NotFoundException.class)
                .hasMessageContaining("Baustelle West");
        assertThatThrownBy(() -> service.check("Baustelle Nord", 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.check("", 100)).isInstanceOf(ValidationException.class);
    }

    @Test
    void legacyPosEndpoint() {
        assertThat(service.pos()).hasSize(2);
        assertThat(service.pos().get(0).result()).isEqualTo("freigegeben");
        assertThat(service.pos().get(1).result()).isEqualTo("abgelehnt (Limit überschritten)");
    }
}
