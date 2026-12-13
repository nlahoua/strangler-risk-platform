package io.riskplatform.products.suretybonds;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Core Surety Bonds without Spring and database (ADR-0006). */
class SuretyBondsSimulationTest {

    @Test
    void thousandWeeksBoundedFacilitiesRespectedAndIssueStaysValid() {
        SuretyBondsStore.Data data = SuretyBondsStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            SuretyBondsSimulation.Step step = SuretyBondsSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.sureties().stream().filter(x -> !x.seed()).count()).isLessThanOrEqualTo(SuretyBondsSimulation.MAX_SIMULATED);
        }
        SuretyBondsStore.Data end = data;
        assertThat(SuretyBondsStartbestand.SURETIES).allMatch(s -> end.sureties().stream().anyMatch(x -> x.id().equals(s.id())));
        assertThat(kinds).contains("APPLICATION", "STAGE", "ISSUED");
        SuretyBondsService service = new SuretyBondsService(() -> end);
        service.portfolio().sureties().forEach(s -> assertThat(service.issue(s.principal(), s.amount(), s.termMonths())).isNotNull());
    }

    /** Long run (20,000 weeks): the pipeline does not back up, and new applications start in the rolling calendar window. */
    @Test
    void longRunPipelineFlowsAndCalendarStaysInTheWindow() {
        SuretyBondsStore.Data data = SuretyBondsStartbestand.data();
        for (long tick = 1; tick <= 20_000; tick++) {
            data = SuretyBondsSimulation.step(data, tick, new SplittableRandom(tick)).data();
        }
        long waiting = data.sureties().stream().filter(x -> !x.seed() && SuretyBondsService.ANTRAG.equals(x.stage())).count();
        assertThat(waiting).isLessThan(15);
        java.time.YearMonth last = SuretyBondsSimulation.CALENDAR_START.plusMonths(SuretyBondsSimulation.CALENDAR_MONTHS - 1);
        data.sureties().stream().filter(x -> !x.seed())
                .forEach(x -> assertThat(java.time.YearMonth.parse(x.start())).isBetween(SuretyBondsSimulation.CALENDAR_START, last));
    }
}
