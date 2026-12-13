package io.riskplatform.products.integrationhub;

import java.util.List;

/**
 * Data set of Core Integration Hub (ADR-0006): connectors with current operational values and credit bureau requests from the
 * customer ERP. In memory in the monolith, in "OnPremises_integration-hub-db" in the product container.
 */
public interface IntegrationHubStore {

    record ConnectorInput(String id, String name, String type, String protocol, long messagesPerDay, double errorRate,
                          int p95Ms, boolean seed) {}

    /** Credit bureau request: debtor from the ERP (SAP KUNNR), name, exposure and the requested credit bureau. */
    record AgencyRequest(String debtorNo, String name, double amount, String provider, boolean seed) {}

    record Data(List<ConnectorInput> connectors, List<AgencyRequest> requests) {}

    Data load();
}
