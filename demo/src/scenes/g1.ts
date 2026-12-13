import type { Locator } from 'playwright';
import type { BeatExecutionContext, BeatImplementation } from '../record/types.js';

/** Card "Lieferfähigkeit" on /ist-analyse: DORA metrics legacy vs. container (frontend Baseline.tsx). */
const deliveryCard = (ctx: BeatExecutionContext): Locator => ctx.page.locator('figure#lieferfaehigkeit');

const deliveryPanel = (ctx: BeatExecutionContext, metric: string): Locator =>
  deliveryCard(ctx)
    .locator('.multiple')
    .filter({ has: ctx.page.locator('h4', { hasText: metric }) })
    .first();

const spokenMs = (ctx: BeatExecutionContext): number =>
  Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);

const BAR_WAYPOINTS = [
  { x: 0.3, y: 0.55 },
  { x: 0.78, y: 0.62 },
  { x: 0.5, y: 0.8 },
];

export const g1Beats: BeatImplementation[] = [
  {
    beatId: 'G1.1',
    sceneId: 'G1',
    async before(ctx) {
      await ctx.page.goto(`${ctx.baseUrl}/ist-analyse`, { waitUntil: 'domcontentloaded' });
    },
    async wait(ctx) {
      await deliveryCard(ctx)
        .locator('h3.chart-title', { hasText: /häufiger aus/ })
        .waitFor({ state: 'visible', timeout: 15_000 });
      await deliveryPanel(ctx, 'Deployment-Frequenz').waitFor({ state: 'visible', timeout: 10_000 });
      await ctx.overlays.smoothScrollToElement(deliveryCard(ctx), 200, 116);
      await ctx.page.waitForTimeout(150);
    },
    async during(ctx) {
      void ctx.overlays.showTitleTopLeft('für die Geschäftsführung', 2500);
      const totalMs = spokenMs(ctx);
      const box = await ctx.overlays.spotlight(deliveryPanel(ctx, 'Deployment-Frequenz'), {
        padding: 12,
        zoom: 1.25,
        zoomEnd: 1.3,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 300), BAR_WAYPOINTS);
    },
  },
  {
    beatId: 'G1.2',
    sceneId: 'G1',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.overlays.scrollIntoViewIfNeeded(deliveryPanel(ctx, 'Change Failure Rate'), 400, 116);
    },
    async wait(ctx) {
      await deliveryPanel(ctx, 'Change Failure Rate').waitFor({ state: 'visible', timeout: 5_000 });
    },
    async during(ctx) {
      const totalMs = spokenMs(ctx);
      const box = await ctx.overlays.spotlight(deliveryPanel(ctx, 'Change Failure Rate'), {
        padding: 12,
        zoom: 1.25,
        zoomEnd: 1.3,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 300), BAR_WAYPOINTS);
    },
  },
];
