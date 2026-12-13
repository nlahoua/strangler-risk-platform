import { execCommand, type ExecResult } from '../util/exec.js';

export interface ComposeContainerStatus {
  service: string;
  name: string;
  state: string;
  health: string;
}

export async function runCompose(
  repoRoot: string,
  args: string[],
  allowNonZero = false,
): Promise<ExecResult> {
  return execCommand('docker', ['compose', ...args], {
    cwd: repoRoot,
    allowNonZero,
    timeoutMs: 90_000,
  });
}

export async function stopService(repoRoot: string, service: string): Promise<ExecResult> {
  // Execute `docker compose stop <service>` directly (without --profile so the exact command matches DREHBUCH.md;
  // fall back to `--profile services stop` only if Compose refuses without profile).
  const direct = await runCompose(repoRoot, ['stop', service], true);
  if (direct.exitCode === 0) {
    return direct;
  }
  return runCompose(repoRoot, ['--profile', 'services', 'stop', service], true);
}

export async function startService(repoRoot: string, service: string): Promise<ExecResult> {
  return runCompose(repoRoot, ['--profile', 'services', 'start', service], true);
}

interface ComposePsItem {
  Service?: string;
  Name?: string;
  State?: string;
  Health?: string;
}

export async function listAllStackContainers(
  repoRoot: string,
): Promise<ComposeContainerStatus[]> {
  const res = await runCompose(repoRoot, [
    '--profile',
    'services',
    '--profile',
    'monitoring',
    'ps',
    '--all',
    '--format',
    'json',
  ]);

  const raw = res.stdout.trim();
  if (!raw) {
    return [];
  }

  const items: ComposePsItem[] = [];
  if (raw.startsWith('[')) {
    const parsed = JSON.parse(raw) as ComposePsItem[];
    items.push(...parsed);
  } else {
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('{')) {
        items.push(JSON.parse(trimmed) as ComposePsItem);
      }
    }
  }

  return items.map((item) => ({
    service: String(item.Service ?? ''),
    name: String(item.Name ?? ''),
    state: String(item.State ?? '').toLowerCase(),
    health: String(item.Health ?? '').toLowerCase(),
  }));
}

export interface ProductServiceInfo {
  product: string;
  deployment: string;
  javaVersion?: string;
  database: { status: string; container?: string } | null;
}

export interface PlatformInfo {
  application?: string;
  javaVersion?: string;
  products?: number;
}

export async function fetchPlatformInfo(baseUrl: string): Promise<PlatformInfo> {
  const res = await fetch(`${baseUrl}/api/platform/info`, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) {
    throw new Error(`GET /api/platform/info failed with HTTP ${res.status}`);
  }
  return (await res.json()) as PlatformInfo;
}

export async function fetchServiceInfo(
  baseUrl: string,
  product: string,
): Promise<ProductServiceInfo> {
  const res = await fetch(`${baseUrl}/api/${product}/service-info`, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) {
    throw new Error(`GET /api/${product}/service-info failed with HTTP ${res.status}`);
  }
  return (await res.json()) as ProductServiceInfo;
}

export async function waitForProductDeployment(
  baseUrl: string,
  product: string,
  predicate: (info: ProductServiceInfo) => boolean,
  description: string,
  timeoutMs = 60_000,
  pollIntervalMs = 350,
): Promise<{ elapsedMs: number; info: ProductServiceInfo }> {
  const start = performance.now();
  let lastError = '';
  let lastDeployment = '';

  while (performance.now() - start < timeoutMs) {
    try {
      const info = await fetchServiceInfo(baseUrl, product);
      lastDeployment = `${info.deployment}/${info.database?.status ?? 'none'}`;
      if (predicate(info)) {
        return { elapsedMs: Math.round(performance.now() - start), info };
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(
    `Timed out after ${timeoutMs} ms waiting for ${product} (${description}). Last state: ${lastDeployment || lastError}`,
  );
}

export async function waitForContainerHealthy(
  repoRoot: string,
  service: string,
  timeoutMs = 60_000,
  pollIntervalMs = 500,
): Promise<void> {
  const start = performance.now();
  let lastState = 'unknown';

  while (performance.now() - start < timeoutMs) {
    const containers = await listAllStackContainers(repoRoot);
    const match = containers.find((c) => c.service === service);
    if (match) {
      lastState = `${match.state}/${match.health || 'no-healthcheck'}`;
      if (match.state === 'running' && (!match.health || match.health === 'healthy')) {
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  throw new Error(
    `Timed out after ${timeoutMs} ms waiting for container "${service}" to become healthy (last: ${lastState})`,
  );
}
