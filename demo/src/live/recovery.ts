import {
  startService,
  waitForContainerHealthy,
  waitForProductDeployment,
} from './compose.js';
import { type FlightCheckResult, runPostflight } from './preflight.js';

export async function restorePartnerComplianceAndVerify(
  repoRoot: string,
  baseUrl: string,
): Promise<FlightCheckResult> {
  console.log('[live] Ensuring service partner-compliance is started and healthy...');
  const res = await startService(repoRoot, 'partner-compliance');
  if (res.exitCode !== 0) {
    throw new Error(`docker compose start partner-compliance failed (exit ${res.exitCode}): ${res.stderr}`);
  }
  await waitForContainerHealthy(repoRoot, 'partner-compliance', 60_000);
  await waitForProductDeployment(
    baseUrl,
    'partner-compliance',
    (info) => info.deployment === 'SERVICE' && info.database?.status === 'UP',
    'deployment=SERVICE and database.status=UP',
    60_000,
  );
  return runPostflight(repoRoot, baseUrl);
}

/**
 * Register SIGINT/SIGTERM cleanup handlers so an interrupted recording always restores partner-compliance.
 */
export function registerSignalRecovery(
  repoRoot: string,
  baseUrl: string,
  onCleanup?: () => Promise<void> | void,
): () => void {
  let handling = false;

  const handle = (signal: NodeJS.Signals) => {
    if (handling) return;
    handling = true;
    console.error(`\n[live] Caught ${signal}, restoring stack before exit...`);
    Promise.resolve()
      .then(async () => {
        if (onCleanup) await onCleanup();
      })
      .then(() => restorePartnerComplianceAndVerify(repoRoot, baseUrl))
      .then((post) => {
        console.error(
          post.ok
            ? '[live] Stack restored (postflight green).'
            : `[live] Postflight issues after recovery: ${post.issues.join('; ')}`,
        );
        process.exit(130);
      })
      .catch((err: unknown) => {
        console.error(
          '[live] Recovery failed:',
          err instanceof Error ? err.message : String(err),
        );
        process.exit(1);
      });
  };

  process.once('SIGINT', handle);
  process.once('SIGTERM', handle);

  return () => {
    process.removeListener('SIGINT', handle);
    process.removeListener('SIGTERM', handle);
  };
}
