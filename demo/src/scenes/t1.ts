import type { BeatImplementation } from '../record/types.js';

export const t1Beats: BeatImplementation[] = [
  {
    beatId: 'T1.1',
    sceneId: 'T1',
    async before(ctx) {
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
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      const handle = await heading.elementHandle();
      if (handle) {
        await ctx.page.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          window.scrollTo(0, Math.max(0, Math.round(window.scrollY + rect.top - 116)));
        }, handle);
      }
      await ctx.page.waitForTimeout(150);
    },
    async during(ctx) {
      void ctx.overlays.showTitleTopLeft('für die technische Leitung', 2500);
      const card = ctx.page
        .locator('section', { has: ctx.page.getByRole('heading', { name: 'Service-Landkarte' }) })
        .locator('.card')
        .first();
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      const box = await ctx.overlays.spotlight(card, {
        padding: 12,
        zoom: 1.01,
        zoomEnd: 1.07,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 260), [
        { x: 0.45, y: 0.14 },
        { x: 0.2, y: 0.42 },
        { x: 0.78, y: 0.42 },
        { x: 0.65, y: 0.72 },
      ]);
    },
  },
];
