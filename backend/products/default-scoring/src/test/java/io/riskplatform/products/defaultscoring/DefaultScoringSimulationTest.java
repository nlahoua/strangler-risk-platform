package io.riskplatform.products.defaultscoring;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Default Risk AI without Spring and database (ADR-0006). */
class DefaultScoringSimulationTest {

    @Test
    void thousandTicksKeepTwelveWeeksAndValidPredictions() {
        DefaultScoringStore.Data data = DefaultScoringStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            DefaultScoringSimulation.Step step = DefaultScoringSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.weeks()).hasSizeLessThanOrEqualTo(DefaultScoringStartbestand.COMPANIES.size() * DefaultScoringService.WEEKS);
        }
        assertThat(kinds).contains("WEEKLY_RUN", "EARLY_WARNING");
        DefaultScoringStore.Data end = data;
        DefaultScoringService service = new DefaultScoringService(() -> end);
        assertThat(service.portfolio().companies()).hasSameSizeAs(DefaultScoringStartbestand.COMPANIES);
        service.portfolio().companies().forEach(c -> {
            assertThat(c.history()).hasSize(DefaultScoringService.WEEKS);
            assertThat(service.predict(c.daysPastDue(), c.cancellations(), c.lateRatio())).isNotNull();
        });
    }

    /** Long run (~3,300 weeks): deteriorations fade away, the portfolio stays close to the initial picture instead of 100%. */
    @Test
    void longRunStaysNearTheNormalLevel() {
        DefaultScoringStore.Data data = DefaultScoringStartbestand.data();
        for (long tick = 1; tick <= 20_000; tick++) {
            data = DefaultScoringSimulation.step(data, tick, new SplittableRandom(tick)).data();
        }
        DefaultScoringStore.Data end = data;
        var companies = new DefaultScoringService(() -> end).portfolio().companies();
        double avgDays = companies.stream().mapToDouble(c -> c.daysPastDue()).average().orElseThrow();
        assertThat(avgDays).isLessThan(35);
        assertThat(companies.stream().filter(c -> DefaultScoringService.HIGH.equals(c.band())).count()).isLessThan(companies.size());
        companies.forEach(c -> {
            double[] base = DefaultScoringSimulation.normalLevel(c.company(), null);
            assertThat(c.daysPastDue()).isBetween(Math.max(0, base[0] - 15), base[0] + 45);
        });
    }
}
