import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CDPSession, Page } from 'playwright';

interface CapturedFrame {
  buffer: Buffer;
  timeSec: number;
}

export interface ScreencastExportResult {
  durationSec: number;
  nativeWidth: number;
  nativeHeight: number;
}

/**
 * Parse pixel dimensions from a JPEG SOF0/SOF1/SOF2 marker without external image libs.
 */
export function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = buf.readUInt16BE(offset + 5);
      const width = buf.readUInt16BE(offset + 7);
      return { width, height };
    }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segmentLen = buf.readUInt16BE(offset + 2);
    if (segmentLen < 2) break;
    offset += 2 + segmentLen;
  }
  return null;
}

/**
 * Captures crisp native 1920x960 JPEG frames in memory via CDP Page.startScreencast and
 * compiles them into a deterministic 30 fps CFR TV-range yuv420p MP4 segment.
 */
export class ScreencastRecorder {
  private readonly page: Page;
  private readonly framesDir: string;
  private readonly fps: number;
  private readonly captureWidth: number;
  private readonly captureHeight: number;
  private cdp: CDPSession | null = null;
  private frames: CapturedFrame[] = [];
  private startPerfMs = 0;
  private cdpEpochOffsetSec: number | null = null;
  private active = false;

  constructor(page: Page, framesDir: string, fps = 30, captureWidth = 1920, captureHeight = 960) {
    this.page = page;
    this.framesDir = framesDir;
    this.fps = fps;
    this.captureWidth = captureWidth;
    this.captureHeight = captureHeight;
  }

  nowSec(): number {
    return (performance.now() - this.startPerfMs) / 1000;
  }

  async start(): Promise<void> {
    fs.rmSync(this.framesDir, { recursive: true, force: true });

    this.frames = [];
    this.cdpEpochOffsetSec = null;
    this.startPerfMs = performance.now();
    this.active = true;

    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on('Page.screencastFrame', (event) => {
      if (!this.active) {
        return;
      }
      const recvSec = (performance.now() - this.startPerfMs) / 1000;
      const metaTs = event.metadata?.timestamp;
      let frameTimeSec = recvSec;
      if (typeof metaTs === 'number' && Number.isFinite(metaTs)) {
        if (this.cdpEpochOffsetSec === null) {
          this.cdpEpochOffsetSec = metaTs - recvSec;
        }
        frameTimeSec = Math.max(0, metaTs - this.cdpEpochOffsetSec);
      }

      const prevTime = this.frames.length > 0 ? this.frames[this.frames.length - 1].timeSec : 0;
      if (frameTimeSec < prevTime) {
        frameTimeSec = prevTime;
      }

      this.frames.push({
        buffer: Buffer.from(event.data, 'base64'),
        timeSec: frameTimeSec,
      });

      this.cdp
        ?.send('Page.screencastFrameAck', { sessionId: event.sessionId })
        .catch(() => undefined);
    });

    await this.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 90,
      maxWidth: this.captureWidth,
      maxHeight: this.captureHeight,
      everyNthFrame: 1,
    });

    await this.ensureHeartbeat();
  }

  async ensureHeartbeat(): Promise<void> {
    await this.page
      .evaluate('window.__name = window.__name || function(fn) { return fn; };')
      .catch(() => undefined);
    await this.page
      .evaluate(() => {
        const w = window as unknown as { __demoHeartbeatInstalled?: boolean };
        if (w.__demoHeartbeatInstalled) return;
        w.__demoHeartbeatInstalled = true;

        const install = () => {
          const host = document.documentElement || document.body;
          if (!host || document.getElementById('__demo_heartbeat')) return;
          const dot = document.createElement('div');
          dot.id = '__demo_heartbeat';
          dot.setAttribute('aria-hidden', 'true');
          dot.style.cssText =
            'position:fixed;right:0;bottom:0;width:1px;height:1px;pointer-events:none;z-index:1;background:#0b1f3a;opacity:0.01;';
          host.appendChild(dot);

          let tick = 0;
          const step = () => {
            tick = (tick + 1) % 2;
            dot.style.opacity = tick === 0 ? '0.01' : '0.02';
            window.requestAnimationFrame(step);
          };
          window.requestAnimationFrame(step);
        };

        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', install, { once: true });
        } else {
          install();
        }
      })
      .catch(() => undefined);
  }

  async stopAndExportMp4(
    outputMp4Path: string,
    trimStartSec: number,
    endSec: number,
  ): Promise<ScreencastExportResult> {
    this.active = false;
    if (this.cdp) {
      await this.cdp.send('Page.stopScreencast').catch(() => undefined);
      await this.cdp.detach().catch(() => undefined);
      this.cdp = null;
    }

    if (this.frames.length === 0) {
      throw new Error(`No screencast frames were captured in memory for ${outputMp4Path}`);
    }

    const firstDims = parseJpegDimensions(this.frames[Math.min(1, this.frames.length - 1)].buffer);
    const nativeWidth = firstDims?.width ?? this.captureWidth;
    const nativeHeight = firstDims?.height ?? this.captureHeight;
    if (nativeWidth !== this.captureWidth || nativeHeight !== this.captureHeight) {
      throw new Error(
        `Unexpected screencast native resolution ${nativeWidth}x${nativeHeight} (expected ${this.captureWidth}x${this.captureHeight})`,
      );
    }

    const durationSec = Math.max(0.1, endSec - trimStartSec);
    const totalFrames = Math.max(1, Math.round(durationSec * this.fps));
    const exactDurationSec = totalFrames / this.fps;

    fs.mkdirSync(path.dirname(outputMp4Path), { recursive: true });

    await new Promise<void>((resolve, reject) => {
      const ff = spawn(
        'ffmpeg',
        [
          '-y',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-framerate',
          String(this.fps),
          '-i',
          '-',
          '-vf',
          'scale=in_range=full:out_range=tv,format=yuv420p',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-preset',
          'fast',
          '-crf',
          '15',
          '-color_range',
          'tv',
          '-colorspace',
          'bt709',
          '-color_primaries',
          'bt709',
          '-color_trc',
          'bt709',
          '-pix_fmt',
          'yuv420p',
          '-r',
          String(this.fps),
          '-fps_mode',
          'cfr',
          outputMp4Path,
        ],
        { windowsHide: true },
      );

      const stderrChunks: Buffer[] = [];
      ff.stderr.on('data', (d: Buffer) => stderrChunks.push(d));
      ff.on('error', (err) => reject(err));
      ff.on('close', (code) => {
        if (code !== 0) {
          reject(
            new Error(
              `ffmpeg image2pipe exited with code ${code}: ${Buffer.concat(stderrChunks).toString('utf8')}`,
            ),
          );
          return;
        }
        resolve();
      });

      const writeFrames = async () => {
        let frameIdx = 0;

        for (let k = 0; k < totalFrames; k++) {
          const targetTime = trimStartSec + k / this.fps;
          while (
            frameIdx + 1 < this.frames.length &&
            this.frames[frameIdx + 1].timeSec <= targetTime
          ) {
            frameIdx += 1;
          }
          if (!ff.stdin.write(this.frames[frameIdx].buffer)) {
            await new Promise<void>((res) => ff.stdin.once('drain', res));
          }
        }
        ff.stdin.end();
      };

      void writeFrames().catch(reject);
    }).finally(() => {
      this.frames = [];
      fs.rmSync(this.framesDir, { recursive: true, force: true });
    });

    return { durationSec: exactDurationSec, nativeWidth, nativeHeight };
  }
}
