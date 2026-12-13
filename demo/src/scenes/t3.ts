import { fetchServiceInfo, stopService } from '../live/compose.js';
import type { BeatImplementation } from '../record/types.js';

export const t3Beats: BeatImplementation[] = [
  {
    beatId: 'T3.1',
    sceneId: 'T3',
    async before(ctx) {
      await ctx.overlays.hideCodeOverlay();
      await ctx.overlays.clearSpotlight(true);
      const partnerComplianceCard = ctx.page.locator('.s-ops-proc.s-container', { hasText: 'Partner Screening' }).first();
      // Low enough that the zoomed card stays below the ticker card (top right, ends at ~260 px)
      await ctx.overlays.smoothScrollToElement(partnerComplianceCard, 350, 310);
      await ctx.overlays.startPartnerComplianceTicker();
    },
    async wait(ctx) {
      // Requirement 3.6: Wait for "200 · ... · SERVICE" and 1s ticker lead-in before stop
      await ctx.page.waitForFunction(
        () => {
          const rows = document.getElementById('demo-ticker-rows')?.textContent ?? '';
          return /200\s*·.*·\s*SERVICE/.test(rows);
        },
        undefined,
        { timeout: 10_000 },
      );
      await ctx.page.waitForTimeout(850);
    },
    async during(ctx) {
      const partnerComplianceCard = ctx.page.locator('.s-ops-proc.s-container', { hasText: 'Partner Screening' }).first();
      const totalMs = Math.max(1200, Math.round(ctx.audioDurationSec * 1000) - 200);
      const box = await ctx.overlays.spotlight(partnerComplianceCard, {
        padding: 12,
        zoom: 1.2,
        zoomEnd: 1.24,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(500, totalMs - 300), [
        { x: 0.25, y: 0.22 },
        { x: 0.78, y: 0.55 },
        { x: 0.4, y: 0.85 },
      ]);
    },
  },
  {
    beatId: 'T3.2',
    sceneId: 'T3',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      await ctx.overlays.smoothScrollToElement(heading, 300, 120);

      const cmd = 'docker compose stop partner-compliance';
      await ctx.overlays.typeCommand(cmd, { left: 270, bottom: 14, maxWidth: 680 });

      const res = await stopService(ctx.config.repoRoot, 'partner-compliance');
      await ctx.overlays.setCommandResult(res.exitCode, res.durationMs / 1000);
      ctx.setCommandResult({
        command: cmd,
        exitCode: res.exitCode,
        durationMs: res.durationMs,
      });

      if (res.exitCode !== 0) {
        await ctx.page.waitForTimeout(1200);
        throw new Error(
          `Command "${cmd}" failed with exit code ${res.exitCode}: ${res.stderr || res.stdout}`,
        );
      }
    },
    async wait(ctx) {
      const waitStart = ctx.nowSec();
      const deadline = performance.now() + 60_000;
      let apiSwitched = false;

      while (performance.now() < deadline) {
        if (!apiSwitched) {
          try {
            const info = await fetchServiceInfo(ctx.baseUrl, 'partner-compliance');
            if (info.deployment !== 'SERVICE') {
              apiSwitched = true;
            }
          } catch {
            // Continue polling during transition
          }
        }
        const monoVisible = await ctx.page
          .locator('.s-ops-proc.is-monolith')
          .filter({ hasText: 'Modularer Monolith' })
          .filter({ hasText: 'beantwortet aber nur 1' })
          .isVisible()
          .catch(() => false);
        const tickerMonolith = await ctx.page
          .evaluate(() => /MONOLITH/.test(document.getElementById('demo-ticker-rows')?.textContent ?? ''))
          .catch(() => false);

        if (apiSwitched && monoVisible && tickerMonolith) {
          break;
        }
        await ctx.page.waitForTimeout(200);
      }

      const finalVisible = await ctx.page
        .locator('.s-ops-proc.is-monolith')
        .filter({ hasText: 'Modularer Monolith' })
        .filter({ hasText: 'beantwortet aber nur 1' })
        .isVisible()
        .catch(() => false);
      if (!apiSwitched || !finalVisible) {
        throw new Error('Timed out waiting for Monolith card + MONOLITH ticker transition');
      }

      const waitEnd = ctx.nowSec();
      ctx.addTimelapseSpan('T3.2-wait', 'Gateway-Umschaltung auf Monolith', waitStart, waitEnd);
      // Show the switch-over in the ticker for a moment; the ticker keeps polling through T3.4, so the
      // proof stays live while it is narrated (and the picture never freezes).
      await ctx.page.waitForTimeout(1200);
    },
  },
  {
    beatId: 'T3.3',
    sceneId: 'T3',
    async before(ctx) {
      await ctx.overlays.hideCommandBox();
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      await ctx.overlays.smoothScrollToElement(heading, 250, 120);
    },
    async wait(ctx) {
      await ctx.page
        .locator('.s-ops-proc.is-monolith', { hasText: 'Java 17' })
        .first()
        .waitFor({ state: 'visible', timeout: 5_000 });
    },
    async during(ctx) {
      const monoBox = ctx.page.locator('.s-ops-proc.is-monolith', { hasText: 'Java 17' }).first();
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      // "Das Gateway leitet Partner Screening … an den Monolithen weiter –" the monolith box, then the Partner Screening row it
      // now answers; "derselbe Code, hier auf Java 17." the runtime line of the monolith
      const steps = [
        { target: monoBox, share: 0.4 },
        { target: monoBox.getByRole('link', { name: 'Partner Screening' }).locator('..'), share: 0.26 },
        { target: monoBox.getByText(/Java 17/).first(), share: 0.34 },
      ];
      for (const step of steps) {
        const stepMs = Math.round(totalMs * step.share);
        const box = await ctx.overlays.spotlight(step.target, { padding: 10 });
        await ctx.overlays.glideAcrossBox(box, Math.max(400, stepMs - 260), [
          { x: 0.25, y: 0.45 },
          { x: 0.7, y: 0.55 },
        ]);
      }
    },
  },
  {
    beatId: 'T3.4',
    sceneId: 'T3',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
    },
    async wait(ctx) {
      await ctx.page.locator('#demo-ticker-card').waitFor({ state: 'visible', timeout: 5_000 });
    },
    async during(ctx) {
      const ticker = ctx.page.locator('#demo-ticker-card');
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      const box = await ctx.overlays.spotlight(ticker, {
        padding: 12,
        overlayId: 'demo-ticker-card',
        zoom: 1.0,
        zoomEnd: 1.06,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 260), [
        { x: 0.25, y: 0.35 },
        { x: 0.82, y: 0.55 },
        { x: 0.35, y: 0.85 },
        { x: 0.78, y: 0.72 },
      ]);
      // End of the narrated proof: stop polling, keep the last six lines on screen, record all samples
      const samples = await ctx.overlays.stopPartnerComplianceTicker(false);
      ctx.setTickerSamples(samples);
    },
  },
];
