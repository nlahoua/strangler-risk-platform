package io.riskplatform.platform;

import io.riskplatform.common.NotFoundException;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PlatformServiceTest {

    @Test
    void countsProductsAndEndpointsAndComputesUptime() {
        Instant start = Instant.parse("2026-11-15T08:00:00.750Z");
        Clock clock = Clock.fixed(Instant.parse("2026-11-15T09:00:30Z"), ZoneOffset.UTC);
        PlatformService service = new PlatformService(() -> List.of(
                "/api/default-scoring/portfolio", "/api/default-scoring/predict", "/api/syndicate-desk/portfolio",
                "/api/platform/info", "/error"), clock, start);

        PlatformInfo info = service.info();
        assertThat(info.products()).isEqualTo(2);
        assertThat(info.endpoints()).isEqualTo(4);
        assertThat(info.uptimeSeconds()).isEqualTo(3_630);
        assertThat(info.startedAt()).isEqualTo("2026-11-15T08:00:00Z");
        assertThat(info.javaVersion()).matches("\\d+");
        assertThat(info.springBoot()).matches("\\d+\\.\\d+");
        assertThat(info.heapMaxMb()).isPositive();
    }

    @Test
    void serviceInfoDistinguishesMonolithAndService() {
        Clock clock = Clock.fixed(Instant.parse("2026-11-15T09:00:00Z"), ZoneOffset.UTC);
        PlatformService monolith = new PlatformService(() -> List.of(
                "/api/default-scoring/portfolio", "/api/syndicate-desk/portfolio", "/api/{product}/service-info", "/api/platform/info"),
                clock, Instant.parse("2026-11-15T08:00:00Z"));
        PlatformService service = new PlatformService(() -> List.of(
                "/api/default-scoring/portfolio", "/api/default-scoring/predict", "/api/{product}/service-info", "/api/platform/info"),
                clock, Instant.parse("2026-11-15T08:00:00Z"));

        ServiceInfo inMonolith = monolith.serviceInfo("syndicate-desk");
        assertThat(inMonolith.deployment()).isEqualTo(ServiceInfo.MONOLITH);
        assertThat(inMonolith.productsInProcess()).containsExactly("default-scoring", "syndicate-desk");
        assertThat(inMonolith.endpointsInProcess()).isEqualTo(3);
        assertThat(inMonolith.productName()).isEqualTo("Multi-Insurer Desk");
        assertThat(inMonolith.instance()).matches("[0-9a-f]{8}");

        ServiceInfo own = service.serviceInfo("default-scoring");
        assertThat(own.deployment()).isEqualTo(ServiceInfo.SERVICE);
        assertThat(own.productsInProcess()).containsExactly("default-scoring");
        assertThat(own.instance()).isNotEqualTo(inMonolith.instance());

        assertThatThrownBy(() -> service.serviceInfo("syndicate-desk"))
                .isInstanceOf(NotFoundException.class)
                .hasMessageContaining("läuft nicht in diesem Prozess");
    }

    @Test
    void versionIsReducedToMajorMinor() {
        assertThat(PlatformService.majorMinor("3.5.16")).isEqualTo("3.5");
        assertThat(PlatformService.majorMinor(null)).isEqualTo("3.x");
    }
}
