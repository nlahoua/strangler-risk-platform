package io.riskplatform.products.syndicatedesk;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Multi-Insurer Desk without Spring and database (ADR-0006). */
class SyndicateDeskSimulationTest {

    @Test
    void thousandTicksBoundedAndAllocationStaysValid() {
        SyndicateDeskStore.Data data = SyndicateDeskStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            SyndicateDeskSimulation.Step step = SyndicateDeskSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().forEach(e -> assertThat(e).isNotNull());
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.customers().stream().filter(c -> !c.seed()).count()).isLessThanOrEqualTo(SyndicateDeskSimulation.MAX_SIMULATED);
        }
        assertThat(kinds).contains("NEW_DEMAND", "CHANGED_DEMAND", "CAPACITY");
        SyndicateDeskStore.Data end = data;
        SyndicateDeskService service = new SyndicateDeskService(() -> end);
        service.portfolio().customers().forEach(c -> assertThat(service.allocateAdditional(c.requiredLimit())).isNotNull());
    }

    /** Long run (20,000 ticks): the limit requirement of the seed customers stays at 60-160% of the initial value. */
    @Test
    void longRunSeedDemandStaysInItsBand() {
        SyndicateDeskStore.Data data = SyndicateDeskStartbestand.data();
        for (long tick = 1; tick <= 20_000; tick++) {
            data = SyndicateDeskSimulation.step(data, tick, new SplittableRandom(tick)).data();
        }
        data.customers().stream().filter(SyndicateDeskStore.CustomerInput::seed).forEach(c -> {
            double base = SyndicateDeskSimulation.baseLimit(c);
            assertThat(c.requiredLimit()).isBetween(base * 0.6 - 50_000, base * 1.6 + 50_000);
        });
    }
}
