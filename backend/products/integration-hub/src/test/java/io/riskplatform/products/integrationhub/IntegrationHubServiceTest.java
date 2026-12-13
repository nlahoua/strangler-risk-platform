package io.riskplatform.products.integrationhub;

import io.riskplatform.common.ValidationException;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Connector;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.HourlyMessages;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Topology;
import io.riskplatform.products.integrationhub.IntegrationHubDtos.Transformation;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class IntegrationHubServiceTest {

    private final IntegrationHubService service = new IntegrationHubService();

    @Test
    void agencyScoreIsDerivedFromTheName() {
        assertThat(IntegrationHubService.agencyScore("Handel Nord GmbH")).isEqualTo(45);
        assertThat(IntegrationHubService.agencyScore("Bau Süd AG")).isEqualTo(59);
        assertThat(IntegrationHubService.agencyScore("Musterbau GmbH")).isEqualTo(86);
        assertThat(IntegrationHubService.recommendation(70)).isEqualTo("kreditwürdig");
        assertThat(IntegrationHubService.recommendation(69)).isEqualTo("eingeschränkt kreditwürdig");
        assertThat(IntegrationHubService.recommendation(50)).isEqualTo("eingeschränkt kreditwürdig");
        assertThat(IntegrationHubService.recommendation(49)).isEqualTo("nicht kreditwürdig");
    }

    @Test
    void statusThresholds() {
        assertThat(IntegrationHubService.status(0.0099, 999)).isEqualTo("OK");
        assertThat(IntegrationHubService.status(0.01, 100)).isEqualTo("WARN");
        assertThat(IntegrationHubService.status(0.0, 1_000)).isEqualTo("WARN");
        assertThat(IntegrationHubService.status(0.03, 100)).isEqualTo("CRIT");
        assertThat(IntegrationHubService.status(0.0, 2_000)).isEqualTo("CRIT");
    }

    @Test
    void transformation() {
        Transformation t = service.transform("DE-1001", "Handel Nord GmbH", 120_000, null);
        assertThat(t.idoc()).contains("<KUNNR>DE-1001</KUNNR>").contains("<NAME1>Handel Nord GmbH</NAME1>")
                .contains("<OBLIGO>120000.00</OBLIGO>");
        assertThat(t.canonical().customer().id()).isEqualTo("DE-1001");
        assertThat(t.canonical().exposure()).isEqualTo(120_000.0);
        assertThat(t.canonical().source()).isEqualTo("SAP");
        assertThat(t.agency().provider()).isEqualTo("Creditreform");
        assertThat(t.agency().score()).isEqualTo(45);
        assertThat(t.agency().recommendation()).isEqualTo("nicht kreditwürdig");

        Transformation escaped = service.transform("X-1", "Müller & <Söhne>", 1, "schufa");
        assertThat(escaped.idoc()).contains("Müller &amp; &lt;Söhne&gt;");
        assertThat(escaped.agency().provider()).isEqualTo("Schufa");
    }

    @Test
    void validation() {
        assertThatThrownBy(() -> service.transform("DE 1001", "A", 1, null)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.transform("DE-1", " ", 1, null)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.transform("DE-1", "A", -1, null)).isInstanceOf(ValidationException.class);
        assertThatThrownBy(() -> service.transform("DE-1", "A", 1, "Unbekannt")).isInstanceOf(ValidationException.class);
    }

    @Test
    void topology() {
        Topology t = service.topology();
        assertThat(t.connectors()).hasSize(10);
        assertThat(t.connectors()).extracting(Connector::type).containsOnly("ERP", "AUSKUNFTEI", "VERSICHERER", "BROKER");
        assertThat(t.connectors()).extracting(Connector::protocol).containsOnly("IDoc/XML", "REST", "SOAP", "MQ");
        for (Connector c : t.connectors()) {
            assertThat(c.status()).isEqualTo(IntegrationHubService.status(c.errorRate(), c.p95Ms()));
        }
        double auskunfteiP95 = t.connectors().stream().filter(c -> c.type().equals("AUSKUNFTEI")).mapToInt(Connector::p95Ms).min().orElseThrow();
        double othersP95 = t.connectors().stream().filter(c -> !c.type().equals("AUSKUNFTEI")).mapToInt(Connector::p95Ms).max().orElseThrow();
        assertThat(auskunfteiP95).isGreaterThan(othersP95);
        assertThat(t.kpis().messagesPerDay()).isEqualTo(93_800);
        assertThat(t.kpis().errorRate()).isEqualTo(0.0087);
        assertThat(t.kpis().p95Ms()).isEqualTo(2_450);
        assertThat(t.hourly()).hasSize(24);
        assertThat(t.hourly().stream().mapToLong(HourlyMessages::messages).sum()).isEqualTo(93_800);
        assertThat(service.integrations()).hasSize(2);
    }
}
