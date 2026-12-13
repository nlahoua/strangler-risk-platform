package io.riskplatform.platform;

import io.riskplatform.common.db.DatabaseInfoService;
import io.riskplatform.common.db.SimulationEngine;

import java.util.List;

/**
 * Operational data of a product from the perspective of the process serving it.
 *
 * @param product            product identifier as in the API path, e.g. "integration-hub"
 * @param productName        display name, e.g. "Core Integration Hub"
 * @param deployment         {@code MONOLITH} (several products in this process) or {@code SERVICE} (own process)
 * @param instance           identifier of the process (random per start); same identifier = same process
 * @param productsInProcess  all products served by this process
 * @param endpointsInProcess business API endpoints of this process
 * @param javaVersion        Java major version, e.g. "17"
 * @param springBoot         Spring Boot version without patch level, e.g. "3.5"
 * @param startedAt          start time (UTC, ISO-8601)
 * @param uptimeSeconds      uptime in seconds
 * @param heapUsedMb         used heap in MB
 * @param heapMaxMb          maximum heap in MB
 * @param database           operational data of its own database (ADR-0006); {@code null} without a database (monolith)
 * @param simulation         state of the simulation in the container; {@code null} without a database (monolith)
 */
public record ServiceInfo(String product, String productName, String deployment, String instance,
                          List<String> productsInProcess, int endpointsInProcess, String javaVersion,
                          String springBoot, String startedAt, long uptimeSeconds, long heapUsedMb, long heapMaxMb,
                          DatabaseInfoService.Info database, SimulationEngine.Info simulation) {

    public static final String MONOLITH = "MONOLITH";
    public static final String SERVICE = "SERVICE";
}
