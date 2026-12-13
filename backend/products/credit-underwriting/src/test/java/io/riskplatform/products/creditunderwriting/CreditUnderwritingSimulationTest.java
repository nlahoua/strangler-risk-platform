package io.riskplatform.products.creditunderwriting;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Core Credit Underwriting without Spring and database (ADR-0006). */
class CreditUnderwritingSimulationTest {

    @Test
    void thousandTicksBoundedWithValidUnderwriting() {
        CreditUnderwritingStore.Data data = CreditUnderwritingStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            CreditUnderwritingSimulation.Step step = CreditUnderwritingSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.applications().stream().filter(a -> !a.seed()).count()).isLessThanOrEqualTo(CreditUnderwritingSimulation.MAX_SIMULATED);
        }
        assertThat(kinds).contains("APPLICATION", "RESCORE", "UNDERWRITER");
        CreditUnderwritingStore.Data end = data;
        CreditUnderwritingService service = new CreditUnderwritingService(() -> end);
        service.underwriting().applications().forEach(a -> assertThat(service.underwrite(a.requestedLimit(), a.buyerScore())).isNotNull());
    }

    /** Long run (20,000 ticks): scores of the seed applications stay close to their initial value. */
    @Test
    void longRunSeedScoresStayNearTheirStartValue() {
        CreditUnderwritingStore.Data data = CreditUnderwritingStartbestand.data();
        for (long tick = 1; tick <= 20_000; tick++) {
            data = CreditUnderwritingSimulation.step(data, tick, new SplittableRandom(tick)).data();
        }
        data.applications().stream().filter(CreditUnderwritingStore.LimitApplication::seed).forEach(a ->
                assertThat(a.buyerScore()).isBetween(CreditUnderwritingSimulation.baseScore(a) - 20, CreditUnderwritingSimulation.baseScore(a) + 20));
    }
}
