import { PRODUCT_SLUGS } from '../data/products.js';
import { fetchPlatformInfo, fetchServiceInfo, listAllStackContainers } from './compose.js';

export interface FlightCheckResult {
  ok: boolean;
  runningContainers: number;
  expectedContainers: number;
  servicesReady: number;
  databasesUp: number;
  kiAuditorOk: boolean;
  grafanaOk: boolean;
  issues: string[];
}

const EXPECTED_CONTAINERS = 26;

/**
 * Verify all stack preconditions before or after a demo recording run:
 * - 26 containers running (with healthchecks healthy where defined)
 * - all 10 products on deployment=SERVICE and database.status=UP
 * - /ki-auditor/status and /grafana/api/health return HTTP 200
 */
export async function runPreflight(
  repoRoot: string,
  baseUrl: string,
): Promise<FlightCheckResult> {
  const issues: string[] = [];

  const containers = await listAllStackContainers(repoRoot);
  const running = containers.filter((c) => c.state === 'running');
  if (containers.length !== EXPECTED_CONTAINERS) {
    issues.push(`Expected ${EXPECTED_CONTAINERS} containers in compose stack, found ${containers.length}`);
  }
  for (const c of containers) {
    if (c.state !== 'running') {
      issues.push(`Container "${c.service}" (${c.name}) is not running (state=${c.state})`);
    } else if (c.health && c.health !== 'healthy') {
      issues.push(`Container "${c.service}" (${c.name}) healthcheck is "${c.health}" (expected healthy)`);
    }
  }

  let servicesReady = 0;
  let databasesUp = 0;

  const productResults = await Promise.allSettled(
    PRODUCT_SLUGS.map(async (slug) => {
      const info = await fetchServiceInfo(baseUrl, slug);
      return { slug, info };
    }),
  );

  for (let i = 0; i < PRODUCT_SLUGS.length; i++) {
    const slug = PRODUCT_SLUGS[i];
    const res = productResults[i];
    if (res.status === 'rejected') {
      issues.push(`Product "${slug}" /service-info unreachable: ${String(res.reason)}`);
      continue;
    }
    const { info } = res.value;
    if (info.deployment === 'SERVICE') {
      servicesReady += 1;
    } else {
      issues.push(`Product "${slug}" deployment is "${info.deployment}" (expected SERVICE)`);
    }
    if (info.javaVersion && info.javaVersion !== '21') {
      issues.push(`Product "${slug}" javaVersion is "${info.javaVersion}" (expected 21)`);
    }
    if (info.database?.status === 'UP') {
      databasesUp += 1;
    } else {
      issues.push(
        `Product "${slug}" database status is "${info.database?.status ?? 'null'}" (expected UP)`,
      );
    }
  }

  try {
    const platform = await fetchPlatformInfo(baseUrl);
    if (platform.javaVersion !== '17') {
      issues.push(`Monolith /api/platform/info javaVersion is "${platform.javaVersion}" (expected 17)`);
    }
  } catch (err) {
    issues.push(
      `GET ${baseUrl}/api/platform/info failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  let kiAuditorOk = false;
  try {
    const res = await fetch(`${baseUrl}/ki-auditor/status`, {
      signal: AbortSignal.timeout(5_000),
    });
    kiAuditorOk = res.status === 200;
    if (!kiAuditorOk) {
      issues.push(`GET ${baseUrl}/ki-auditor/status returned HTTP ${res.status} (expected 200)`);
    }
  } catch (err) {
    issues.push(
      `GET ${baseUrl}/ki-auditor/status failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  let grafanaOk = false;
  try {
    const res = await fetch(`${baseUrl}/grafana/api/health`, {
      signal: AbortSignal.timeout(5_000),
    });
    grafanaOk = res.status === 200;
    if (!grafanaOk) {
      issues.push(`GET ${baseUrl}/grafana/api/health returned HTTP ${res.status} (expected 200)`);
    }
  } catch (err) {
    issues.push(
      `GET ${baseUrl}/grafana/api/health failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return {
    ok: issues.length === 0,
    runningContainers: running.length,
    expectedContainers: EXPECTED_CONTAINERS,
    servicesReady,
    databasesUp,
    kiAuditorOk,
    grafanaOk,
    issues,
  };
}

export const runPostflight = runPreflight;
