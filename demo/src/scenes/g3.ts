import type { BeatImplementation } from '../record/types.js';

export const g3Beats: BeatImplementation[] = [
  {
    beatId: 'G3.1',
    sceneId: 'G3',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto(`${ctx.baseUrl}/betrieb`, { waitUntil: 'domcontentloaded' });
    },
    async wait(ctx) {
      await ctx.page
        .getByRole('heading', { name: 'Service-Landkarte' })
        .waitFor({ state: 'visible', timeout: 15_000 });
      await ctx.page.waitForFunction(
        () => document.querySelectorAll('.s-ops-proc.s-container').length === 10,
        undefined,
        { timeout: 15_000 },
      );
      await ctx.page
        .locator('a.live-pill', { hasText: /10\/10 Produkte/ })
        .waitFor({ state: 'visible', timeout: 20_000 });
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      await ctx.overlays.smoothScrollToElement(heading, 200, 116);
    },
    async during(ctx) {
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      // The spotlight follows the clauses (shares by text length):
      // "Möglich macht das die Architektur:" – the whole service map
      // "Jedes Produkt wechselt einzeln" – the product containers
      // "und kann jederzeit zurück –" – the gateway (routes to the container or to the monolith)
      // "im Demonstrator erprobt." – the live indicator in the header (10/10 products reachable)
      const steps = [
        { target: ctx.page.locator('section', { has: heading }).locator('.card').first(), share: 0.3, overlayId: undefined },
        { target: ctx.page.locator('.s-ops-grid').first(), share: 0.26, overlayId: undefined },
        { target: ctx.page.locator('.s-box.s-platform').first(), share: 0.23, overlayId: undefined },
        { target: ctx.page.locator('a.live-pill').first(), share: 0.21, overlayId: 'live-pill' },
      ];
      for (const step of steps) {
        const stepMs = Math.round(totalMs * step.share);
        const box = await ctx.overlays.spotlight(step.target, { padding: 10, overlayId: step.overlayId });
        await ctx.overlays.glideAcrossBox(box, Math.max(400, stepMs - 260), [
          { x: 0.25, y: 0.4 },
          { x: 0.75, y: 0.55 },
        ]);
      }
    },
  },
];
