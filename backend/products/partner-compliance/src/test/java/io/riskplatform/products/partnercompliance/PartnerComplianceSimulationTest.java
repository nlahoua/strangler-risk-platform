package io.riskplatform.products.partnercompliance;

import io.riskplatform.common.db.ActivityLog.Event;
import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.SplittableRandom;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Simulation of Partner Screening without Spring and without a database (ADR-0006, SIM-4 to SIM-6). */
class PartnerComplianceSimulationTest {

    @Test
    void thousandTicksStayBoundedKeepTheStartAndRemainValidForTheScreening() {
        PartnerComplianceStore.Data data = PartnerComplianceStartbestand.data();
        Set<String> kinds = new HashSet<>();
        for (long tick = 1; tick <= 1_000; tick++) {
            PartnerComplianceSimulation.Step step = PartnerComplianceSimulation.step(data, tick, new SplittableRandom(2026L * 1_000_003L + tick));
            data = step.data();
            step.events().stream().map(Event::kind).forEach(kinds::add);
            for (Event e : step.events()) {
                assertThat(e.title()).isNotBlank().hasSizeLessThanOrEqualTo(240);
            }
            Set<String> names = new HashSet<>();
            data.partners().forEach(p -> names.add(p.name()));
            assertThat(names).containsAll(PartnerComplianceStartbestand.PARTNERS.stream().map(PartnerComplianceStore.PartnerInput::name).toList());
            assertThat(data.partners().stream().filter(p -> !p.seed()).count()).isLessThanOrEqualTo(PartnerComplianceSimulation.MAX_SIMULATED_PARTNERS);
            assertThat(data.watchlist().stream().filter(e -> !e.seed()).count()).isLessThanOrEqualTo(PartnerComplianceSimulation.MAX_SIMULATED_ENTRIES);
        }
        // Seed data fully preserved
        PartnerComplianceStore.Data end = data;
        assertThat(PartnerComplianceStartbestand.PARTNERS).allMatch(p -> end.partners().stream().anyMatch(x -> x.name().equals(p.name())));
        assertThat(PartnerComplianceStartbestand.WATCHLIST).allMatch(e -> end.watchlist().contains(e));
        // Several kinds of business events occur
        assertThat(kinds).contains("PARTNER_ONBOARDED", "LIST_UPDATED", "PARTNER_OFFBOARDED");
        // Every row of the work list can be taken over into the screening (PRODUKT-APPS I-3)
        PartnerComplianceService service = new PartnerComplianceService(() -> end);
        service.monitoring().partners().forEach(p -> assertThat(service.screen(p.name(), p.country())).isNotNull());
    }

    @Test
    void sameSeedSameSequence() {
        PartnerComplianceStore.Data a = PartnerComplianceStartbestand.data();
        PartnerComplianceStore.Data b = PartnerComplianceStartbestand.data();
        for (long tick = 1; tick <= 50; tick++) {
            a = PartnerComplianceSimulation.step(a, tick, new SplittableRandom(tick)).data();
            b = PartnerComplianceSimulation.step(b, tick, new SplittableRandom(tick)).data();
        }
        assertThat(a).isEqualTo(b);
    }
}
