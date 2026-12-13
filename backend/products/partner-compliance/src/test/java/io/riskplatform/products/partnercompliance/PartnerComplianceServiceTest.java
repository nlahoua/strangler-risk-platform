package io.riskplatform.products.partnercompliance;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.AdvancedScreening;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.ListCount;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Monitoring;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.RiskCount;
import io.riskplatform.products.partnercompliance.PartnerComplianceDtos.Screening;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

class PartnerComplianceServiceTest {

    private final PartnerComplianceService service = new PartnerComplianceService();

    @Test
    void normalization() {
        assertThat(PartnerComplianceService.normalize("Shadow Trading Limited")).isEqualTo("shadow trading");
        assertThat(PartnerComplianceService.normalize("  Shadow-Trading   Ltd. ")).isEqualTo("shadow trading");
        assertThat(PartnerComplianceService.normalize("Müller & Söhne GmbH & Co. KG")).isEqualTo("mueller soehne");
        assertThat(PartnerComplianceService.normalize("GmbH")).isEmpty();
    }

    @Test
    void levenshteinAndSimilarity() {
        assertThat(PartnerComplianceService.levenshtein("kitten", "sitting")).isEqualTo(3);
        assertThat(PartnerComplianceService.levenshtein("", "abc")).isEqualTo(3);
        assertThat(PartnerComplianceService.similarity("abcd", "abcd")).isEqualTo(1.0);
        assertThat(PartnerComplianceService.similarity("nebula metal trading", "nebula metals trading")).isCloseTo(0.9524, within(0.0001));
    }

    @Test
    void legalFormVariantMatches() {
        Screening s = service.screen("Shadow Trading Limited", "gb");
        assertThat(s.matched()).isTrue();
        assertThat(s.status()).isEqualTo("HIT");
        assertThat(s.country()).isEqualTo("GB");
        assertThat(s.bestMatch().entry()).isEqualTo("Shadow Trading Ltd");
        assertThat(s.bestMatch().listType()).isEqualTo("SANCTIONS");
        assertThat(s.bestMatch().similarity()).isEqualTo(1.0);
        assertThat(s.threshold()).isEqualTo(0.85);
    }

    @Test
    void possibleMatchAndCandidates() {
        Screening s = service.screen("Erika Mustermann", "DE");
        assertThat(s.matched()).isFalse();
        assertThat(s.status()).isEqualTo("POSSIBLE");
        assertThat(s.candidates()).hasSize(2);
        assertThat(s.candidates().get(0).entry()).isEqualTo("Erika Musterfrau");
        assertThat(s.candidates().get(0).similarity()).isEqualTo(0.75);
        assertThat(s.candidates()).allSatisfy(c -> assertThat(c.similarity()).isGreaterThanOrEqualTo(0.5));
    }

    @Test
    void unrelatedNameIsClear() {
        Screening s = service.screen("Lindenhof Pharma GmbH", "DE");
        assertThat(s.matched()).isFalse();
        assertThat(s.status()).isEqualTo("CLEAR");
        assertThat(s.candidates()).isEmpty();
        assertThat(s.bestMatch()).isNull();
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.screen("", "DE")).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.screen("A".repeat(81), "DE")).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.screen("Muster", "DEU")).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.screen("GmbH & Co. KG", "DE")).isInstanceOf(ValidationException.class);
    }

    @Test
    void lksgRisk() {
        assertThat(PartnerComplianceService.lksgRisk("DE", "Beratung")).isEqualTo("LOW");
        assertThat(PartnerComplianceService.lksgRisk("HK", "Beratung")).isEqualTo("MEDIUM");
        assertThat(PartnerComplianceService.lksgRisk("DE", "Logistik")).isEqualTo("MEDIUM");
        assertThat(PartnerComplianceService.lksgRisk("DE", "Textil")).isEqualTo("HIGH");
    }

    @Test
    void monitoring() {
        Monitoring m = service.monitoring();
        assertThat(m.partners()).hasSize(14);
        assertThat(m.kpis().checked()).isEqualTo(14);
        assertThat(m.kpis().hits()).isEqualTo(4);
        assertThat(m.kpis().hitRate()).isEqualTo(0.2857);
        assertThat(m.kpis().openCases()).isEqualTo(6);
        assertThat(m.byList()).extracting(ListCount::listType).containsExactly("PEP", "SANCTIONS", "WATCHLIST");
        assertThat(m.byList()).extracting(ListCount::count).containsExactly(1, 2, 1);
        assertThat(m.lksg()).extracting(RiskCount::risk).containsExactly("LOW", "MEDIUM", "HIGH");
        assertThat(m.lksg()).extracting(RiskCount::count).containsExactly(6, 5, 3);
        assertThat(service.screenings()).hasSize(14);
    }

    @Test
    void colognePhoneticsAndAdvancedMetrics() {
        assertThat(PartnerComplianceService.colognePhonetic("Maier")).isEqualTo("67");
        assertThat(PartnerComplianceService.colognePhonetic("Meyer")).isEqualTo("67");
        assertThat(PartnerComplianceService.colognePhonetic("Mayr")).isEqualTo("67");
        assertThat(PartnerComplianceService.colognePhonetic("Schmidt")).isEqualTo("862");
        assertThat(PartnerComplianceService.colognePhonetic("Schmitt")).isEqualTo("862");
        assertThat(PartnerComplianceService.colognePhonetic("Müller")).isEqualTo("657");
        assertThat(PartnerComplianceService.colognePhonetic("Miller")).isEqualTo("657");

        assertThat(PartnerComplianceService.damerauLevenshteinOsa("ab", "ba")).isEqualTo(1);
        assertThat(PartnerComplianceService.damerauLevenshteinSimilarity("abcd", "abdc")).isEqualTo(0.75);

        AdvancedScreening adv = service.screenAdvanced("Mustermann Max", "de");
        assertThat(adv.matched()).isTrue();
        assertThat(adv.status()).isEqualTo("HIT");
        assertThat(adv.country()).isEqualTo("DE");
        assertThat(adv.bestMatch().entry()).isEqualTo("Max Mustermann");
        assertThat(adv.metrics().tokenSet()).isEqualTo(1.0);
        assertThat(adv.metrics().phoneticScore()).isEqualTo(1.0);
        assertThat(adv.metrics().jaroWinkler()).isCloseTo(0.7767857142857143, within(1e-9));
        assertThat(adv.metrics().damerauLevenshtein()).isCloseTo(0.4285714285714286, within(1e-9));
        assertThat(adv.metrics().hybridScore()).isCloseTo(0.8995535714285715, within(1e-9));
        assertThat(adv.candidates()).hasSize(3);

        assertThatThrownBy(() -> service.screenAdvanced("GmbH", "DE")).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.screenAdvanced("Max", "DEU")).isInstanceOf(ValidationException.class);
    }
}
