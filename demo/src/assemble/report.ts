import fs from 'node:fs';
import path from 'node:path';
import type { DemoRunMode } from '../../config.js';
import type { FlightCheckResult } from '../live/preflight.js';
import type { TickerSample } from '../record/types.js';
import type { CheckReport } from '../script/check.js';
import type { AssemblyOutput } from './ffmpeg.js';
import type { VideoTimelinePlan } from './timeline.js';

export interface GitStateInfo {
  commitSha: string;
  clean: boolean;
}

export interface VideoBuildArtifact {
  videoId: 'G' | 'T';
  slug: 'gf' | 'technik';
  maxDurationSec: number;
  timeline: VideoTimelinePlan;
  adjustments: string[];
  assembly: AssemblyOutput;
}

export interface CueLogReport {
  generatedAt: string;
  mode: DemoRunMode;
  git: GitStateInfo;
  baseUrl: string;
  preflight: FlightCheckResult | null;
  postflight: FlightCheckResult | null;
  videos: Array<{
    videoId: 'G' | 'T';
    slug: 'gf' | 'technik';
    maxDurationSec: number;
    outputFile: string;
    outputWithoutSubtitlesFile: string;
    srtFile: string;
    durationSec: number;
    compressedTimeSec: number;
    maxFreezeSec: number;
    loudnessLufs: number;
    loudnessTp: number;
    ffprobe: AssemblyOutput['ffprobe'];
    adjustments: string[];
    grafanaPanelId?: number;
    tickerSummary?: {
      totalSamples: number;
      ok200Count: number;
      maxLatencyMs: number;
      minLatencyMs: number;
      deploymentsSeen: string[];
    };
    tickerSamples?: TickerSample[];
    beats: VideoTimelinePlan['beats'];
    audioPlacements: VideoTimelinePlan['audioPlacements'];
  }>;
}

function summarizeTicker(samples: TickerSample[] | undefined) {
  if (!samples || samples.length === 0) return undefined;
  const ok200Count = samples.filter((s) => s.status === 200).length;
  const latencies = samples.map((s) => s.latencyMs);
  const deploymentsSeen = [...new Set(samples.map((s) => s.deployment))];
  return {
    totalSamples: samples.length,
    ok200Count,
    maxLatencyMs: Math.max(...latencies),
    minLatencyMs: Math.min(...latencies),
    deploymentsSeen,
  };
}

export function writeOutputsReport(
  outDir: string,
  baseUrl: string,
  mode: DemoRunMode,
  git: GitStateInfo,
  checkReport: CheckReport,
  preflight: FlightCheckResult | null,
  postflight: FlightCheckResult | null,
  artifacts: VideoBuildArtifact[],
): { cueLogPath: string; reportPath: string } {
  fs.mkdirSync(outDir, { recursive: true });
  const cueLogPath = path.join(outDir, 'cue-log.json');
  const reportPath = path.join(outDir, 'report.md');

  const cueLog: CueLogReport = {
    generatedAt: new Date().toISOString(),
    mode,
    git,
    baseUrl,
    preflight,
    postflight,
    videos: artifacts.map((a) => {
      const t3Scene = a.timeline.scenes.find((s) => s.tickerSamples && s.tickerSamples.length > 0);
      const t5Scene = a.timeline.scenes.find((s) => s.grafanaPanelId !== undefined);
      return {
        videoId: a.videoId,
        slug: a.slug,
        maxDurationSec: a.maxDurationSec,
        outputFile: a.assembly.videoWithSubtitlesPath,
        outputWithoutSubtitlesFile: a.assembly.videoWithoutSubtitlesPath,
        srtFile: a.assembly.srtPath,
        durationSec: a.assembly.durationSec,
        compressedTimeSec: a.timeline.totalCompressedTimeSec,
        maxFreezeSec: a.assembly.maxFreezeSec,
        loudnessLufs: a.assembly.loudnessMeasuredLufs,
        loudnessTp: a.assembly.loudnessMeasuredTp,
        ffprobe: a.assembly.ffprobe,
        adjustments: a.adjustments,
        grafanaPanelId: t5Scene?.grafanaPanelId,
        tickerSummary: summarizeTicker(t3Scene?.tickerSamples),
        tickerSamples: t3Scene?.tickerSamples,
        beats: a.timeline.beats,
        audioPlacements: a.timeline.audioPlacements,
      };
    }),
  };

  fs.writeFileSync(cueLogPath, `${JSON.stringify(cueLog, null, 2)}\n`, 'utf8');

  const lines: string[] = [
    '# Demo Video Build Report',
    '',
    `- **Generated at:** ${cueLog.generatedAt}`,
    `- **Mode:** \`--${mode}\``,
    `- **Git Commit:** \`${git.commitSha}\` (${git.clean ? 'clean' : 'modified'})`,
    `- **Base URL:** ${baseUrl}`,
    `- **Preflight:** ${preflight ? (preflight.ok ? 'PASS' : `FAIL (${preflight.issues.join('; ')})`) : 'skipped'}`,
    `- **Postflight:** ${postflight ? (postflight.ok ? 'PASS' : `FAIL (${postflight.issues.join('; ')})`) : 'skipped'}`,
    '',
    '## Zahlen-Abgleich Checks',
    '',
    '| Beats | Phrase | Expected | Actual | Status |',
    '|---|---|---|---|---|',
    ...checkReport.numberChecks.map(
      (c) =>
        `| ${c.beatRefs.join(', ')} | ${c.spokenPhrase} | ${c.expected} | ${c.actual} | ${c.passed ? 'PASS' : 'FAIL'} |`,
    ),
    '',
  ];

  for (const a of artifacts) {
    const firstScene = a.timeline.scenes[0];
    const t3Scene = a.timeline.scenes.find((s) => s.tickerSamples && s.tickerSamples.length > 0);
    const t5Scene = a.timeline.scenes.find((s) => s.grafanaPanelId !== undefined);
    const ticker = summarizeTicker(t3Scene?.tickerSamples);
    const fp = a.assembly.ffprobe;
    const failedLayout = a.timeline.beats
      .filter((b) => b.layoutCheck && !b.layoutCheck.ok)
      .map((b) => `${b.beatId} (${b.layoutCheck?.warnings.join(', ')})`);

    lines.push(`## Video ${a.videoId} (${a.slug})`);
    lines.push('');
    lines.push(`- **File (burned subtitles):** \`${a.assembly.videoWithSubtitlesPath}\``);
    lines.push(`- **File (no subtitles):** \`${a.assembly.videoWithoutSubtitlesPath}\``);
    lines.push(`- **SRT:** \`${a.assembly.srtPath}\``);
    lines.push(
      `- **Browser capture (native, no upscaling):** 1280×640 @ 1.5x → ${firstScene?.nativeWidth ?? 1920}×${firstScene?.nativeHeight ?? 960} (+ 120 px Navy band → ${a.assembly.width}×${a.assembly.height})`,
    );
    lines.push(
      `- **ffprobe:** ${fp.videoCodec} (${fp.videoProfile}), ${fp.pixFmt}, range=${fp.colorRange}, ${fp.width}×${fp.height}, ${fp.fps} fps, audio=${fp.audioCodec} ${fp.audioSampleRate} Hz, duration=${a.assembly.durationSec.toFixed(2)} s (limit ${a.maxDurationSec.toFixed(1)} s)`,
    );
    lines.push(
      `- **Loudness:** ${a.assembly.loudnessMeasuredLufs.toFixed(2)} LUFS, True Peak ${a.assembly.loudnessMeasuredTp.toFixed(2)} dBTP`,
    );
    lines.push(
      `- **Longest content freeze (freezedetect n=0.0008):** ${a.assembly.maxFreezeSec.toFixed(2)} s (compressed timelapse: ${a.timeline.totalCompressedTimeSec.toFixed(2)} s)`,
    );
    lines.push(
      `- **Budget adjustments:** ${a.adjustments.length > 0 ? a.adjustments.join('; ') : `none (within ${a.maxDurationSec.toFixed(1)} s limit)`}`,
    );
    lines.push(
      `- **Layout checks:** ${failedLayout.length === 0 ? 'all beats PASS' : `WARNINGS: ${failedLayout.join('; ')}`}`,
    );
    if (ticker) {
      lines.push(
        `- **T3 Request Ticker:** ${ticker.totalSamples} requests, ${ticker.ok200Count}/${ticker.totalSamples} HTTP 200, min=${ticker.minLatencyMs} ms, max=${ticker.maxLatencyMs} ms, states=[${ticker.deploymentsSeen.join(' -> ')}]`,
      );
    }
    if (t5Scene?.grafanaPanelId !== undefined) {
      lines.push(
        `- **Chosen Grafana panel:** \`viewPanel=${t5Scene.grafanaPanelId}\` (Erreichbarkeit je Prozess)`,
      );
    }
    lines.push('');
    lines.push(
      '| Beat | Scene | Out Start (s) | Speech Start (s) | Speech End (s) | Audio (s) | Pause (s) | Total (s) |',
    );
    lines.push('|---|---|---:|---:|---:|---:|---:|---:|');
    for (const b of a.timeline.beats) {
      lines.push(
        `| ${b.beatId} | ${b.sceneId} | ${b.outStartSec.toFixed(2)} | ${b.outSpeechStartSec.toFixed(2)} | ${b.outSpeechEndSec.toFixed(2)} | ${b.audioDurationSec.toFixed(2)} | ${b.pauseAfterSec.toFixed(2)} | ${b.outDurationSec.toFixed(2)} |`,
      );
    }
    lines.push('');
  }

  fs.writeFileSync(reportPath, `${lines.join('\n')}\n`, 'utf8');
  return { cueLogPath, reportPath };
}
