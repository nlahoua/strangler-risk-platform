package io.riskplatform.products.loanorigination;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Core Loan Origination without Spring and database (ADR-0006). */
class LoanOriginationSimulationTest {

    @Test
    void thousandTicksBoundedWithValidDecisions() {
        LoanOriginationStore.Data data = LoanOriginationStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            LoanOriginationSimulation.Step step = LoanOriginationSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.requests().stream().filter(r -> !r.seed()).count()).isLessThanOrEqualTo(LoanOriginationSimulation.MAX_SIMULATED);
        }
        LoanOriginationStore.Data end = data;
        assertThat(LoanOriginationStartbestand.REQUESTS).allMatch(s -> end.requests().stream().anyMatch(r -> r.requestId().equals(s.requestId())));
        assertThat(kinds).contains("APPLICATION", "REVIEW_DONE");
        LoanOriginationService service = new LoanOriginationService(() -> end);
        service.pipeline().applications().forEach(a -> assertThat(service.decide(a.amount(), a.rating(), a.collateralRatio())).isNotNull());
    }
}
