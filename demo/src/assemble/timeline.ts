import type { DemoConfig } from '../../config.js';
import type { LayoutCheckResult, RecordedBeatCue, RecordedScene, TickerSample } from '../record/types.js';
import type { SynthesizedBeatAudio } from '../tts/types.js';

export type SegmentKind = 'normal' | 'timelapse' | 'speech' | 'pause';

export interface SceneSegmentPlan {
  kind: SegmentKind;
  rawStartSec: number;
  rawEndSec: number;
  outStartSec: number;
  outEndSec: number;
  speedup: number;
  timelapseLabel?: string;
  badgeText?: string;
  beatId?: string;
}

export interface TimelineParams {
  pauseSec: number;
  maxTimelapseTargetSec: number;
  speechTempoFactor: number;
}

export interface BeatTimelineCue {
  beatId: string;
  sceneId: string;
  rawStartSec: number;
  rawSpeechStartSec: number;
  rawSpeechEndSec: number;
  outStartSec: number;
  outSpeechStartSec: number;
  outSpeechEndSec: number;
  outDurationSec: number;
  audioDurationSec: number;
  pauseAfterSec: number;
  commandExecuted?: RecordedBeatCue['commandExecuted'];
  layoutCheck?: LayoutCheckResult;
}

export interface AudioPlacement {
  beatId: string;
  sceneId: string;
  wavPath: string;
  startSec: number;
  endSec: number;
  rawDurationSec: number;
  tempoFactor: number;
  originalText: string;
  spokenText: string;
}

export interface SceneTimelinePlan {
  sceneId: string;
  sceneTitle: string;
  rawVideoPath: string;
  rawDurationSec: number;
  nativeWidth: number;
  nativeHeight: number;
  outStartSec: number;
  outDurationSec: number;
  continuousWithPrevious: boolean;
  segments: SceneSegmentPlan[];
  beats: BeatTimelineCue[];
  tickerSamples?: TickerSample[];
  grafanaPanelId?: number;
}

export interface VideoTimelinePlan {
  videoId: 'G' | 'T';
  slug: 'gf' | 'technik';
  params: TimelineParams;
  totalRawDurationSec: number;
  totalDurationSec: number;
  totalCompressedTimeSec: number;
  scenes: SceneTimelinePlan[];
  audioPlacements: AudioPlacement[];
  beats: BeatTimelineCue[];
}

export function formatTimelapseBadge(speedup: number, rawDurationSec: number): string {
  const factor = Math.max(2, Math.round(speedup));
  const rawRounded = Math.round(rawDurationSec);
  return `Zeitraffer ×${factor} · ${rawRounded} s`;
}

function buildSceneSegments(
  scene: RecordedScene,
  params: TimelineParams,
  config: DemoConfig,
): { segments: SceneSegmentPlan[]; mapRawTime: (t: number) => number; outDurationSec: number } {
  const boundaries = new Set<number>([0, scene.durationSec]);

  const tlSpans = scene.timelapseSpans.filter(
    (s) => s.endSec - s.startSec > config.timelapseThresholdSec,
  );
  for (const tl of tlSpans) {
    boundaries.add(Math.max(0, Math.min(scene.durationSec, tl.startSec)));
    boundaries.add(Math.max(0, Math.min(scene.durationSec, tl.endSec)));
  }

  for (const beat of scene.beats) {
    if (beat.audioDurationSec > 0) {
      boundaries.add(Math.max(0, Math.min(scene.durationSec, beat.speechStartSec)));
      boundaries.add(Math.max(0, Math.min(scene.durationSec, beat.speechEndSec)));
      if (beat.pauseAfterSec > 0 && beat.pauseAfterSec <= config.defaultPauseSec + 0.05) {
        const pauseEnd = Math.min(scene.durationSec, beat.speechEndSec + beat.pauseAfterSec);
        boundaries.add(pauseEnd);
      }
    }
  }

  const rawSorted = [...boundaries].sort((a, b) => a - b);
  const sorted: number[] = [];
  for (const b of rawSorted) {
    if (sorted.length === 0 || b - sorted[sorted.length - 1] >= 0.001) {
      sorted.push(b);
    } else if (b === scene.durationSec) {
      sorted[sorted.length - 1] = scene.durationSec;
    }
  }
  if (sorted[0] !== 0) sorted[0] = 0;
  if (sorted.length < 2) {
    sorted.push(scene.durationSec);
  }
  const segments: SceneSegmentPlan[] = [];
  let cursorOut = 0;

  for (let i = 0; i < sorted.length - 1; i++) {
    const rawStart = sorted[i];
    const rawEnd = sorted[i + 1];
    const rawLen = rawEnd - rawStart;
    if (rawLen <= 0) {
      continue;
    }
    const mid = (rawStart + rawEnd) / 2;

    const tl = tlSpans.find((s) => mid >= s.startSec && mid <= s.endSec);
    if (tl) {
      const targetTotal = Math.min(tl.endSec - tl.startSec, params.maxTimelapseTargetSec);
      const tlTotalRaw = tl.endSec - tl.startSec;
      const outLen = (rawLen / tlTotalRaw) * targetTotal;
      const speedup = rawLen / outLen;
      segments.push({
        kind: 'timelapse',
        rawStartSec: rawStart,
        rawEndSec: rawEnd,
        outStartSec: cursorOut,
        outEndSec: cursorOut + outLen,
        speedup,
        timelapseLabel: tl.label,
        badgeText: formatTimelapseBadge(tlTotalRaw / targetTotal, tlTotalRaw),
      });
      cursorOut += outLen;
      continue;
    }

    const speechBeat = scene.beats.find(
      (b) => b.audioDurationSec > 0 && mid >= b.speechStartSec && mid <= b.speechEndSec,
    );
    if (speechBeat) {
      const outLen = rawLen / params.speechTempoFactor;
      segments.push({
        kind: 'speech',
        rawStartSec: rawStart,
        rawEndSec: rawEnd,
        outStartSec: cursorOut,
        outEndSec: cursorOut + outLen,
        speedup: params.speechTempoFactor,
        beatId: speechBeat.beatId,
      });
      cursorOut += outLen;
      continue;
    }

    const pauseBeat = scene.beats.find(
      (b) =>
        b.audioDurationSec > 0 &&
        b.pauseAfterSec > 0 &&
        b.pauseAfterSec <= config.defaultPauseSec + 0.05 &&
        mid >= b.speechEndSec &&
        mid <= b.speechEndSec + b.pauseAfterSec,
    );
    if (pauseBeat) {
      const outLen = Math.min(rawLen, params.pauseSec);
      segments.push({
        kind: 'pause',
        rawStartSec: rawStart,
        rawEndSec: rawEnd,
        outStartSec: cursorOut,
        outEndSec: cursorOut + outLen,
        speedup: rawLen / outLen,
        beatId: pauseBeat.beatId,
      });
      cursorOut += outLen;
      continue;
    }

    segments.push({
      kind: 'normal',
      rawStartSec: rawStart,
      rawEndSec: rawEnd,
      outStartSec: cursorOut,
      outEndSec: cursorOut + rawLen,
      speedup: 1,
    });
    cursorOut += rawLen;
  }

  const mapRawTime = (t: number): number => {
    const clamped = Math.max(0, Math.min(scene.durationSec, t));
    if (segments.length === 0 || clamped <= segments[0].rawStartSec) {
      return 0;
    }
    for (const seg of segments) {
      if (clamped >= seg.rawStartSec && clamped <= seg.rawEndSec + 1e-6) {
        const frac = (clamped - seg.rawStartSec) / Math.max(1e-6, seg.rawEndSec - seg.rawStartSec);
        return seg.outStartSec + frac * (seg.outEndSec - seg.outStartSec);
      }
    }
    return cursorOut;
  };

  return { segments, mapRawTime, outDurationSec: cursorOut };
}

/**
 * Compute post-timelapse/post-budget video timeline and exact audio placements.
 */
export function buildVideoTimeline(
  videoId: 'G' | 'T',
  slug: 'gf' | 'technik',
  scenes: RecordedScene[],
  audioByBeat: Map<string, SynthesizedBeatAudio>,
  params: TimelineParams,
  config: DemoConfig,
): VideoTimelinePlan {
  const scenePlans: SceneTimelinePlan[] = [];
  const audioPlacements: AudioPlacement[] = [];
  const allBeats: BeatTimelineCue[] = [];

  let globalOutCursor = 0;
  let totalRawDurationSec = 0;
  let totalCompressedTimeSec = 0;

  for (const scene of scenes) {
    totalRawDurationSec += scene.durationSec;
    const { segments, mapRawTime, outDurationSec } = buildSceneSegments(scene, params, config);

    for (const seg of segments) {
      if (seg.kind === 'timelapse') {
        totalCompressedTimeSec += seg.rawEndSec - seg.rawStartSec - (seg.outEndSec - seg.outStartSec);
      }
    }

    const sceneOutStart = globalOutCursor;
    const sceneBeatCues: BeatTimelineCue[] = [];

    for (const b of scene.beats) {
      const outStart = sceneOutStart + mapRawTime(b.startSec);
      const outSpeechStart = sceneOutStart + mapRawTime(b.speechStartSec);
      const outSpeechEnd = sceneOutStart + mapRawTime(b.speechEndSec);

      if (outSpeechStart < outStart - 0.001) {
        throw new Error(
          `Timeline invariant violated on beat ${b.beatId}: speech starts before beat start`,
        );
      }

      let outPauseAfter = b.pauseAfterSec;
      if (b.audioDurationSec > 0 && b.pauseAfterSec > 0 && b.pauseAfterSec <= config.defaultPauseSec + 0.05) {
        outPauseAfter = Math.min(b.pauseAfterSec, params.pauseSec);
      }

      const nextEnd =
        b.audioDurationSec > 0
          ? outSpeechEnd + outPauseAfter
          : sceneOutStart + mapRawTime(b.speechEndSec + b.pauseAfterSec);

      const cue: BeatTimelineCue = {
        beatId: b.beatId,
        sceneId: scene.sceneId,
        rawStartSec: b.startSec,
        rawSpeechStartSec: b.speechStartSec,
        rawSpeechEndSec: b.speechEndSec,
        outStartSec: outStart,
        outSpeechStartSec: outSpeechStart,
        outSpeechEndSec: outSpeechEnd,
        outDurationSec: Math.max(0, nextEnd - outStart),
        audioDurationSec: b.audioDurationSec / params.speechTempoFactor,
        pauseAfterSec: outPauseAfter,
        commandExecuted: b.commandExecuted,
        layoutCheck: b.layoutCheck,
      };
      sceneBeatCues.push(cue);
      allBeats.push(cue);

      if (b.audioDurationSec > 0) {
        const audio = audioByBeat.get(b.beatId);
        if (!audio) {
          throw new Error(`Missing synthesized TTS audio for spoken beat ${b.beatId}`);
        }
        const effectiveDur = audio.durationSec / params.speechTempoFactor;
        audioPlacements.push({
          beatId: b.beatId,
          sceneId: b.sceneId,
          wavPath: audio.cacheWavPath,
          startSec: outSpeechStart,
          endSec: outSpeechStart + effectiveDur,
          rawDurationSec: audio.durationSec,
          tempoFactor: params.speechTempoFactor,
          originalText: audio.originalText,
          spokenText: audio.spokenText,
        });
      }
    }

    scenePlans.push({
      sceneId: scene.sceneId,
      sceneTitle: scene.sceneTitle ?? scene.sceneId,
      rawVideoPath: scene.rawVideoPath,
      rawDurationSec: scene.durationSec,
      nativeWidth: scene.nativeWidth ?? 1920,
      nativeHeight: scene.nativeHeight ?? 960,
      outStartSec: sceneOutStart,
      outDurationSec,
      continuousWithPrevious: scene.continuousWithPrevious,
      segments,
      beats: sceneBeatCues,
      tickerSamples: scene.tickerSamples,
      grafanaPanelId: scene.grafanaPanelId,
    });

    globalOutCursor += outDurationSec;
  }

  return {
    videoId,
    slug,
    params,
    totalRawDurationSec: Number(totalRawDurationSec.toFixed(3)),
    totalDurationSec: Number(globalOutCursor.toFixed(3)),
    totalCompressedTimeSec: Number(totalCompressedTimeSec.toFixed(3)),
    scenes: scenePlans,
    audioPlacements,
    beats: allBeats,
  };
}
