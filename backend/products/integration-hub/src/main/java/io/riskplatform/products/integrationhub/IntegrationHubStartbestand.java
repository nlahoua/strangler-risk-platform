package io.riskplatform.products.integrationhub;

import java.util.List;

/** Seed data of Core Integration Hub - one source for the in-memory store and the database migration. */
public final class IntegrationHubStartbestand {

    private IntegrationHubStartbestand() {
    }

    /** Synthetic operational values; the credit bureau gateway is the bottleneck (cf. as-is analysis, module M0602). */
    public static final List<IntegrationHubStore.ConnectorInput> CONNECTORS = List.of(
            new IntegrationHubStore.ConnectorInput("C01", "SAP S/4HANA · Debitoren", "ERP", "IDoc/XML", 46_800, 0.004, 210, true),
            new IntegrationHubStore.ConnectorInput("C02", "SAP ECC · Debitoren (Bestandskunde)", "ERP", "IDoc/XML", 18_200, 0.007, 340, true),
            new IntegrationHubStore.ConnectorInput("C03", "Creditreform", "AUSKUNFTEI", "SOAP", 7_400, 0.018, 1_380, true),
            new IntegrationHubStore.ConnectorInput("C04", "Schufa (B2B)", "AUSKUNFTEI", "REST", 5_900, 0.012, 1_120, true),
            new IntegrationHubStore.ConnectorInput("C05", "Dun & Bradstreet", "AUSKUNFTEI", "REST", 2_600, 0.021, 1_640, true),
            new IntegrationHubStore.ConnectorInput("C06", "Auskunftei-Gateway · weitere Anbieter", "AUSKUNFTEI", "SOAP", 4_300, 0.046, 2_450, true),
            new IntegrationHubStore.ConnectorInput("C07", "Allianz Trade", "VERSICHERER", "REST", 2_300, 0.006, 520, true),
            new IntegrationHubStore.ConnectorInput("C08", "Coface", "VERSICHERER", "SOAP", 1_500, 0.009, 760, true),
            new IntegrationHubStore.ConnectorInput("C09", "Atradius", "VERSICHERER", "REST", 1_700, 0.005, 480, true),
            new IntegrationHubStore.ConnectorInput("C10", "Syndicate · Maklerportal", "BROKER", "MQ", 3_100, 0.002, 140, true)
    );

    public static final List<IntegrationHubStore.AgencyRequest> REQUESTS = List.of(
            new IntegrationHubStore.AgencyRequest("DE-1001", "Handel Nord GmbH", 120_000, IntegrationHubService.DEFAULT_PROVIDER, true),
            new IntegrationHubStore.AgencyRequest("DE-1002", "Bau Süd AG", 340_000, IntegrationHubService.DEFAULT_PROVIDER, true)
    );

    public static IntegrationHubStore.Data data() {
        return new IntegrationHubStore.Data(CONNECTORS, REQUESTS);
    }
}
