import { type DemoConfig, getMaxDurationForVideo } from '../../config.js';
import type { RecordedScene } from '../record/types.js';
import type { SynthesizedBeatAudio } from '../tts/types.js';
import {
  buildVideoTimeline,
  type TimelineParams,
  type VideoTimelinePlan,
} from './timeline.js';

export interface BudgetAdjustmentResult {
  timeline: VideoTimelinePlan;
  params: TimelineParams;
  adjustments: string[];
  maxDurationSec: number;
}

function formatTopThreeBeatsError(timeline: VideoTimelinePlan, maxDurationSec: number): string {
  const longest = [...timeline.beats]
    .sort((a, b) => b.outDurationSec - a.outDurationSec)
    .slice(0, 3)
    .map((b) => `${b.beatId} (${b.outDurationSec.toFixed(2)} s)`);
  return (
    `Video ${timeline.videoId} exceeds the hard ${maxDurationSec.toFixed(1)} s limit ` +
    `even after maximum budget adjustments (${timeline.totalDurationSec.toFixed(2)} s). ` +
    `Three longest beats: ${longest.join(', ')}.`
  );
}

/**
 * Enforce the per-video maximum duration in the exact order specified by DREHBUCH.md:
 * 1. Shorten post-beat pauses down to 0.15 s
 * 2. Shorten timelapse remnants down to 1.0 s
 * 3. Increase speech tempo by at most +8 % (1.08x)
 * Abort with the 3 longest beats if still over limit.
 */
export function enforceDurationBudget(
  videoId: 'G' | 'T',
  slug: 'gf' | 'technik',
  scenes: RecordedScene[],
  audioByBeat: Map<string, SynthesizedBeatAudio>,
  config: DemoConfig,
): BudgetAdjustmentResult {
  const maxDurationSec = getMaxDurationForVideo(config, videoId);
  const adjustments: string[] = [];
  let params: TimelineParams = {
    pauseSec: config.defaultPauseSec,
    maxTimelapseTargetSec: config.maxTimelapseDurationSec,
    speechTempoFactor: 1.0,
  };

  let timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, params, config);
  if (timeline.totalDurationSec <= maxDurationSec) {
    return { timeline, params, adjustments, maxDurationSec };
  }

  // Step 1: Reduce pauses down to minPauseSec (0.15 s)
  const step1Params: TimelineParams = {
    ...params,
    pauseSec: config.minPauseSec,
  };
  const step1Timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, step1Params, config);
  if (step1Timeline.totalDurationSec < timeline.totalDurationSec) {
    if (step1Timeline.totalDurationSec <= maxDurationSec) {
      const reducible = timeline.totalDurationSec - step1Timeline.totalDurationSec;
      const needed = timeline.totalDurationSec - maxDurationSec;
      const ratio = Math.min(1, Math.max(0, needed / reducible));
      params = {
        ...params,
        pauseSec: Number(
          (config.defaultPauseSec - ratio * (config.defaultPauseSec - config.minPauseSec)).toFixed(
            3,
          ),
        ),
      };
      timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, params, config);
      adjustments.push(
        `Pauses shortened from ${config.defaultPauseSec}s to ${params.pauseSec}s`,
      );
      return { timeline, params, adjustments, maxDurationSec };
    }
    params = step1Params;
    timeline = step1Timeline;
    adjustments.push(`Pauses shortened from ${config.defaultPauseSec}s to ${params.pauseSec}s`);
  }

  // Step 2: Reduce timelapse remnants down to minTimelapseDurationSec (1.0 s)
  const step2Params: TimelineParams = {
    ...params,
    maxTimelapseTargetSec: config.minTimelapseDurationSec,
  };
  const step2Timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, step2Params, config);
  if (step2Timeline.totalDurationSec < timeline.totalDurationSec) {
    if (step2Timeline.totalDurationSec <= maxDurationSec) {
      const reducible = timeline.totalDurationSec - step2Timeline.totalDurationSec;
      const needed = timeline.totalDurationSec - maxDurationSec;
      const ratio = Math.min(1, Math.max(0, needed / reducible));
      params = {
        ...params,
        maxTimelapseTargetSec: Number(
          (
            config.maxTimelapseDurationSec -
            ratio * (config.maxTimelapseDurationSec - config.minTimelapseDurationSec)
          ).toFixed(3),
        ),
      };
      timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, params, config);
      adjustments.push(
        `Timelapse target shortened from ${config.maxTimelapseDurationSec}s to ${params.maxTimelapseTargetSec}s`,
      );
      return { timeline, params, adjustments, maxDurationSec };
    }
    params = step2Params;
    timeline = step2Timeline;
    adjustments.push(
      `Timelapse target shortened from ${config.maxTimelapseDurationSec}s to ${params.maxTimelapseTargetSec}s`,
    );
  }

  // Step 3: Speed up speech up to maxTempoFactor (+8% -> 1.08)
  const step3Params: TimelineParams = {
    ...params,
    speechTempoFactor: config.maxTempoFactor,
  };
  const step3Timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, step3Params, config);
  if (step3Timeline.totalDurationSec <= maxDurationSec) {
    const reducible = timeline.totalDurationSec - step3Timeline.totalDurationSec;
    const needed = timeline.totalDurationSec - maxDurationSec;
    const ratio = reducible > 0 ? Math.min(1, Math.max(0, needed / reducible)) : 1;
    const exactTempo = Math.min(
      config.maxTempoFactor,
      Number((1.0 + ratio * (config.maxTempoFactor - 1.0) + 0.002).toFixed(4)),
    );
    params = { ...params, speechTempoFactor: exactTempo };
    timeline = buildVideoTimeline(videoId, slug, scenes, audioByBeat, params, config);
    if (timeline.totalDurationSec > maxDurationSec) {
      params = step3Params;
      timeline = step3Timeline;
    }
    adjustments.push(
      `Speech tempo increased by ${((params.speechTempoFactor - 1) * 100).toFixed(1)}% (${params.speechTempoFactor}x)`,
    );
    return { timeline, params, adjustments, maxDurationSec };
  }

  throw new Error(formatTopThreeBeatsError(step3Timeline, maxDurationSec));
}
