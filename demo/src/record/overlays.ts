import type { Locator, Page } from 'playwright';
import type { TickerSample } from './types.js';

export interface RectBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpotlightOptions {
  padding?: number;
  zoom?: number;
  zoomEnd?: number;
  zoomDurationMs?: number;
  overlayId?: string;
}

/**
 * Controls visual overlays inside the recorded page (attached to document.documentElement
 * so browser-level CSS zoom on document.body keeps cursor, spotlight, and cards crisp):
 * - Visible mouse pointer with smooth easing and click pulse
 * - Navy Spotlight mask (55% dim, 12 px border) + browser-level CSS zoom
 * - Top-left Title badge
 * - Code card (runtime-read config line with filename label)
 * - Command card (<= 1.0 s typing, real stdout + exit status)
 * - In-browser 200 ms request ticker (top-right, last 6 lines)
 */
export class OverlayController {
  private readonly page: Page;
  private cursorX = 640;
  private cursorY = 320;
  private currentZoom = 1;
  private activeSpotlightRect: RectBox | null = null;
  private activeSpotlightOverlayId: string | null = null;

  constructor(page: Page) {
    this.page = page;
  }

  getActiveSpotlight(): { rect: RectBox | null; overlayId: string | null } {
    return {
      rect: this.activeSpotlightRect,
      overlayId: this.activeSpotlightOverlayId,
    };
  }

  async ensureMounted(): Promise<void> {
    await this.page.evaluate('window.__name = window.__name || function(fn) { return fn; };');
    await this.page.evaluate(
      ({ x, y }) => {
        const host = document.documentElement;
        if (!host) return;
        let root = document.getElementById('demo-overlay-root');
        if (!root) {
          root = document.createElement('div');
          root.id = 'demo-overlay-root';
          root.setAttribute('aria-hidden', 'true');
          root.style.cssText =
            'position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;font-family:Arial,"Helvetica Neue",Helvetica,sans-serif;';
          host.appendChild(root);

          const style = document.createElement('style');
          style.id = 'demo-overlay-styles';
          style.textContent = `
            @keyframes demo-click-pulse {
              0% { transform: translate(-50%, -50%) scale(0.35); opacity: 0.95; }
              100% { transform: translate(-50%, -50%) scale(2.1); opacity: 0; }
            }
            @keyframes demo-fade-in {
              from { opacity: 0; transform: translateY(6px); }
              to { opacity: 1; transform: translateY(0); }
            }
            #demo-spotlight {
              position: fixed;
              pointer-events: none;
              border-radius: 10px;
              border: 2px solid rgba(134, 182, 239, 0.85);
              box-shadow: 0 0 0 9999px rgba(11, 31, 58, 0.55);
              z-index: 10;
              transition: left 260ms ease-out, top 260ms ease-out, width 260ms ease-out, height 260ms ease-out, opacity 220ms ease-out;
            }
            #demo-cursor {
              position: fixed;
              left: 0;
              top: 0;
              width: 28px;
              height: 28px;
              pointer-events: none;
              z-index: 90;
              filter: drop-shadow(0 2px 6px rgba(11,31,58,0.5));
            }
          `;
          root.appendChild(style);

          const cursor = document.createElement('div');
          cursor.id = 'demo-cursor';
          cursor.style.transform = `translate3d(${x}px,${y}px,0)`;
          cursor.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M4 2.5L20 11.5L12.6 13.8L9.6 21L4 2.5Z" fill="#0b1f3a" stroke="#ffffff" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
          root.appendChild(cursor);
        }
      },
      { x: this.cursorX, y: this.cursorY },
    );
  }

  async moveCursorToPoint(
    targetX: number,
    targetY: number,
    durationMs = 400,
    dispatchMouseEvents = false,
  ): Promise<void> {
    await this.ensureMounted();
    const startX = this.cursorX;
    const startY = this.cursorY;
    const tStart = performance.now();
    const dur = Math.max(0, durationMs);
    let iter = 0;

    while (true) {
      const elapsed = performance.now() - tStart;
      const p = dur <= 0 ? 1 : Math.min(1, elapsed / dur);
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const x = Math.round(startX + (targetX - startX) * ease);
      const y = Math.round(startY + (targetY - startY) * ease);
      await this.page
        .evaluate(
          ({ cx, cy }) => {
            const el = document.getElementById('demo-cursor');
            if (el) el.style.transform = `translate3d(${cx}px,${cy}px,0)`;
          },
          { cx: x, cy: y },
        )
        .catch(() => undefined);
      if (dispatchMouseEvents && (iter % 4 === 0 || p >= 1)) {
        await this.page.mouse.move(x, y).catch(() => undefined);
      }
      if (p >= 1) break;
      iter += 1;
      const remainingMs = dur - (performance.now() - tStart);
      if (remainingMs > 4) {
        await this.page.waitForTimeout(Math.min(16, Math.round(remainingMs)));
      }
    }

    this.cursorX = targetX;
    this.cursorY = targetY;
  }

  async moveCursorTo(
    locator: Locator,
    durationMs = 400,
    offsetRatio?: { x: number; y: number },
  ): Promise<void> {
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error('Cannot move cursor: target locator has no bounding box');
    }
    const rx = offsetRatio?.x ?? 0.5;
    const ry = offsetRatio?.y ?? 0.5;
    const targetX = Math.round(box.x + box.width * rx);
    const targetY = Math.round(box.y + box.height * ry);
    await this.moveCursorToPoint(targetX, targetY, durationMs);
  }

  /**
   * Sweep smoothly across points inside the active spotlight or locator for the full spoken duration
   * so the pointer never rests statically above freezedetect limits.
   */
  async glideAcrossBox(
    box: RectBox,
    totalDurationMs: number,
    waypoints: Array<{ x: number; y: number }> = [
      { x: 0.2, y: 0.45 },
      { x: 0.8, y: 0.55 },
      { x: 0.35, y: 0.65 },
    ],
    dispatchMouseEvents = false,
  ): Promise<void> {
    if (totalDurationMs <= 150 || waypoints.length === 0) return;
    const deadline = performance.now() + totalDurationMs;
    const perMove = Math.max(380, Math.floor(totalDurationMs / waypoints.length));
    let idx = 0;
    while (true) {
      const remaining = deadline - performance.now();
      if (remaining <= 180) break;
      const wp = waypoints[idx % waypoints.length];
      const dur = Math.min(perMove, Math.round(remaining));
      const tx = Math.round(box.x + box.width * wp.x);
      const ty = Math.round(box.y + box.height * wp.y);
      await this.moveCursorToPoint(tx, ty, dur, dispatchMouseEvents);
      idx += 1;
    }
  }

  async pulseAtCursor(): Promise<void> {
    await this.ensureMounted();
    const { cursorX, cursorY } = this;
    await this.page.evaluate(
      ({ x, y }) => {
        const root = document.getElementById('demo-overlay-root');
        if (!root) return;
        const ring = document.createElement('div');
        ring.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:28px;height:28px;border-radius:50%;border:2.5px solid #2a78d6;background:rgba(42,120,214,0.18);animation:demo-click-pulse 420ms ease-out forwards;pointer-events:none;z-index:85;`;
        root.appendChild(ring);
        window.setTimeout(() => ring.remove(), 450);
      },
      { x: cursorX, y: cursorY },
    );
    await this.page.waitForTimeout(140);
  }

  async clickWithCursor(locator: Locator, moveDurationMs = 400): Promise<void> {
    await this.moveCursorTo(locator, moveDurationMs);
    await this.pulseAtCursor();
    await locator.click();
  }

  /**
   * Dim the rest of the screen by 55% (Navy) around target locator (with 12 px border padding)
   * and optionally apply smooth browser-level CSS zoom on document.body (1.2-1.6).
   */
  async spotlight(locator: Locator, opts: SpotlightOptions = {}): Promise<RectBox> {
    await this.ensureMounted();
    const padding = opts.padding ?? 12;
    const zoom = opts.zoom ?? 1;
    const zoomEnd = opts.zoomEnd;
    const zoomDurationMs = opts.zoomDurationMs ?? 600;
    const isOverlay = Boolean(opts.overlayId);

    // Reset previous zoom before measuring un-zoomed target box unless keeping overlay coordinates
    if (!isOverlay && this.currentZoom !== 1) {
      await this.resetZoom(200);
    }
    if (!isOverlay) {
      await this.resetHorizontalScroll();
    }

    const rawBox = await locator.boundingBox();
    if (!rawBox) {
      throw new Error('spotlight: target locator has no bounding box');
    }

    const viewport = this.page.viewportSize() ?? { width: 1280, height: 640 };
    const cx = rawBox.x + rawBox.width / 2;
    const cy = rawBox.y + rawBox.height / 2;

    const hostGeometry = await this.page.evaluate((vw) => {
      const mainHost = document.querySelector<HTMLElement>('main.content');
      const isMain = Boolean(mainHost);
      const host = mainHost ?? document.body;
      const hostRect = host?.getBoundingClientRect();
      const topbarRect = document.querySelector('header.topbar')?.getBoundingClientRect();
      const topbarBottom = topbarRect && topbarRect.height > 20 ? topbarRect.bottom : 0;
      return {
        isMain,
        hostLeft: hostRect ? hostRect.left : 0,
        hostTop: hostRect ? hostRect.top : 0,
        minX: isMain && hostRect ? Math.max(8, Math.round(hostRect.left + 8)) : 8,
        maxX: vw - 8,
        minY: Math.max(8, Math.round(topbarBottom + 8)),
      };
    }, viewport.width);

    const maxY = viewport.height - 8;
    const availW = Math.max(40, hostGeometry.maxX - hostGeometry.minX - padding * 2);
    const availH = Math.max(40, maxY - hostGeometry.minY - padding * 2);

    let effectiveZoom = zoom;
    let effectiveZoomEnd = zoomEnd ?? zoom;

    if (!isOverlay && (zoom > 1.005 || (zoomEnd !== undefined && zoomEnd > 1.005))) {
      const widthCap = availW / Math.max(1, rawBox.width);
      const heightCap = rawBox.height <= availH ? availH / Math.max(1, rawBox.height) : Infinity;
      const rawFitZoom = Math.max(1.0, Math.min(widthCap, heightCap));
      const maxFitZoom = hostGeometry.isMain ? rawFitZoom : Math.max(rawFitZoom, 1.05);
      effectiveZoom = Math.min(zoom, maxFitZoom);
      if (zoomEnd !== undefined) {
        effectiveZoomEnd = Math.min(zoomEnd, Math.max(maxFitZoom, effectiveZoom));
      } else {
        effectiveZoomEnd = effectiveZoom;
      }
    }

    let originX = cx - hostGeometry.hostLeft;
    const originY = cy - hostGeometry.hostTop;
    if (
      !isOverlay &&
      hostGeometry.isMain &&
      (effectiveZoom > 1.005 || effectiveZoomEnd > 1.005)
    ) {
      // Zoom away from the sidebar seam: anchored at the left edge of main.content, content left of the
      // target never slides under the fixed sidebar (no cut-off headings). The zoom is capped so the
      // target's right edge stays visible.
      const targetRight = rawBox.x + rawBox.width - hostGeometry.hostLeft;
      const visibleRight = hostGeometry.maxX - hostGeometry.hostLeft - padding;
      const seamCap = targetRight > 0 ? Math.max(1, visibleRight / targetRight) : 1;
      effectiveZoom = Math.min(effectiveZoom, seamCap);
      effectiveZoomEnd = Math.min(effectiveZoomEnd, seamCap);
      originX = 0;
    }
    const hasZoomMotion =
      effectiveZoom > 1.005 || Math.abs(effectiveZoomEnd - effectiveZoom) > 0.005;

    let rect: RectBox;
    if (!isOverlay) {
      // Where the target ends up at the mean zoom of the drift (horizontal origin: see above,
      // vertical origin: the target's centre)
      const frameScale = hasZoomMotion ? (effectiveZoom + effectiveZoomEnd) / 2 : 1;
      const zoomedX =
        hostGeometry.hostLeft + originX + frameScale * (rawBox.x - hostGeometry.hostLeft - originX);
      const zoomedY = cy - (rawBox.height * frameScale) / 2;
      const left = Math.max(hostGeometry.minX, Math.round(zoomedX - padding));
      const top = Math.max(hostGeometry.minY, Math.round(zoomedY - padding));
      const right = Math.min(
        hostGeometry.maxX,
        Math.round(zoomedX + rawBox.width * frameScale + padding),
      );
      const bottom = Math.min(maxY, Math.round(zoomedY + rawBox.height * frameScale + padding));
      rect = {
        x: left,
        y: top,
        width: Math.max(24, right - left),
        height: Math.max(24, bottom - top),
      };
    } else {
      const left = Math.max(6, Math.round(rawBox.x - padding));
      const top = Math.max(6, Math.round(rawBox.y - padding));
      const right = Math.min(viewport.width - 6, Math.round(rawBox.x + rawBox.width + padding));
      const bottom = Math.min(viewport.height - 6, Math.round(rawBox.y + rawBox.height + padding));
      rect = {
        x: left,
        y: top,
        width: Math.max(24, right - left),
        height: Math.max(24, bottom - top),
      };
    }

    if (hasZoomMotion) {
      const initialDurMs = Math.min(240, zoomDurationMs);
      await this.page.evaluate(
        ({ ox, oy, scale, durMs }) => {
          document.documentElement.style.overflowX = 'clip';
          const mainHost = document.querySelector<HTMLElement>('main.content');
          if (mainHost?.parentElement) {
            mainHost.parentElement.style.overflowX = 'clip';
          }
          const host = mainHost ?? document.body;
          if (!host) return;
          host.style.transformOrigin = `${ox}px ${oy}px`;
          host.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
          host.style.transform = `scale(${scale})`;
        },
        { ox: originX, oy: originY, scale: effectiveZoom, durMs: initialDurMs },
      );
      this.currentZoom = effectiveZoom;
    }

    await this.page.evaluate((r) => {
      const root = document.getElementById('demo-overlay-root');
      if (!root) return;
      let spot = document.getElementById('demo-spotlight');
      if (!spot) {
        spot = document.createElement('div');
        spot.id = 'demo-spotlight';
        spot.style.opacity = '0';
        root.appendChild(spot);
      }
      spot.style.left = `${r.x}px`;
      spot.style.top = `${r.y}px`;
      spot.style.width = `${r.width}px`;
      spot.style.height = `${r.height}px`;
      spot.style.opacity = '1';
    }, rect);

    this.activeSpotlightRect = rect;
    this.activeSpotlightOverlayId = opts.overlayId ?? null;

    if (hasZoomMotion) {
      const settleMs = Math.min(240, zoomDurationMs);
      await this.page.waitForTimeout(settleMs);
      if (Math.abs(effectiveZoomEnd - effectiveZoom) > 0.005) {
        const totalDriftMs = Math.max(1000, zoomDurationMs - settleMs);
        await this.page.evaluate(
          ({ scaleEnd, durMs }) => {
            const host = document.querySelector<HTMLElement>('main.content') ?? document.body;
            if (!host) return;
            host.style.transition = `transform ${durMs}ms linear`;
            host.style.transform = `scale(${scaleEnd})`;
          },
          { scaleEnd: effectiveZoomEnd, durMs: totalDriftMs },
        );
        this.currentZoom = effectiveZoomEnd;
      }
    }

    return rect;
  }

  async resetZoom(durationMs = 240): Promise<void> {
    if (this.currentZoom === 1) return;
    await this.page
      .evaluate((durMs) => {
        const mainHost = document.querySelector<HTMLElement>('main.content');
        if (mainHost) {
          mainHost.style.transition = `transform ${durMs}ms ease-out`;
          mainHost.style.transform = 'scale(1)';
        }
        if (document.body) {
          document.body.style.transition = `transform ${durMs}ms ease-out`;
          document.body.style.transform = 'scale(1)';
        }
      }, durationMs)
      .catch(() => undefined);
    this.currentZoom = 1;
    await this.page.waitForTimeout(durationMs);
    await this.resetHorizontalScroll();
  }

  /**
   * A zoomed host can leave a horizontal scroll offset behind (on the window or on an ancestor of
   * main.content); the content then stays shifted under the fixed sidebar and headings look cut off.
   */
  private async resetHorizontalScroll(): Promise<void> {
    await this.page
      .evaluate(() => {
        let el: HTMLElement | null = document.querySelector<HTMLElement>('main.content');
        while (el) {
          if (el.scrollLeft !== 0) el.scrollLeft = 0;
          el = el.parentElement;
        }
        const scroller = document.scrollingElement as HTMLElement | null;
        if (scroller && scroller.scrollLeft !== 0) scroller.scrollLeft = 0;
        if (window.scrollX !== 0) window.scrollTo(0, window.scrollY);
      })
      .catch(() => undefined);
  }

  async clearSpotlight(alsoResetZoom = true): Promise<void> {
    this.activeSpotlightRect = null;
    this.activeSpotlightOverlayId = null;
    await this.page
      .evaluate(() => {
        const spot = document.getElementById('demo-spotlight');
        if (spot) spot.style.opacity = '0';
      })
      .catch(() => undefined);
    if (alsoResetZoom) {
      await this.resetZoom(250);
    }
  }

  /**
   * Compact title overlay at the bottom left over the sidebar column (keeps the logo, headings and
   * main content free).
   */
  async showTitleTopLeft(audienceLabel: string, durationMs = 2500): Promise<void> {
    await this.ensureMounted();
    await this.page.evaluate(
      ({ audience, ms }) => {
        const root = document.getElementById('demo-overlay-root');
        if (!root) return;
        document.getElementById('demo-title-card')?.remove();
        const card = document.createElement('div');
        card.id = 'demo-title-card';
        card.style.cssText =
          'position:fixed;left:14px;bottom:14px;width:236px;padding:12px 14px;background:rgba(11,31,58,0.96);color:#ffffff;border-left:4px solid #2a78d6;border-radius:8px;box-shadow:0 12px 28px rgba(0,0,0,0.34);z-index:45;animation:demo-fade-in 200ms ease-out;';
        card.innerHTML = `
          <div style="font-family:Georgia,'Times New Roman',serif;font-size:15px;line-height:1.25;color:#ffffff;">Enterprise Risk Platform — Cloud-Native Strangler Transformation</div>
          <div style="margin-top:4px;font-size:11px;font-weight:700;color:#86b6ef;">${audience}</div>
          <div style="margin-top:3px;font-size:10px;color:#c9d4e3;">Alle Fachdaten synthetisch</div>
        `;
        root.appendChild(card);
        window.setTimeout(() => card.remove(), ms);
      },
      { audience: audienceLabel, ms: durationMs },
    );
  }

  async hideTitleTopLeft(): Promise<void> {
    await this.page
      .evaluate(() => document.getElementById('demo-title-card')?.remove())
      .catch(() => undefined);
  }

  /**
   * Show real configuration snippet read from repo at runtime with file path label. The snippet may span
   * several lines; every occurrence of a highlight token is marked (built with DOM nodes, no HTML).
   */
  async showCodeOverlay(fileLabel: string, codeText: string, highlight: string[] = []): Promise<void> {
    await this.ensureMounted();
    await this.page.evaluate(
      ({ label, code, marks }) => {
        const root = document.getElementById('demo-overlay-root');
        if (!root) return;
        document.getElementById('demo-code-card')?.remove();
        const card = document.createElement('div');
        card.id = 'demo-code-card';
        card.style.cssText =
          'position:fixed;left:270px;bottom:16px;max-width:970px;padding:12px 16px;background:rgba(11,22,38,0.96);color:#e6edf5;border:1px solid #2b4770;border-left:4px solid #2a78d6;border-radius:8px;box-shadow:0 14px 36px rgba(0,0,0,0.36);font-family:Consolas,"SFMono-Regular",Menlo,monospace;z-index:55;animation:demo-fade-in 180ms ease-out;';
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:11px;font-weight:700;color:#86b6ef;margin-bottom:4px;';
        lbl.textContent = label;
        const pre = document.createElement('div');
        pre.id = 'demo-code-line';
        pre.style.cssText = 'font-size:13px;line-height:1.45;color:#ffffff;white-space:pre;';
        const escaped = marks.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const parts = escaped.length > 0 ? code.split(new RegExp(`(${escaped.join('|')})`, 'g')) : [code];
        for (const part of parts) {
          if (!part) continue;
          if (marks.includes(part)) {
            const mark = document.createElement('span');
            mark.textContent = part;
            mark.style.cssText =
              'color:#0b1f3a;background:#f7c568;border-radius:3px;padding:0 3px;font-weight:700;';
            pre.appendChild(mark);
          } else {
            pre.appendChild(document.createTextNode(part));
          }
        }
        card.appendChild(lbl);
        card.appendChild(pre);
        root.appendChild(card);
      },
      { label: fileLabel, code: codeText, marks: highlight },
    );
  }

  async hideCodeOverlay(): Promise<void> {
    await this.page
      .evaluate(() => document.getElementById('demo-code-card')?.remove())
      .catch(() => undefined);
  }

  async showCommandBox(initialPrompt = '$ ', pos: { left?: number; bottom?: number; maxWidth?: number } = {}): Promise<void> {
    await this.ensureMounted();
    await this.page.evaluate(
      ({ prompt, left, bottom, maxWidth }) => {
        const root = document.getElementById('demo-overlay-root');
        if (!root) return;
        document.getElementById('demo-cmd-card')?.remove();
        const card = document.createElement('div');
        card.id = 'demo-cmd-card';
        card.style.cssText = `position:fixed;left:${left}px;bottom:${bottom}px;min-width:420px;max-width:${maxWidth}px;padding:12px 16px;background:rgba(11,22,38,0.96);color:#e6edf5;border:1px solid #2b4770;border-left:4px solid #2a78d6;border-radius:8px;box-shadow:0 16px 38px rgba(0,0,0,0.42);font-family:Consolas,"SFMono-Regular",Menlo,monospace;z-index:60;animation:demo-fade-in 180ms ease-out;`;
        card.innerHTML = `
          <div id="demo-cmd-line" style="font-size:13.5px;line-height:1.4;color:#ffffff;white-space:pre-wrap;word-break:break-word;">${prompt}</div>
          <div id="demo-cmd-stdout" style="display:none;margin-top:6px;padding:6px 10px;background:rgba(255,255,255,0.06);border-radius:5px;font-size:14px;font-weight:700;color:#ffffff;white-space:pre-wrap;word-break:break-word;"></div>
          <div id="demo-cmd-status" style="margin-top:6px;font-size:12px;color:#86b6ef;">wird ausgeführt …</div>
        `;
        root.appendChild(card);
      },
      {
        prompt: initialPrompt,
        left: pos.left ?? 270,
        bottom: pos.bottom ?? 18,
        maxWidth: pos.maxWidth ?? 960,
      },
    );
  }

  /**
   * Type command cleanly in at most 950 ms total (requirement 3.7: <= 1.0 s typing).
   */
  async typeCommand(
    command: string,
    pos?: { left?: number; bottom?: number; maxWidth?: number },
  ): Promise<void> {
    await this.showCommandBox('$ ', pos);
    const totalMs = Math.min(900, Math.max(350, command.length * 16));
    const tStart = performance.now();
    let prevLen = -1;

    while (true) {
      const p = Math.min(1, (performance.now() - tStart) / totalMs);
      const charEnd = Math.round(p * command.length);
      if (charEnd !== prevLen) {
        prevLen = charEnd;
        const partial = `$ ${command.slice(0, charEnd)}`;
        await this.page.evaluate(
          ({ text }) => {
            const line = document.getElementById('demo-cmd-line');
            if (line) line.textContent = text;
          },
          { text: partial },
        );
      }
      if (p >= 1) break;
      const remainingMs = totalMs - (performance.now() - tStart);
      if (remainingMs > 4) {
        await this.page.waitForTimeout(Math.min(16, Math.round(remainingMs)));
      }
    }
  }

  async setCommandResult(exitCode: number, durationSec: number, stdoutText?: string): Promise<void> {
    const formatted = durationSec.toLocaleString('de-DE', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const ok = exitCode === 0;
    const statusText = ok
      ? `✓ Exit 0 · ${formatted} s`
      : `✕ Exit ${exitCode} · ${formatted} s`;

    await this.page.evaluate(
      ({ stText, isOk, outText }) => {
        const st = document.getElementById('demo-cmd-status');
        if (st) {
          st.textContent = stText;
          st.style.color = isOk ? '#8fdc8f' : '#f4cccc';
          st.style.fontWeight = '700';
        }
        const outEl = document.getElementById('demo-cmd-stdout');
        if (outEl && outText && outText.trim().length > 0) {
          outEl.style.display = 'block';
          outEl.textContent = outText.trim();
        }
      },
      { stText: statusText, isOk: ok, outText: stdoutText ?? '' },
    );
  }

  async hideCommandBox(): Promise<void> {
    await this.page
      .evaluate(() => document.getElementById('demo-cmd-card')?.remove())
      .catch(() => undefined);
  }

  /**
   * In-browser 200 ms request ticker for T3 (GET /api/partner-compliance/service-info, last 6 lines top-right).
   */
  async startPartnerComplianceTicker(): Promise<void> {
    await this.ensureMounted();
    await this.page.evaluate('window.__name = window.__name || function(fn) { return fn; };');
    await this.page.evaluate(() => {
      const w = window as unknown as {
        __demoTickerTimer?: number;
        __demoTickerSamples?: Array<{
          timestampMs: number;
          elapsedMs: number;
          status: number;
          latencyMs: number;
          deployment: string;
        }>;
        __demoTickerStartMs?: number;
      };
      if (w.__demoTickerTimer) {
        window.clearInterval(w.__demoTickerTimer);
      }
      w.__demoTickerSamples = [];
      w.__demoTickerStartMs = performance.now();

      const root = document.getElementById('demo-overlay-root');
      if (!root) return;
      document.getElementById('demo-ticker-card')?.remove();

      const card = document.createElement('div');
      card.id = 'demo-ticker-card';
      card.style.cssText =
        'position:fixed;right:18px;top:106px;width:300px;padding:10px 12px;background:rgba(11,22,38,0.96);color:#e6edf5;border:1px solid #2b4770;border-left:4px solid #2a78d6;border-radius:8px;box-shadow:0 12px 30px rgba(0,0,0,0.38);font-family:Consolas,"SFMono-Regular",Menlo,monospace;z-index:55;animation:demo-fade-in 180ms ease-out;';
      card.innerHTML = `
        <div style="font-size:11px;font-weight:700;color:#86b6ef;margin-bottom:6px;">LIVE-TICKER · /api/partner-compliance/service-info</div>
        <div id="demo-ticker-rows" style="display:flex;flex-direction:column;gap:3px;font-size:12px;line-height:1.35;"></div>
      `;
      root.appendChild(card);

      const renderRows = () => {
        const rowsEl = document.getElementById('demo-ticker-rows');
        const list = w.__demoTickerSamples ?? [];
        if (!rowsEl) return;
        const tail = list.slice(-6);
        rowsEl.innerHTML = tail
          .map((item) => {
            const color =
              item.status !== 200
                ? '#f49898'
                : item.deployment === 'MONOLITH'
                  ? '#f7c568'
                  : '#8fdc8f';
            // Wall-clock time with tenths: every poll changes the row, and it matches Grafana's time axis
            const t = new Date(item.timestampMs);
            const clock = `${t.toLocaleTimeString('de-DE', { hour12: false })},${Math.floor(t.getMilliseconds() / 100)}`;
            return `<div style="color:${color};">${clock} · ${item.status} · ${item.latencyMs} ms · ${item.deployment}</div>`;
          })
          .join('');
      };

      let inFlight = false;
      const poll = async () => {
        if (inFlight) return;
        inFlight = true;
        const t0 = performance.now();
        let status = 0;
        let deployment = 'ERR';
        try {
          const res = await fetch('/api/partner-compliance/service-info', { cache: 'no-store' });
          status = res.status;
          const body = (await res.json()) as { deployment?: string };
          deployment = String(body.deployment ?? 'UNKNOWN');
        } catch {
          status = 0;
          deployment = 'NETWORK_ERR';
        } finally {
          inFlight = false;
        }
        const t1 = performance.now();
        w.__demoTickerSamples?.push({
          timestampMs: Date.now(),
          elapsedMs: Math.round(t1 - (w.__demoTickerStartMs ?? t1)),
          status,
          latencyMs: Math.max(1, Math.round(t1 - t0)),
          deployment,
        });
        renderRows();
      };

      void poll();
      w.__demoTickerTimer = window.setInterval(() => void poll(), 200);
    });
  }

  async stopPartnerComplianceTicker(removeCard = false): Promise<TickerSample[]> {
    const samples = await this.page
      .evaluate((shouldRemove) => {
        const w = window as unknown as {
          __demoTickerTimer?: number;
          __demoTickerSamples?: TickerSample[];
        };
        if (w.__demoTickerTimer) {
          window.clearInterval(w.__demoTickerTimer);
          w.__demoTickerTimer = undefined;
        }
        if (shouldRemove) {
          document.getElementById('demo-ticker-card')?.remove();
        }
        return w.__demoTickerSamples ?? [];
      }, removeCard)
      .catch(() => [] as TickerSample[]);
    return samples;
  }

  async hidePartnerComplianceTicker(): Promise<void> {
    await this.stopPartnerComplianceTicker(true);
  }

  /**
   * Scroll only when the element is not fully visible below the sticky header; then its top lands at
   * topMarginPx, so headings above it leave the viewport completely instead of being cut.
   */
  async scrollIntoViewIfNeeded(locator: Locator, durationMs = 400, topMarginPx = 116): Promise<void> {
    const handle = await locator.elementHandle();
    if (!handle) {
      throw new Error('scrollIntoViewIfNeeded: locator element not found');
    }
    const needed = await this.page.evaluate(
      ({ el, margin }) => {
        const rect = el.getBoundingClientRect();
        return rect.top < margin - 4 || rect.bottom > window.innerHeight - 8;
      },
      { el: handle, margin: topMarginPx },
    );
    if (needed) {
      await this.smoothScrollToElement(locator, durationMs, topMarginPx);
    }
  }

  async smoothScrollToElement(locator: Locator, durationMs = 600, topMarginPx = 96): Promise<void> {
    const handle = await locator.elementHandle();
    if (!handle) {
      throw new Error('smoothScrollToElement: locator element not found');
    }
    const targetY = await this.page.evaluate(
      ({ el, margin }) => {
        const rect = el.getBoundingClientRect();
        return Math.max(0, Math.round(window.scrollY + rect.top - margin));
      },
      { el: handle, margin: topMarginPx },
    );
    await this.smoothScrollToY(targetY, durationMs);
  }

  async smoothScrollToY(targetY: number, durationMs = 600): Promise<void> {
    const startY = await this.page.evaluate(() => window.scrollY);
    const dur = Math.max(0, durationMs);
    const tStart = performance.now();
    while (true) {
      const p = dur <= 0 ? 1 : Math.min(1, (performance.now() - tStart) / dur);
      const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const y = Math.round(startY + (targetY - startY) * ease);
      await this.page.evaluate((scrollY) => window.scrollTo(0, scrollY), y);
      if (p >= 1) break;
      const remainingMs = dur - (performance.now() - tStart);
      if (remainingMs > 4) {
        await this.page.waitForTimeout(Math.min(16, Math.round(remainingMs)));
      }
    }
  }
}
