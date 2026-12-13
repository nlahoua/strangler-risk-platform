package io.riskplatform.products.integrationhub;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Core Integration Hub without Spring and database (ADR-0006). */
class IntegrationHubSimulationTest {

    @Test
    void thousandTicksStayPlausibleAndTransformStaysValid() {
        IntegrationHubStore.Data data = IntegrationHubStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            IntegrationHubSimulation.Step step = IntegrationHubSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.requests().stream().filter(q -> !q.seed()).count()).isLessThanOrEqualTo(IntegrationHubSimulation.MAX_SIMULATED_REQUESTS);
            data.connectors().forEach(c -> assertThat(c.errorRate()).isBetween(0.0, 1.0));
        }
        assertThat(data.connectors()).hasSameSizeAs(IntegrationHubStartbestand.CONNECTORS);
        assertThat(kinds).contains("CONNECTOR", "AGENCY_REQUEST");
        IntegrationHubStore.Data end = data;
        IntegrationHubService service = new IntegrationHubService(() -> end);
        service.integrations().forEach(i -> assertThat(service.transform(i.debtorNo(), i.customer(), i.exposure(), i.provider())).isNotNull());
    }
}
