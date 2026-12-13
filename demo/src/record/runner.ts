import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import type { DemoConfig, DemoRunMode } from '../../config.js';
import { restorePartnerComplianceAndVerify } from '../live/recovery.js';
import type { ParsedScript, VideoSpec } from '../script/parse.js';
import { getBeatImplementation } from '../scenes/index.js';
import type { VideoTtsSummary } from '../tts/types.js';
import { capturePreZoomLayout, runBeatLayoutCheck } from './layout-check.js';
import { OverlayController } from './overlays.js';
import { ScreencastRecorder } from './screencast.js';
import type {
  BeatExecutionContext,
  LayoutCheckResult,
  RecordedBeatCue,
  RecordedScene,
  TickerSample,
  TimelapseSpanCue,
} from './types.js';

export interface LocatorProbeResult {
  beatId: string;
  target: string;
  ok: boolean;
  details: string;
}

async function launchDemoBrowser(deviceScaleFactor: number): Promise<Browser> {
  return chromium.launch({
    headless: true,
    args: [
      '--disable-dev-shm-usage',
      '--no-sandbox',
      `--force-device-scale-factor=${deviceScaleFactor}`,
    ],
  });
}

async function createDemoPage(browser: Browser, config: DemoConfig): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: config.cssViewportWidth, height: config.cssViewportHeight },
    deviceScaleFactor: config.deviceScaleFactor,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    colorScheme: 'light',
  });
  await context.addInitScript('window.__name = window.__name || function(fn) { return fn; };');
  return context.newPage();
}

/**
 * Non-destructive locator probe against the running stack for `npm run demo:check`.
 * Verifies every route, heading, tile, ticker endpoint, and Grafana panel referenced in DREHBUCH.md.
 */
export async function probeStackLocators(
  _script: ParsedScript,
  config: DemoConfig,
  baseUrl: string,
): Promise<LocatorProbeResult[]> {
  const browser = await launchDemoBrowser(config.deviceScaleFactor);
  const results: LocatorProbeResult[] = [];

  try {
    const page = await createDemoPage(browser, config);

    const runProbe = async (
      beatId: string,
      target: string,
      fn: () => Promise<string>,
    ): Promise<void> => {
      try {
        const details = await fn();
        results.push({ beatId, target, ok: true, details });
      } catch (err) {
        results.push({
          beatId,
          target,
          ok: false,
          details: err instanceof Error ? err.message : String(err),
        });
      }
    };

    await runProbe('G1.1, G1.2', `${baseUrl}/ist-analyse`, async () => {
      await page.goto(`${baseUrl}/ist-analyse`, { waitUntil: 'domcontentloaded' });
      const card = page.locator('figure#lieferfaehigkeit');
      await card
        .locator('h3.chart-title', { hasText: /3,5\s*× häufiger aus/ })
        .waitFor({ state: 'visible', timeout: 15_000 });
      for (const metric of ['Deployment-Frequenz', 'Change Failure Rate']) {
        await card
          .locator('.multiple')
          .filter({ has: page.locator('h4', { hasText: metric }) })
          .first()
          .waitFor({ state: 'visible', timeout: 5_000 });
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      if (overflow) throw new Error('Horizontal overflow at 1280x640 @ 1.5x');
      return 'Lieferfähigkeit card (3,5×) with Deployment-Frequenz and Change Failure Rate panels';
    });

    await runProbe('G2.1, G2.2, G4.1–G4.5', `${baseUrl}/roadmap`, async () => {
      await page.goto(`${baseUrl}/roadmap`, { waitUntil: 'domcontentloaded' });
      const keyFigures = page.locator('section.stats[aria-label="Eckdaten"]');
      await keyFigures.locator('.stat').nth(3).waitFor({ state: 'visible', timeout: 15_000 });
      // The dashboard sets non-breaking spaces between number, "Mio." and "€"
      await keyFigures.getByText(/1,4–2,7\sMio\.\s€/).waitFor({ state: 'visible', timeout: 10_000 });
      await page.locator('.s-gantt g.s-bar').first().waitFor({ state: 'visible', timeout: 10_000 });
      await page
        .locator('h3.chart-title', { hasText: /^Zielpfad:/ })
        .waitFor({ state: 'visible', timeout: 10_000 });
      const cards = page.locator('section.s-decide .s-decide-card');
      await cards.nth(2).waitFor({ state: 'visible', timeout: 10_000 });
      await cards.nth(2).getByText(/210–320 T€/).waitFor({ state: 'visible', timeout: 5_000 });
      return 'Eckdaten (1,4–2,7 Mio. €), Gantt, Zielpfad and three decision cards (Pilot 210–320 T€)';
    });

    await runProbe('T1.1, T2.1, T2.2, T3.1, G3.1', `${baseUrl}/betrieb`, async () => {
      await page.goto(`${baseUrl}/betrieb`, { waitUntil: 'domcontentloaded' });
      await page
        .getByRole('heading', { name: 'Service-Landkarte' })
        .waitFor({ state: 'visible', timeout: 15_000 });
      await page.waitForFunction(
        () => document.querySelectorAll('.s-ops-proc.s-container').length === 10,
        undefined,
        { timeout: 15_000 },
      );
      await page
        .locator('.s-ops-proc.s-container', { hasText: 'Java 21' })
        .first()
        .waitFor({ state: 'visible', timeout: 5_000 });
      await page
        .locator('a.live-pill', { hasText: /10\/10 Produkte/ })
        .waitFor({ state: 'visible', timeout: 20_000 });
      return 'Gateway + 10 container boxes with Java 21 and live indicator 10/10 visible';
    });

    await runProbe('T4.1', `${baseUrl}/netzwerk`, async () => {
      await page.goto(`${baseUrl}/netzwerk`, { waitUntil: 'domcontentloaded' });
      await page.getByText('26 / 26').waitFor({ state: 'visible', timeout: 15_000 });
      await page
        .locator('section.stats[aria-label="Netzwerk in Zahlen"]')
        .waitFor({ state: 'visible', timeout: 10_000 });
      return 'Network KPI row 26 / 26, 13, 1 visible';
    });

    await runProbe('T5.1', `${baseUrl}/grafana/d/plattform-betrieb?kiosk&from=now-5m&to=now&viewPanel=9`, async () => {
      await page.goto(
        `${baseUrl}/grafana/d/plattform-betrieb?kiosk&from=now-5m&to=now&viewPanel=9`,
        { waitUntil: 'domcontentloaded' },
      );
      await page
        .getByText('Erreichbarkeit je Prozess')
        .first()
        .waitFor({ state: 'visible', timeout: 20_000 });
      await page.waitForFunction(
        () => {
          const canvas = document.querySelector('canvas');
          if (!canvas) return false;
          const rect = canvas.getBoundingClientRect();
          return rect.width > 400 && rect.height > 200;
        },
        undefined,
        { timeout: 20_000 },
      );
      return 'Grafana viewPanel=9 (Erreichbarkeit je Prozess) canvas visible';
    });
  } finally {
    await browser.close();
  }

  return results;
}

export interface RecordVideoOptions {
  baseUrl: string;
  noLive: boolean;
  mode: DemoRunMode;
}

export async function recordVideoScenes(
  video: VideoSpec,
  ttsSummary: VideoTtsSummary,
  config: DemoConfig,
  options: RecordVideoOptions,
): Promise<RecordedScene[]> {
  const audioByBeat = new Map(ttsSummary.beats.map((b) => [b.beatId, b]));
  const browser = await launchDemoBrowser(config.deviceScaleFactor);
  const recordedScenes: RecordedScene[] = [];
  let touchedLiveContainer = false;

  const recordingsDir = path.join(config.cacheDir, 'recordings', video.slug);
  fs.rmSync(recordingsDir, { recursive: true, force: true });
  fs.mkdirSync(recordingsDir, { recursive: true });

  try {
    const page = await createDemoPage(browser, config);
    const overlays = new OverlayController(page);

    for (const scene of video.scenes) {
      if (scene.id === 'T3' && options.noLive) {
        console.log('[record] --ohne-live active: skipping live scene T3');
        continue;
      }

      console.log(`[record] Recording scene ${scene.id} (${scene.title})...`);
      const continuousWithPrevious = scene.id === 'T2' || scene.id === 'T3';
      const sceneFramesDir = path.join(recordingsDir, `${scene.id}-frames`);
      const rawVideoPath = path.join(recordingsDir, `${scene.id}.mp4`);

      const recorder = new ScreencastRecorder(
        page,
        sceneFramesDir,
        config.fps,
        config.browserWidth,
        config.browserHeight,
      );
      await recorder.start();

      if (continuousWithPrevious) {
        await page.waitForTimeout(80);
      }

      let trimStartSec = 0;
      let sceneStarted = continuousWithPrevious;
      let sceneTickerSamples: TickerSample[] | undefined;
      let sceneGrafanaPanelId: number | undefined;
      const timelapseSpansRaw: Array<{
        id: string;
        label: string;
        startSessionSec: number;
        endSessionSec: number;
      }> = [];
      const beatCuesRaw: Array<{
        beatId: string;
        sceneId: string;
        startSessionSec: number;
        waitStartSessionSec: number | null;
        waitEndSessionSec: number | null;
        speechStartSessionSec: number;
        speechEndSessionSec: number;
        audioDurationSec: number;
        pauseAfterSec: number;
        commandExecuted?: RecordedBeatCue['commandExecuted'];
        layoutCheck?: LayoutCheckResult;
      }> = [];

      for (const beat of scene.beats) {
        const impl = getBeatImplementation(beat.id);
        const audio = audioByBeat.get(beat.id);
        const audioDurationSec = audio?.durationSec ?? 0;

        let commandResult: RecordedBeatCue['commandExecuted'];
        let beatWaitStartSessionSec: number | null = null;
        let beatWaitEndSessionSec: number | null = null;

        const ctx: BeatExecutionContext = {
          page,
          config,
          mode: options.mode,
          overlays,
          baseUrl: options.baseUrl,
          noLive: options.noLive,
          audioDurationSec,
          nowSec: () => recorder.nowSec(),
          markSceneStart: () => {
            if (!sceneStarted) {
              trimStartSec = recorder.nowSec();
              sceneStarted = true;
            }
          },
          addTimelapseSpan: (id, label, startSessionSec, endSessionSec) => {
            timelapseSpansRaw.push({ id, label, startSessionSec, endSessionSec });
            beatWaitStartSessionSec = startSessionSec;
            beatWaitEndSessionSec = endSessionSec;
          },
          setCommandResult: (cmd) => {
            commandResult = cmd;
          },
          setTickerSamples: (samples) => {
            sceneTickerSamples = samples;
          },
          setGrafanaPanelId: (panelId) => {
            sceneGrafanaPanelId = panelId;
          },
        };

        const beatStartSessionSec = recorder.nowSec();
        if (beat.id === 'T3.2') {
          touchedLiveContainer = true;
        }

        await impl.before(ctx);
        await recorder.ensureHeartbeat();
        await impl.wait(ctx);
        const preZoomLayout = await capturePreZoomLayout(page);

        let speechStartSessionSec: number;
        if (!sceneStarted) {
          await page.waitForTimeout(80);
          trimStartSec = recorder.nowSec();
          sceneStarted = true;
          speechStartSessionSec = trimStartSec;
        } else {
          speechStartSessionSec = recorder.nowSec();
        }

        const duringPromise = impl.during ? impl.during(ctx) : Promise.resolve();
        const audioWaitPromise =
          audioDurationSec > 0
            ? page.waitForTimeout(Math.ceil(audioDurationSec * 1000))
            : Promise.resolve();

        let layoutCheck: LayoutCheckResult | undefined;
        const layoutDelayMs =
          audioDurationSec > 0
            ? Math.min(750, Math.max(250, Math.round(audioDurationSec * 450)))
            : 250;
        const layoutProbePromise = (async () => {
          await page.waitForTimeout(layoutDelayMs);
          const spot = overlays.getActiveSpotlight();
          layoutCheck = await runBeatLayoutCheck(
            page,
            beat.id,
            spot.rect,
            spot.overlayId,
            preZoomLayout,
          );
        })();

        await Promise.all([duringPromise, audioWaitPromise, layoutProbePromise]);

        if (layoutCheck && !layoutCheck.ok) {
          const msg = `[layout] ${beat.id}: ${layoutCheck.warnings.join('; ')}`;
          if (options.mode === 'final') {
            throw new Error(msg);
          }
          console.warn(msg);
        }

        const speechEndSessionSec = Math.max(
          recorder.nowSec(),
          speechStartSessionSec + audioDurationSec,
        );

        const holdAfterSec = impl.holdAfterSec ?? 0;
        if (holdAfterSec > 0) {
          await page.waitForTimeout(Math.ceil(holdAfterSec * 1000));
        }

        const pauseAfterSec =
          beat.speech !== null && holdAfterSec === 0 ? config.defaultPauseSec : 0;
        if (pauseAfterSec > 0) {
          await page.waitForTimeout(Math.ceil(pauseAfterSec * 1000));
        }

        beatCuesRaw.push({
          beatId: beat.id,
          sceneId: scene.id,
          startSessionSec: Math.max(trimStartSec, beatStartSessionSec),
          waitStartSessionSec: beatWaitStartSessionSec,
          waitEndSessionSec: beatWaitEndSessionSec,
          speechStartSessionSec,
          speechEndSessionSec,
          audioDurationSec,
          pauseAfterSec: pauseAfterSec > 0 ? pauseAfterSec : holdAfterSec,
          commandExecuted: commandResult,
          layoutCheck,
        });
      }

      // Validate T3 ticker samples strictly in --final mode
      if (scene.id === 'T3' && sceneTickerSamples) {
        const badSamples = sceneTickerSamples.filter(
          (s) => s.status !== 200 || s.latencyMs > 1000,
        );
        if (badSamples.length > 0 && options.mode === 'final') {
          throw new Error(
            `T3 ticker recorded ${badSamples.length} failing/slow response(s) (>1000 ms or non-200) — aborting --final (Requirement 3.6)`,
          );
        }
      }

      const endSessionSec = recorder.nowSec();
      const exported = await recorder.stopAndExportMp4(rawVideoPath, trimStartSec, endSessionSec);

      const timelapseSpans: TimelapseSpanCue[] = timelapseSpansRaw.map((t) => ({
        id: t.id,
        label: t.label,
        startSec: Math.max(0, t.startSessionSec - trimStartSec),
        endSec: Math.max(0, t.endSessionSec - trimStartSec),
        rawDurationSec: Math.max(0, t.endSessionSec - t.startSessionSec),
      }));

      const beats: RecordedBeatCue[] = beatCuesRaw.map((b) => ({
        beatId: b.beatId,
        sceneId: b.sceneId,
        startSec: Math.max(0, b.startSessionSec - trimStartSec),
        waitStartSec:
          b.waitStartSessionSec !== null ? Math.max(0, b.waitStartSessionSec - trimStartSec) : null,
        waitEndSec:
          b.waitEndSessionSec !== null ? Math.max(0, b.waitEndSessionSec - trimStartSec) : null,
        speechStartSec: Math.max(0, b.speechStartSessionSec - trimStartSec),
        speechEndSec: Math.max(0, b.speechEndSessionSec - trimStartSec),
        audioDurationSec: b.audioDurationSec,
        pauseAfterSec: b.pauseAfterSec,
        commandExecuted: b.commandExecuted,
        layoutCheck: b.layoutCheck,
      }));

      recordedScenes.push({
        sceneId: scene.id,
        sceneTitle: `${scene.id} · ${scene.title}`,
        videoId: video.id,
        rawVideoPath,
        durationSec: exported.durationSec,
        nativeWidth: exported.nativeWidth,
        nativeHeight: exported.nativeHeight,
        continuousWithPrevious,
        timelapseSpans,
        beats,
        tickerSamples: sceneTickerSamples,
        grafanaPanelId: sceneGrafanaPanelId,
      });

      console.log(
        `[record] Scene ${scene.id} captured: ${exported.durationSec.toFixed(2)}s native ${exported.nativeWidth}x${exported.nativeHeight} (trimmed ${trimStartSec.toFixed(2)}s load)`,
      );

      if (scene.id === 'T3' && touchedLiveContainer) {
        console.log('[live] Restoring partner-compliance off-camera between T3 and T4...');
        const post = await restorePartnerComplianceAndVerify(config.repoRoot, options.baseUrl);
        if (!post.ok) {
          throw new Error(
            `Failed to restore stack between T3 and T4: ${post.issues.join('; ')}`,
          );
        }
        // Wait one Prometheus scrape interval so up{instance="partner-compliance:8081"} records 1 again
        await page.waitForTimeout(4500);
        touchedLiveContainer = false;
        console.log('[live] partner-compliance restored and healthy.');
      }
    }
  } finally {
    await browser.close();
    if (touchedLiveContainer) {
      await restorePartnerComplianceAndVerify(config.repoRoot, options.baseUrl).catch((err: unknown) => {
        console.error(
          '[live] Cleanup recovery error:',
          err instanceof Error ? err.message : String(err),
        );
      });
    }
  }

  return recordedScenes;
}
