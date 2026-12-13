import fs from 'node:fs';
import path from 'node:path';
import type { BeatImplementation } from '../record/types.js';

function readNginxUpstreamPartnerCompliance(repoRoot: string): { lineNumber: number; line: string } {
  const confPath = path.join(repoRoot, 'frontend', 'nginx.conf');
  const lines = fs.readFileSync(confPath, 'utf8').split(/\r?\n/);
  const index = lines.findIndex((l) => /^\s*upstream\s+partner-compliance\b/.test(l));
  if (index < 0) {
    throw new Error(`Could not find "upstream partner-compliance" line in ${confPath}`);
  }
  return { lineNumber: index + 1, line: lines[index].trim() };
}

/**
 * Lay out the one-line upstream block one directive per line. Only whitespace changes: the alignment
 * padding of the file disappears, every directive stays exactly as read.
 */
export function formatUpstreamBlock(line: string): string {
  const compact = line.replace(/\s+/g, ' ').trim();
  const match = compact.match(/^upstream (\S+) \{ (.*?) ?\}$/);
  if (!match) {
    return compact;
  }
  const directives = match[2]
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => `  ${d};`);
  return [`upstream ${match[1]} {`, ...directives, '}'].join('\n');
}

export const t2Beats: BeatImplementation[] = [
  {
    beatId: 'T2.1',
    sceneId: 'T2',
    async before(ctx) {
      await ctx.overlays.hideTitleTopLeft();
    },
    async wait(ctx) {
      const card = ctx.page.locator('.s-ops-proc.s-container', { hasText: 'Java 21' }).first();
      await card.waitFor({ state: 'visible', timeout: 10_000 });
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      await ctx.overlays.smoothScrollToElement(heading, 250, 116);
    },
    async during(ctx) {
      const card = ctx.page.locator('.s-ops-proc.s-container', { hasText: 'Java 21' }).first();
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      const box = await ctx.overlays.spotlight(card, {
        padding: 12,
        zoom: 1.32,
        zoomEnd: 1.38,
        zoomDurationMs: totalMs,
      });
      await ctx.overlays.glideAcrossBox(box, Math.max(600, totalMs - 300), [
        { x: 0.25, y: 0.3 },
        { x: 0.75, y: 0.3 },
        { x: 0.5, y: 0.22 },
      ]);
    },
  },
  {
    beatId: 'T2.2',
    sceneId: 'T2',
    async before(ctx) {
      await ctx.overlays.clearSpotlight(true);
      const heading = ctx.page.getByRole('heading', { name: 'Service-Landkarte' });
      await ctx.overlays.smoothScrollToElement(heading, 300, 116);
    },
    async wait(ctx) {
      const gw = ctx.page.locator('.s-box.s-platform').first();
      await gw.waitFor({ state: 'visible', timeout: 10_000 });
      const upstream = readNginxUpstreamPartnerCompliance(ctx.config.repoRoot);
      await ctx.overlays.showCodeOverlay(
        `frontend/nginx.conf · Zeile ${upstream.lineNumber}`,
        formatUpstreamBlock(upstream.line),
        ['backup'],
      );
    },
    async during(ctx) {
      const totalMs = Math.max(1500, Math.round(ctx.audioDurationSec * 1000) - 200);
      // "Welcher Prozess antwortet," – the gateway box; "entscheidet das Gateway je Produkt." – the real
      // upstream block with the monolith as backup
      const gwMs = Math.round(totalMs * 0.45);
      const gwBox = await ctx.overlays.spotlight(ctx.page.locator('.s-box.s-platform').first(), {
        padding: 12,
      });
      await ctx.overlays.glideAcrossBox(gwBox, Math.max(400, gwMs - 260), [
        { x: 0.25, y: 0.5 },
        { x: 0.7, y: 0.5 },
      ]);
      const codeBox = await ctx.overlays.spotlight(ctx.page.locator('#demo-code-card'), {
        padding: 8,
        overlayId: 'demo-code-card',
      });
      await ctx.overlays.glideAcrossBox(codeBox, Math.max(400, totalMs - gwMs - 260), [
        { x: 0.3, y: 0.55 },
        { x: 0.7, y: 0.82 },
      ]);
    },
  },
];
