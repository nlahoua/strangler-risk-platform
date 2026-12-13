package io.riskplatform.platform;

/**
 * {@code GET /api/platform/info}: operational data of the running platform (no host names, paths or env variables).
 *
 * @param application   application name
 * @param javaVersion   Java feature version, e.g. "17"
 * @param springBoot    Spring Boot version major.minor, e.g. "3.5"
 * @param startedAt     JVM start time, ISO-8601 in UTC, to the second
 * @param uptimeSeconds uptime in seconds
 * @param products      number of product APIs under {@code /api/<product>}
 * @param endpoints     number of GET endpoints under {@code /api}
 * @param heapUsedMb    used heap in MB
 * @param heapMaxMb     maximum heap in MB
 */
public record PlatformInfo(String application, String javaVersion, String springBoot, String startedAt,
                           long uptimeSeconds, int products, int endpoints, long heapUsedMb, long heapMaxMb) {}
