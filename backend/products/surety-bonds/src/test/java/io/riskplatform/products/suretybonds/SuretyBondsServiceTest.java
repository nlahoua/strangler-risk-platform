package io.riskplatform.products.suretybonds;

import io.riskplatform.common.NotFoundException;
import io.riskplatform.common.ValidationException;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Facility;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Issue;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Maturity;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Portfolio;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.StageSummary;
import io.riskplatform.products.suretybonds.SuretyBondsDtos.Step;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SuretyBondsServiceTest {

    private final SuretyBondsService service = new SuretyBondsService();

    @Test
    void maturityQuarterAndFee() {
        assertThat(SuretyBondsService.maturityQuarter("2025-03", 24)).isEqualTo("Q1 2027");
        assertThat(SuretyBondsService.maturityQuarter("2026-11", 14)).isEqualTo("Q1 2028");
        assertThat(SuretyBondsService.maturityQuarter("2026-04", 20)).isEqualTo("Q4 2027");
        assertThat(SuretyBondsService.fee(400_000, 1.1, 24)).isEqualTo(8_800.0);
    }

    @Test
    void portfolio() {
        Portfolio p = service.portfolio();
        assertThat(p.sureties()).hasSize(22);
        assertThat(p.stages()).extracting(StageSummary::stage).containsExactly("Antrag", "Prüfung", "Policierung", "Urkunde");
        assertThat(p.stages()).extracting(StageSummary::count).containsExactly(3, 2, 2, 15);
        assertThat(p.kpis().active()).isEqualTo(15);
        assertThat(p.kpis().volume()).isEqualTo(9_720_000.0);
        assertThat(p.kpis().facilityUtilization()).isEqualTo(0.6735);
        assertThat(p.kpis().avgMinutesDigital()).isEqualTo(14.7);
        assertThat(p.maturities()).extracting(Maturity::quarter).containsExactly(
                "Q1 2027", "Q2 2027", "Q3 2027", "Q4 2027", "Q1 2028", "Q2 2028", "Q3 2028", "Q4 2028");
        double maturing = p.maturities().stream().mapToDouble(Maturity::amount).sum();
        assertThat(maturing).isEqualTo(p.kpis().volume());
        assertThat(p.maturities().get(3).amount()).isEqualTo(4_090_000.0);
        Facility alpenland = p.facilities().stream().filter(f -> f.principal().startsWith("Alpenland")).findFirst().orElseThrow();
        assertThat(alpenland.used()).isEqualTo(1_170_000.0);
        assertThat(alpenland.utilization()).isEqualTo(0.78);
        assertThat(p.sureties()).allSatisfy(s ->
                assertThat(s.document() != null).isEqualTo(s.stage().equals("Urkunde")));
    }

    @Test
    void issueWithinFacility() {
        Issue ok = service.issue("Musterbau GmbH", 400_000, 24);
        assertThat(ok.withinFacility()).isTrue();
        assertThat(ok.status()).isEqualTo("Urkunde ausgestellt");
        assertThat(ok.document()).isEqualTo("urkunde-S-1023.pdf (digital signiert)");
        assertThat(ok.fee()).isEqualTo(8_800.0);
        assertThat(ok.steps()).extracting(Step::step).containsExactly("Antrag", "Prüfung", "Policierung", "Urkunde");
        assertThat(ok.steps()).allSatisfy(s -> assertThat(s.ok()).isTrue());
    }

    @Test
    void issueBeyondFacilityIsRejected() {
        Issue rejected = service.issue("Alpenland Tiefbau GmbH & Co. KG", 400_000, 24);
        assertThat(rejected.withinFacility()).isFalse();
        assertThat(rejected.status()).isEqualTo("abgelehnt (Avalrahmen überschritten)");
        assertThat(rejected.document()).isNull();
        assertThat(rejected.fee()).isEqualTo(0.0);
        assertThat(rejected.steps().get(0).ok()).isTrue();
        assertThat(rejected.steps().get(1).ok()).isFalse();

        assertThat(service.issue("Alpenland Tiefbau GmbH & Co. KG", 330_000, 12).withinFacility()).isTrue();
        assertThat(service.issue("Alpenland Tiefbau GmbH & Co. KG", 330_000.01, 12).withinFacility()).isFalse();
    }

    @Test
    void unknownPrincipalAndValidation() {
        assertThatThrownBy(() -> service.issue("Unbekannt AG", 1_000, 12)).isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> service.issue("Musterbau GmbH", 1_000, 0)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.issue("Musterbau GmbH", 1_000, 121)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.issue("Musterbau GmbH", -5, 12)).isInstanceOf(ValidationException.class);
        assertThat(service.sureties()).hasSize(22);
    }
}
