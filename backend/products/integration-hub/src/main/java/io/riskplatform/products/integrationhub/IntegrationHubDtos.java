package io.riskplatform.products.integrationhub;

import java.util.List;

/**
 * JSON structures of the API {@code /api/integration-hub}. Ratios 0..1, latencies in ms.
 * Connector types: {@code ERP}, {@code AUSKUNFTEI} (credit bureau), {@code VERSICHERER} (insurer), {@code BROKER};
 * status: {@code OK}, {@code WARN}, {@code CRIT}.
 */
public final class IntegrationHubDtos {

    private IntegrationHubDtos() {}

    /**
     * Existing endpoint {@code GET /integrations}.
     *
     * @param recommendation "kreditwürdig", "eingeschränkt kreditwürdig" or "nicht kreditwürdig"
     *                       (creditworthy, partially creditworthy, not creditworthy)
     */
    public record Integration(String debtorNo, String customer, double exposure, String provider, int score,
                              String recommendation) {}

    /** {@code GET /topology}: connectors of the integration layer with operational metrics. */
    public record Topology(Kpis kpis, Thresholds thresholds, List<Connector> connectors, List<HourlyMessages> hourly) {}

    /**
     * @param connectors     number of connectors
     * @param messagesPerDay messages per day across all connectors
     * @param errorRate      error rate across all messages (volume-weighted) 0..1
     * @param p95Ms          highest P95 latency of any connector in ms
     */
    public record Kpis(int connectors, long messagesPerDay, double errorRate, int p95Ms) {}

    /**
     * Thresholds from which the status is derived: CRIT from critErrorRate or critP95Ms,
     * WARN from warnErrorRate or warnP95Ms (warnP95Ms is also the SLA for the P95 latency).
     */
    public record Thresholds(int warnP95Ms, int critP95Ms, double warnErrorRate, double critErrorRate) {}

    /**
     * @param type     ERP, AUSKUNFTEI, VERSICHERER or BROKER
     * @param protocol "IDoc/XML", "REST", "SOAP" or "MQ"
     * @param status   OK, WARN or CRIT (derived from error rate and P95 latency)
     */
    public record Connector(String id, String name, String type, String protocol, long messagesPerDay,
                            double errorRate, int p95Ms, String status) {}

    /** @param hour hour 0..23 */
    public record HourlyMessages(int hour, long messages) {}

    /**
     * {@code GET /transform}: SAP IDoc → canonical Core Risk model → credit bureau response.
     *
     * @param idoc simplified SAP IDoc (DEBMAS07, XML, multi-line)
     */
    public record Transformation(String idoc, Canonical canonical, AgencyAnswer agency) {}

    /** @param exposure exposure in €; @param source source system ("SAP") */
    public record Canonical(Customer customer, double exposure, String source) {}

    public record Customer(String id, String name) {}

    /**
     * @param score          simulated credit bureau score 40..95
     * @param recommendation "kreditwürdig" (≥ 70), "eingeschränkt kreditwürdig" (50–69), "nicht kreditwürdig" (&lt; 50)
     */
    public record AgencyAnswer(String provider, String customer, int score, String recommendation) {}
}
