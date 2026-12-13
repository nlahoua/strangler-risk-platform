package io.riskplatform.products.poscredit;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.SplittableRandom;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Core POS Credit without Spring and database (ADR-0006). */
class PosCreditSimulationTest {

    @Test
    void thousandTicksKeepSitesAndValidChecks() {
        PosCreditStore.Data data = PosCreditStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            PosCreditSimulation.Step step = PosCreditSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            // A business day has at most 66 ticks of 3 requests each, plus the requests of the seed data
            assertThat(data.requests()).hasSizeLessThanOrEqualTo(PosCreditStartbestand.REQUESTS.size() + 3 * 66);
            data.sites().forEach(s -> assertThat(s.openingUsed()).isNotNegative());
        }
        assertThat(data.sites()).hasSameSizeAs(PosCreditStartbestand.SITES);
        assertThat(kinds).contains("NEW_DAY", "POS_DECLINED", "PAYMENT");
        PosCreditStore.Data end = data;
        PosCreditService service = new PosCreditService(() -> end);
        service.sites().sites().forEach(s -> assertThat(service.check(s.site(), 4_500)).isNotNull());
    }

    @Test
    void startStateMatchesTheFormerFixedDay() {
        var sites = new PosCreditService().sites();
        assertThat(sites.kpis().requestsToday()).isEqualTo(115);
        assertThat(sites.hourly()).hasSize(11);
    }
}
