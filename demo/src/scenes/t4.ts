import { execCommand } from '../util/exec.js';
import type { BeatImplementation } from '../record/types.js';

export const t4Beats: BeatImplementation[] = [
  {
    beatId: 'T4.1',
    sceneId: 'T4',
    async before(ctx) {
      await ctx.overlays.hidePartnerComplianceTicker();
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto(`${ctx.baseUrl}/netzwerk`, { waitUntil: 'domcontentloaded' });
    },
    async wait(ctx) {
      await ctx.page.getByText('26 / 26').waitFor({ state: 'visible', timeout: 15_000 });
      await ctx.page.locator('section.stats[aria-label="Netzwerk in Zahlen"]').waitFor({
        state: 'visible',
        timeout: 10_000,
      });
      await ctx.page.evaluate(() => window.scrollTo(0, 24));
      await ctx.page.waitForTimeout(150);
    },
    async during(ctx) {
      // One tile per clause ("26 Container", "13 Netze", "nur das Gateway" = 1 published port): the
      // spotlight moves with the sentence, which also keeps the picture from freezing.
      const tiles = ctx.page.locator('section.stats[aria-label="Netzwerk in Zahlen"] .stat');
      const count = Math.min(3, await tiles.count());
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      const perTileMs = Math.floor(totalMs / Math.max(1, count));
      for (let i = 0; i < count; i++) {
        const box = await ctx.overlays.spotlight(tiles.nth(i), { padding: 10 });
        await ctx.overlays.glideAcrossBox(box, Math.max(450, perTileMs - 320), [
          { x: 0.3, y: 0.42 },
          { x: 0.72, y: 0.58 },
        ]);
      }
    },
  },
  {
    beatId: 'T4.2',
    sceneId: 'T4',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      const cmd =
        'docker network inspect risk-platform_db-partner-compliance --format "{{range .Containers}}{{.Name}} {{end}}"';
      await ctx.overlays.typeCommand(cmd, { left: 270, bottom: 18, maxWidth: 960 });

      const t0 = performance.now();
      const res = await execCommand(
        'docker',
        [
          'network',
          'inspect',
          'risk-platform_db-partner-compliance',
          '--format',
          '{{range .Containers}}{{.Name}} {{end}}',
        ],
        { cwd: ctx.config.repoRoot, timeoutMs: 15_000 },
      );
      const durationMs = Math.round(performance.now() - t0);
      const stdout = res.stdout.trim();
      await ctx.overlays.setCommandResult(res.exitCode, durationMs / 1000, stdout);
      ctx.setCommandResult({
        command: cmd,
        exitCode: res.exitCode,
        durationMs,
        stdout,
      });
    },
    async wait(ctx) {
      const outText = await ctx.page.locator('#demo-cmd-stdout').textContent();
      const raw = outText ?? '';
      if (!raw.includes('risk-platform-partner-compliance-1') || !raw.includes('CloudHosting_partner-compliance-db')) {
        throw new Error(
          `Expected docker network inspect output to contain risk-platform-partner-compliance-1 and CloudHosting_partner-compliance-db, got: "${raw}"`,
        );
      }
      await ctx.page.waitForTimeout(450);
    },
  },
  {
    beatId: 'T4.3',
    sceneId: 'T4',
    async before() {
      // Keep #demo-cmd-card visible with verified stdout
    },
    async wait(ctx) {
      await ctx.page.locator('#demo-cmd-card').waitFor({ state: 'visible', timeout: 5_000 });
    },
    async during(ctx) {
      const cmdCard = ctx.page.locator('#demo-cmd-card');
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      const box = await ctx.overlays.spotlight(cmdCard, {
        padding: 12,
        overlayId: 'demo-cmd-card',
        zoom: 1.0,
        zoomEnd: 1.06,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 260), [
        { x: 0.18, y: 0.58 },
        { x: 0.72, y: 0.58 },
        { x: 0.35, y: 0.58 },
      ]);
    },
  },
];
