import type { Page } from 'playwright';
import type { RectBox } from './overlays.js';
import type { LayoutCheckResult } from './types.js';

export interface NamedRect {
  name: string;
  rect: RectBox;
}

export function rectsIntersect(a: RectBox, b: RectBox, tolerancePx = 2): boolean {
  return (
    a.x < b.x + b.width - tolerancePx &&
    a.x + a.width > b.x + tolerancePx &&
    a.y < b.y + b.height - tolerancePx &&
    a.y + a.height > b.y + tolerancePx
  );
}

/**
 * Pure geometry check for layout verification (unit-tested in pipeline.test.ts).
 */
export function evaluateLayoutGeometry(input: {
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  headingRect: RectBox | null;
  topbarBottomPx: number;
  spotlightRect: RectBox | null;
  spotlightOverlayId?: string | null;
  overlays: NamedRect[];
  tooltips: RectBox[];
}): { ok: boolean; warnings: string[] } {
  const warnings: string[] = [];

  if (input.scrollWidth > input.viewportWidth + 2) {
    warnings.push(
      `Horizontal overflow detected: scrollWidth=${input.scrollWidth} > viewportWidth=${input.viewportWidth}`,
    );
  }

  if (input.headingRect) {
    if (input.headingRect.y < input.topbarBottomPx - 2) {
      warnings.push(
        `Heading clipped by header: heading.top=${Math.round(input.headingRect.y)} < topbarBottom=${Math.round(input.topbarBottomPx)}`,
      );
    }
    if (input.headingRect.y + input.headingRect.height > input.viewportHeight) {
      warnings.push(
        `Heading clipped below viewport: bottom=${Math.round(input.headingRect.y + input.headingRect.height)}`,
      );
    }
  }

  for (let i = 0; i < input.overlays.length; i++) {
    for (let j = i + 1; j < input.overlays.length; j++) {
      const a = input.overlays[i];
      const b = input.overlays[j];
      if (rectsIntersect(a.rect, b.rect)) {
        warnings.push(`Overlay "${a.name}" overlaps overlay "${b.name}"`);
      }
    }
  }

  if (input.spotlightRect) {
    for (const ov of input.overlays) {
      if (input.spotlightOverlayId && ov.name === input.spotlightOverlayId) {
        continue;
      }
      if (rectsIntersect(ov.rect, input.spotlightRect)) {
        warnings.push(`Overlay "${ov.name}" overlaps active spotlight target`);
      }
    }
    for (const tip of input.tooltips) {
      if (rectsIntersect(tip, input.spotlightRect)) {
        warnings.push('Visible tooltip overlaps active spotlight target');
      }
    }
  }

  return {
    ok: warnings.length === 0,
    warnings,
  };
}

export interface PreZoomLayoutSnapshot {
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  topbarBottomPx: number;
  headingRect: { x: number; y: number; width: number; height: number } | null;
}

/**
 * Capture base un-zoomed layout geometry before beat zoom transitions begin so layout checking
 * never interrupts or snaps active CSS zoom transitions.
 */
export async function capturePreZoomLayout(page: Page): Promise<PreZoomLayoutSnapshot> {
  return page.evaluate(() => {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const scrollWidth = document.documentElement?.scrollWidth ?? viewportWidth;
    const topbar = document.querySelector('header.topbar, .topbar, header');
    const topbarRect = topbar?.getBoundingClientRect();
    const topbarBottomPx = topbarRect && topbarRect.height > 20 ? topbarRect.bottom : 0;

    let headingRect: { x: number; y: number; width: number; height: number } | null = null;
    const headings = Array.from(document.querySelectorAll('main h1, main h2, article h1, h1'));
    for (const h of headings) {
      const r = h.getBoundingClientRect();
      if (r.width > 40 && r.height > 10 && r.bottom > 10 && r.top < viewportHeight) {
        headingRect = { x: r.x, y: r.y, width: r.width, height: r.height };
        break;
      }
    }

    return {
      viewportWidth,
      viewportHeight,
      scrollWidth,
      topbarBottomPx,
      headingRect,
    };
  });
}

/**
 * Measure live overlay/tooltip rects during recording without resetting active CSS zoom transforms,
 * and combine with un-zoomed page geometry for overflow, heading, and collision checks.
 */
export async function runBeatLayoutCheck(
  page: Page,
  beatId: string,
  spotlightRect: RectBox | null,
  spotlightOverlayId?: string | null,
  preZoom?: PreZoomLayoutSnapshot,
): Promise<LayoutCheckResult> {
  const base = preZoom ?? (await capturePreZoomLayout(page));
  const snapshot = await page.evaluate(() => {
    const overlayIds = ['demo-title-card', 'demo-code-card', 'demo-cmd-card', 'demo-ticker-card'];
    const overlays: Array<{ name: string; rect: { x: number; y: number; width: number; height: number } }> = [];
    for (const id of overlayIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width > 0 && r.height > 0 && style.display !== 'none' && style.opacity !== '0') {
        overlays.push({ name: id, rect: { x: r.x, y: r.y, width: r.width, height: r.height } });
      }
    }

    const tooltipEls = Array.from(
      document.querySelectorAll('[role="tooltip"], .tip, .react-tooltip, [data-testid*="tooltip"]'),
    );
    const tooltips: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (const t of tooltipEls) {
      const r = t.getBoundingClientRect();
      const style = getComputedStyle(t);
      if (r.width > 4 && r.height > 4 && style.display !== 'none' && style.opacity !== '0') {
        tooltips.push({ x: r.x, y: r.y, width: r.width, height: r.height });
      }
    }

    const isEndcardOrRawImage = Boolean(
      document.querySelector('[data-endcard]') ||
        (document.body?.children.length === 1 && document.body.children[0].tagName === 'IMG'),
    );

    return {
      overlays,
      tooltips,
      isEndcardOrRawImage,
    };
  });

  const evalResult = evaluateLayoutGeometry({
    viewportWidth: base.viewportWidth,
    viewportHeight: base.viewportHeight,
    scrollWidth: base.scrollWidth,
    headingRect: snapshot.isEndcardOrRawImage ? null : base.headingRect,
    topbarBottomPx: base.topbarBottomPx,
    spotlightRect,
    spotlightOverlayId,
    overlays: snapshot.overlays,
    tooltips: snapshot.tooltips,
  });

  return {
    beatId,
    ok: evalResult.ok,
    warnings: evalResult.warnings,
    headingTopPx: base.headingRect ? Math.round(base.headingRect.y) : null,
    horizontalOverflow: base.scrollWidth > base.viewportWidth + 2,
    spotlightBox: spotlightRect,
  };
}
