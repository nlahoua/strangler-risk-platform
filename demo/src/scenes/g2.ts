import type { Locator } from 'playwright';
import type { BeatExecutionContext, BeatImplementation } from '../record/types.js';

/** KPI row "Eckdaten" on /roadmap: duration, effort, internal cost, total frame (frontend Roadmap.tsx). */
const keyFigures = (ctx: BeatExecutionContext): Locator =>
  ctx.page.locator('section.stats[aria-label="Eckdaten"]');

const ganttCard = (ctx: BeatExecutionContext): Locator =>
  ctx.page.locator('figure.chart-card', { has: ctx.page.locator('.s-gantt') }).first();

const spokenMs = (ctx: BeatExecutionContext): number =>
  Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);

export const g2Beats: BeatImplementation[] = [
  {
    beatId: 'G2.1',
    sceneId: 'G2',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto(`${ctx.baseUrl}/roadmap`, { waitUntil: 'domcontentloaded' });
    },
    async wait(ctx) {
      await ctx.page
        .getByRole('heading', { level: 1, name: /In 24 Monaten vom Monolithen/ })
        .waitFor({ state: 'visible', timeout: 15_000 });
      const row = keyFigures(ctx);
      await row.locator('.stat').nth(3).waitFor({ state: 'visible', timeout: 10_000 });
      // The dashboard sets non-breaking spaces between number, "Mio." and "€"
      await row.getByText(/1,4–2,7\sMio\.\s€/).waitFor({ state: 'visible', timeout: 10_000 });
      await ctx.overlays.smoothScrollToY(0, 150);
    },
    async during(ctx) {
      const totalMs = spokenMs(ctx);
      const row = keyFigures(ctx);
      // "Ziel: dieses Niveau im ganzen Bestand": the page heading states the goal ...
      const headingMs = Math.round(totalMs * 0.35);
      const heading = ctx.page.getByRole('heading', { level: 1, name: /In 24 Monaten vom Monolithen/ });
      const headingBox = await ctx.overlays.spotlight(heading, { padding: 10 });
      await ctx.overlays.glideAcrossBox(headingBox, Math.max(400, headingMs - 280), [
        { x: 0.2, y: 0.5 },
        { x: 0.75, y: 0.5 },
      ]);
      // ... the key figures (24 months, effort, internal cost) ...
      await ctx.overlays.clearSpotlight(false);
      await ctx.overlays.scrollIntoViewIfNeeded(row, 450, 116);
      const rowMs = Math.round(totalMs * 0.2);
      const rowBox = await ctx.overlays.spotlight(row, { padding: 10 });
      await ctx.overlays.glideAcrossBox(rowBox, Math.max(400, rowMs - 280), [
        { x: 0.15, y: 0.45 },
        { x: 0.55, y: 0.45 },
      ]);
      // ... and the total budget tile while the range is spoken
      const tileBox = await ctx.overlays.spotlight(row.locator('.stat').nth(3), { padding: 10 });
      await ctx.overlays.glideAcrossBox(tileBox, Math.max(400, totalMs - headingMs - rowMs - 750), [
        { x: 0.3, y: 0.35 },
        { x: 0.75, y: 0.45 },
      ]);
    },
  },
  {
    beatId: 'G2.2',
    sceneId: 'G2',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.overlays.smoothScrollToElement(ganttCard(ctx), 500, 116);
    },
    async wait(ctx) {
      await ganttCard(ctx).locator('.s-gantt g.s-bar').first().waitFor({ state: 'visible', timeout: 10_000 });
    },
    async during(ctx) {
      const totalMs = spokenMs(ctx);
      // The spotlight follows the sentence: the whole plan ("Der Plan hat drei Wellen:"), then one wave
      // row per clause with its milestone diamond (shares by text length of the clauses)
      const steps: Array<{ target: Locator; share: number }> = [
        { target: ctx.page.locator('.s-gantt').first(), share: 0.23 },
        { target: ctx.page.locator('.s-gantt g.s-bar', { hasText: 'Welle 1' }).first(), share: 0.33 },
        { target: ctx.page.locator('.s-gantt g.s-bar', { hasText: 'Welle 2' }).first(), share: 0.22 },
        { target: ctx.page.locator('.s-gantt g.s-bar', { hasText: 'Welle 3' }).first(), share: 0.22 },
      ];
      for (const step of steps) {
        const stepMs = Math.round(totalMs * step.share);
        const box = await ctx.overlays.spotlight(step.target, { padding: 8 });
        await ctx.overlays.glideAcrossBox(box, Math.max(400, stepMs - 280), [
          { x: 0.35, y: 0.5 },
          { x: 0.72, y: 0.5 },
        ]);
      }
    },
  },
];
