import { renderEndCardHtml } from '../cards/endcard.js';
import type { BeatImplementation } from '../record/types.js';

export const t6Beats: BeatImplementation[] = [
  {
    beatId: 'T6.1',
    sceneId: 'T6',
    holdAfterSec: 1.5,
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      await ctx.page.goto('about:blank', { waitUntil: 'load' });
      await ctx.page.setContent(renderEndCardHtml('T', ctx.config), {
        waitUntil: 'domcontentloaded',
      });
    },
    async wait(ctx) {
      // The end card is a fresh document without overlays: no mouse pointer on the final frame
      await ctx.page.locator('[data-endcard="T"]').waitFor({ state: 'visible', timeout: 5_000 });
    },
  },
];
