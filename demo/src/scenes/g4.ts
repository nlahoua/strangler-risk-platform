import type { Locator } from 'playwright';
import { renderEndCardHtml } from '../cards/endcard.js';
import type { BeatExecutionContext, BeatImplementation } from '../record/types.js';

/** Target path chart on /roadmap ("Zielpfad: Der Rot-Anteil sinkt von 35 % …"). */
const targetPathCard = (ctx: BeatExecutionContext): Locator =>
  ctx.page
    .locator('figure.chart-card', { has: ctx.page.locator('h3.chart-title', { hasText: /^Zielpfad:/ }) })
    .first();

/** Section "Entscheidungsbedarf" (#entscheidungen) with the three decision cards. */
const decisionSection = (ctx: BeatExecutionContext): Locator => ctx.page.locator('section.s-decide');

const decisionCard = (ctx: BeatExecutionContext, index: number): Locator =>
  decisionSection(ctx).locator('.s-decide-card').nth(index);

const spokenMs = (ctx: BeatExecutionContext): number =>
  Math.max(1200, Math.round(ctx.audioDurationSec * 1000) - 200);

/**
 * One beat per decision: the card while it is named, then its text (for the pilot: the budget frame
 * "ca. 210–320 T€" while the amount is spoken).
 */
function decisionBeat(beatId: string, index: number): BeatImplementation {
  return {
    beatId,
    sceneId: 'G4',
    async before() {
      // The section is already in view since G4.2
    },
    async wait(ctx) {
      await decisionCard(ctx, index).waitFor({ state: 'visible', timeout: 5_000 });
    },
    async during(ctx) {
      const totalMs = spokenMs(ctx);
      const card = decisionCard(ctx, index);
      const cardMs = Math.round(totalMs * 0.5);
      const cardBox = await ctx.overlays.spotlight(card, { padding: 10 });
      await ctx.overlays.glideAcrossBox(cardBox, Math.max(350, cardMs - 260), [
        { x: 0.25, y: 0.3 },
        { x: 0.7, y: 0.4 },
      ]);
      const textBox = await ctx.overlays.spotlight(card.locator('p').first(), { padding: 8 });
      await ctx.overlays.glideAcrossBox(textBox, Math.max(350, totalMs - cardMs - 260), [
        { x: 0.3, y: 0.5 },
        { x: 0.75, y: 0.6 },
      ]);
    },
  };
}

export const g4Beats: BeatImplementation[] = [
  {
    beatId: 'G4.1',
    sceneId: 'G4',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto(`${ctx.baseUrl}/roadmap`, { waitUntil: 'domcontentloaded' });
    },
    async wait(ctx) {
      const card = targetPathCard(ctx);
      await card.waitFor({ state: 'visible', timeout: 15_000 });
      await card.locator('.chart-body svg').first().waitFor({ state: 'visible', timeout: 10_000 });
      await ctx.overlays.smoothScrollToElement(card, 200, 116);
      await ctx.page.waitForTimeout(150);
    },
    async during(ctx) {
      const totalMs = spokenMs(ctx);
      const card = targetPathCard(ctx);
      // Title with the numbers ("von 35 % … unter 1 %"), then the plan line, then the weekly status line
      // ("Stand KW …") for "wöchentlich gemessen"
      const titleMs = Math.round(totalMs * 0.35);
      const titleBox = await ctx.overlays.spotlight(card.locator('h3.chart-title'), { padding: 8 });
      await ctx.overlays.glideAcrossBox(titleBox, Math.max(400, titleMs - 280), [
        { x: 0.3, y: 0.5 },
        { x: 0.8, y: 0.5 },
      ]);
      const chartMs = Math.round(totalMs * 0.4);
      const chartBox = await ctx.overlays.spotlight(card.locator('.chart-body svg').first(), { padding: 8 });
      await ctx.overlays.glideAcrossBox(chartBox, Math.max(400, chartMs - 280), [
        { x: 0.32, y: 0.2 },
        { x: 0.62, y: 0.48 },
        { x: 0.95, y: 0.92 },
      ]);
      const statusBox = await ctx.overlays.spotlight(card.getByText(/Stand KW \d+/).first(), { padding: 8 });
      await ctx.overlays.glideAcrossBox(statusBox, Math.max(400, totalMs - titleMs - chartMs - 280), [
        { x: 0.2, y: 0.5 },
        { x: 0.6, y: 0.5 },
      ]);
    },
  },
  {
    beatId: 'G4.2',
    sceneId: 'G4',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.overlays.smoothScrollToElement(decisionSection(ctx), 600, 116);
    },
    async wait(ctx) {
      await ctx.page.locator('#entscheidungen').waitFor({ state: 'visible', timeout: 10_000 });
      await decisionCard(ctx, 2).waitFor({ state: 'visible', timeout: 10_000 });
    },
    async during(ctx) {
      const totalMs = spokenMs(ctx);
      // Heading ("… Start im ersten Quartal 2027") first, then the three cards ("drei Entscheidungen")
      const headingMs = Math.round(totalMs * 0.55);
      const headingBox = await ctx.overlays.spotlight(ctx.page.locator('#entscheidungen'), { padding: 10 });
      await ctx.overlays.glideAcrossBox(headingBox, Math.max(400, headingMs - 280), [
        { x: 0.25, y: 0.5 },
        { x: 0.8, y: 0.5 },
      ]);
      const cardsBox = await ctx.overlays.spotlight(decisionSection(ctx).locator('.s-decide-cards'), {
        padding: 10,
      });
      await ctx.overlays.glideAcrossBox(cardsBox, Math.max(400, totalMs - headingMs - 280), [
        { x: 0.17, y: 0.3 },
        { x: 0.5, y: 0.3 },
        { x: 0.83, y: 0.3 },
      ]);
    },
  },
  decisionBeat('G4.3', 0),
  decisionBeat('G4.4', 1),
  decisionBeat('G4.5', 2),
  {
    beatId: 'G4.6',
    sceneId: 'G4',
    holdAfterSec: 2.0,
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto('about:blank', { waitUntil: 'load' });
      await ctx.page.setContent(renderEndCardHtml('G', ctx.config), { waitUntil: 'domcontentloaded' });
    },
    async wait(ctx) {
      // Fresh document without overlays: no mouse pointer on the final frame
      await ctx.page.locator('[data-endcard="G"]').waitFor({ state: 'visible', timeout: 5_000 });
    },
  },
];
