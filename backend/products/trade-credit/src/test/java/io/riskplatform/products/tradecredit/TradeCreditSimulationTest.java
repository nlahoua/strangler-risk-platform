package io.riskplatform.products.tradecredit;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.SplittableRandom;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Core Trade Credit without Spring and database (ADR-0006). */
class TradeCreditSimulationTest {

    @Test
    void thousandBusinessDaysStayInsideTheValidatedRanges() {
        TradeCreditStore.Data data = TradeCreditStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            TradeCreditSimulation.Step step = TradeCreditSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.postings()).hasSizeLessThanOrEqualTo(TradeCreditSimulation.MAX_POSTINGS);
        }
        assertThat(data.debtors()).hasSameSizeAs(TradeCreditStartbestand.DEBTORS);
        assertThat(kinds).contains("INVOICE", "PAYMENT", "SCORE");
        // Taking over every row into the limit calculation stays valid (PRODUKT-APPS I-3)
        TradeCreditStore.Data end = data;
        TradeCreditService service = new TradeCreditService(() -> end);
        service.portfolio().debtors().forEach(d -> assertThat(service.evaluate(d.revenue(), d.score(), d.daysOverdue())).isNotNull());
    }

    /** Long run (20,000 business days): scores fluctuate around their initial value instead of drifting to the bounds. */
    @Test
    void longRunScoresStayNearTheirStartValue() {
        TradeCreditStore.Data data = TradeCreditStartbestand.data();
        for (long tick = 1; tick <= 20_000; tick++) {
            data = TradeCreditSimulation.step(data, tick, new SplittableRandom(tick)).data();
        }
        data.debtors().forEach(x -> assertThat(x.score()).isBetween(TradeCreditSimulation.baseScore(x) - 15,
                TradeCreditSimulation.baseScore(x) + 15));
    }
}
