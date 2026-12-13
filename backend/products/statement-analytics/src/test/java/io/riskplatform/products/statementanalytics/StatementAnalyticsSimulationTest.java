package io.riskplatform.products.statementanalytics;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.Set;
import java.util.SplittableRandom;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Statement Analytics without Spring and database (ADR-0006). */
class StatementAnalyticsSimulationTest {

    @Test
    void thousandTicksProduceBalancesTheAnalysisAccepts() {
        StatementAnalyticsStore.Data data = StatementAnalyticsStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            StatementAnalyticsSimulation.Step step = StatementAnalyticsSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            assertThat(data.statements().stream().filter(s -> !s.seed()).count()).isLessThanOrEqualTo(StatementAnalyticsSimulation.MAX_SIMULATED);
        }
        assertThat(kinds).contains("STATEMENT", "FOLLOW_UP");
        StatementAnalyticsStore.Data end = data;
        StatementAnalyticsService service = new StatementAnalyticsService(() -> end);
        service.portfolio().companies().forEach(c -> {
            var b = c.balance();
            assertThat(service.analyze(b.equity(), b.totalAssets(), b.ebit(), b.interest(), b.currentAssets(), b.currentLiab())).isNotNull();
        });
    }

    /** Long run (20,000 ticks): fiscal years stay ≤ 2026, total assets plausible, the simulation stays alive. */
    @Test
    void longRunKeepsFiscalYearsAndBalancesPlausible() {
        StatementAnalyticsStore.Data data = StatementAnalyticsStartbestand.data();
        int lateEvents = 0;
        for (long tick = 1; tick <= 20_000; tick++) {
            StatementAnalyticsSimulation.Step step = StatementAnalyticsSimulation.step(data, tick, new SplittableRandom(tick));
            data = step.data();
            if (tick > 19_000) {
                lateEvents += step.events().size();
            }
        }
        assertThat(data.statements()).allMatch(s -> s.fiscalYear() <= StatementAnalyticsSimulation.LATEST_FISCAL_YEAR)
                .allMatch(s -> s.balance().totalAssets() <= 70_000_000);
        assertThat(lateEvents).isPositive();
    }
}
