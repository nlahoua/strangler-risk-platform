import type { Page } from 'playwright';
import type { DemoConfig, DemoRunMode } from '../../config.js';
import type { OverlayController, RectBox } from './overlays.js';

export interface TickerSample {
  timestampMs: number;
  elapsedMs: number;
  status: number;
  latencyMs: number;
  deployment: string;
}

export interface LayoutCheckResult {
  beatId: string;
  ok: boolean;
  warnings: string[];
  headingTopPx: number | null;
  horizontalOverflow: boolean;
  spotlightBox: RectBox | null;
}

export interface TimelapseSpanCue {
  id: string;
  label: string;
  /** Seconds relative to the trimmed scene start */
  startSec: number;
  /** Seconds relative to the trimmed scene start */
  endSec: number;
  rawDurationSec: number;
}

export interface RecordedBeatCue {
  beatId: string;
  sceneId: string;
  /** Seconds relative to the trimmed scene start */
  startSec: number;
  waitStartSec: number | null;
  waitEndSec: number | null;
  speechStartSec: number;
  speechEndSec: number;
  audioDurationSec: number;
  pauseAfterSec: number;
  commandExecuted?: {
    command: string;
    exitCode: number;
    durationMs: number;
    stdout?: string;
  };
  layoutCheck?: LayoutCheckResult;
}

export interface RecordedScene {
  sceneId: string;
  sceneTitle: string;
  videoId: 'G' | 'T';
  rawVideoPath: string;
  durationSec: number;
  nativeWidth: number;
  nativeHeight: number;
  continuousWithPrevious: boolean;
  timelapseSpans: TimelapseSpanCue[];
  beats: RecordedBeatCue[];
  tickerSamples?: TickerSample[];
  grafanaPanelId?: number;
}

export interface BeatExecutionContext {
  page: Page;
  config: DemoConfig;
  mode: DemoRunMode;
  overlays: OverlayController;
  baseUrl: string;
  noLive: boolean;
  /** Audio duration in seconds for this beat (0 for silent beats) */
  audioDurationSec: number;
  /** Current elapsed seconds relative to the recording session start */
  nowSec: () => number;
  /** Mark the trimmed start of the scene (when first beat is ready to begin) */
  markSceneStart: () => void;
  /** Register a timelapse interval in session-relative seconds */
  addTimelapseSpan: (id: string, label: string, startSessionSec: number, endSessionSec: number) => void;
  /** Record command result metadata */
  setCommandResult: (cmd: {
    command: string;
    exitCode: number;
    durationMs: number;
    stdout?: string;
  }) => void;
  /** Record collected ticker samples on scene */
  setTickerSamples: (samples: TickerSample[]) => void;
  /** Record chosen Grafana panel ID */
  setGrafanaPanelId: (panelId: number) => void;
}

export interface BeatImplementation {
  beatId: string;
  sceneId: string;
  /** Runs before waitCondition and before audio playback; on first beat occurs before trim cut */
  before: (ctx: BeatExecutionContext) => Promise<void>;
  /** Wait condition confirming the UI / API state described in DREHBUCH.md */
  wait: (ctx: BeatExecutionContext) => Promise<void>;
  /** Non-blocking animation + cursor movement running in parallel with audio playback */
  during?: (ctx: BeatExecutionContext) => Promise<void>;
  /** Optional extra hold after speech completes (e.g. 1.5 s on T6.1 or G5.2) */
  holdAfterSec?: number;
}
