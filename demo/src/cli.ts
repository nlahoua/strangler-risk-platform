import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  DEMO_CONFIG,
  type DemoRunMode,
  getMaxDurationForVideo,
  isPlaceholderAuthorValue,
  normalizeBaseUrl,
  type TtsProviderName,
} from '../config.js';
import { enforceDurationBudget } from './assemble/budget.js';
import { assembleVideo } from './assemble/ffmpeg.js';
import { type GitStateInfo, writeOutputsReport, type VideoBuildArtifact } from './assemble/report.js';
import { type FlightCheckResult, runPreflight } from './live/preflight.js';
import { registerSignalRecovery, restorePartnerComplianceAndVerify } from './live/recovery.js';
import { probeStackLocators, recordVideoScenes } from './record/runner.js';
import { checkScript } from './script/check.js';
import { parseScriptFile, type VideoSpec } from './script/parse.js';
import { getImplementedBeatIds } from './scenes/index.js';
import { synthesizeVideoAudio, type VideoTtsSummary } from './tts/index.js';
import { execCommand } from './util/exec.js';

type VideoTarget = 'gf' | 'technik' | 'alle';

interface CliOptions {
  video: VideoTarget;
  tts?: TtsProviderName;
  mode: DemoRunMode;
  noLive: boolean;
  baseUrl: string;
  checkOnly: boolean;
  ttsOnly: boolean;
  scriptOnly: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let video: VideoTarget = 'alle';
  let tts: TtsProviderName | undefined;
  let mode: DemoRunMode = 'draft';
  let noLive = process.env.npm_config_ohne_live === 'true';
  let baseUrl = normalizeBaseUrl(process.env.npm_config_base_url || DEMO_CONFIG.baseUrl);
  let checkOnly = false;
  let ttsOnly = false;
  let scriptOnly = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check-only') {
      checkOnly = true;
    } else if (arg === '--tts-only') {
      ttsOnly = true;
    } else if (arg === '--script-only') {
      scriptOnly = true;
    } else if (arg === '--draft') {
      mode = 'draft';
    } else if (arg === '--final') {
      mode = 'final';
    } else if (arg === '--ohne-live') {
      noLive = true;
    } else if (arg === '--video' && argv[i + 1]) {
      const v = argv[++i];
      if (v !== 'gf' && v !== 'technik' && v !== 'alle') {
        throw new Error(`Invalid --video value "${v}". Expected gf | technik | alle.`);
      }
      video = v;
    } else if (arg.startsWith('--video=')) {
      const v = arg.slice('--video='.length);
      if (v !== 'gf' && v !== 'technik' && v !== 'alle') {
        throw new Error(`Invalid --video value "${v}". Expected gf | technik | alle.`);
      }
      video = v;
    } else if (arg === '--tts' && argv[i + 1]) {
      const t = argv[++i];
      if (t !== 'piper' && t !== 'gemini' && t !== 'recorded') {
        throw new Error(`Invalid --tts value "${t}". Expected piper | gemini | recorded.`);
      }
      tts = t;
    } else if (arg.startsWith('--tts=')) {
      const t = arg.slice('--tts='.length);
      if (t !== 'piper' && t !== 'gemini' && t !== 'recorded') {
        throw new Error(`Invalid --tts value "${t}". Expected piper | gemini | recorded.`);
      }
      tts = t;
    } else if (arg === '--base-url' && argv[i + 1]) {
      baseUrl = normalizeBaseUrl(argv[++i]);
    } else if (arg.startsWith('--base-url=')) {
      baseUrl = normalizeBaseUrl(arg.slice('--base-url='.length));
    } else if (arg === 'gf' || arg === 'technik' || arg === 'alle') {
      video = arg;
    } else if (arg === 'piper' || arg === 'gemini' || arg === 'recorded') {
      tts = arg;
    } else if (arg === 'draft' || arg === 'final') {
      mode = arg;
    } else {
      throw new Error(`Unknown CLI argument: ${arg}`);
    }
  }

  return { video, tts, mode, noLive, baseUrl, checkOnly, ttsOnly, scriptOnly };
}

function selectVideos(allVideos: VideoSpec[], target: VideoTarget): VideoSpec[] {
  if (target === 'alle') return allVideos;
  const selected = allVideos.filter((v) => v.slug === target);
  if (selected.length === 0) {
    throw new Error(`No video found for target "${target}"`);
  }
  return selected;
}

async function inspectGitState(repoRoot: string): Promise<GitStateInfo> {
  const shaRes = await execCommand('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: repoRoot,
    allowNonZero: true,
  });
  const stRes = await execCommand('git', ['status', '--porcelain'], {
    cwd: repoRoot,
    allowNonZero: true,
  });
  return {
    commitSha: shaRes.exitCode === 0 ? shaRes.stdout.trim() : 'unknown',
    clean: stRes.exitCode === 0 && stRes.stdout.trim().length === 0,
  };
}

function printRecordingSheet(videos: VideoSpec[]): void {
  console.log('# Sprechvorlage für Provider "recorded" (demo/voice/<Beat>.wav)\n');
  for (const v of videos) {
    console.log(`## Video ${v.id} · ${v.audience}`);
    console.log('| Beat | Szene | Richtwert | Datei | Sprechertext |');
    console.log('|---|---|---:|---|---|');
    for (const s of v.scenes) {
      for (const b of s.beats) {
        if (!b.speech) continue;
        console.log(
          `| ${b.id} | ${s.id} · ${s.title} | ${s.targetDurationSec} s (Szene) | \`demo/voice/${b.id}.wav\` | ${b.speech} |`,
        );
      }
    }
    console.log('');
  }
}

function printFlightSummary(label: string, res: FlightCheckResult): void {
  const status = res.ok ? 'PASS' : 'FAIL';
  console.log(
    `[${label}] ${status} | containers: ${res.runningContainers}/${res.expectedContainers} | ` +
      `services: ${res.servicesReady}/10 | DBs UP: ${res.databasesUp}/10 | ` +
      `ki-auditor: ${res.kiAuditorOk ? '200' : 'FAIL'} | grafana: ${res.grafanaOk ? '200' : 'FAIL'}`,
  );
  for (const issue of res.issues) {
    console.error(`  - ${issue}`);
  }
}

function printTtsSummary(summary: VideoTtsSummary): void {
  const limit = getMaxDurationForVideo(DEMO_CONFIG, summary.videoId);
  console.log(`\n[tts] Video ${summary.videoId} (${summary.slug}):`);
  for (const b of summary.beats) {
    const cacheTag = b.cacheHit ? 'CACHE' : 'SYNTH';
    console.log(
      `  - ${b.beatId} [${cacheTag}] ${b.durationSec.toFixed(2)}s | "${b.originalText}" -> "${b.spokenText}" (${b.outWavPath})`,
    );
  }
  console.log(
    `  Total speech: ${summary.speechDurationSec.toFixed(2)}s + pauses ${summary.pausesDurationSec.toFixed(2)}s + silent beats/holds ${summary.silentBeatsDurationSec.toFixed(2)}s => projected: ${summary.projectedTotalSec.toFixed(2)}s (limit ${limit.toFixed(1)}s)`,
  );
  if (summary.exceedsMaxDuration) {
    console.warn(
      `[tts] WARNING: Video ${summary.videoId} projected duration (${summary.projectedTotalSec.toFixed(2)}s) exceeds ${limit.toFixed(1)}s!`,
    );
  }
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const script = parseScriptFile(DEMO_CONFIG.scriptPath);
  const implementedIds = getImplementedBeatIds();

  if (opts.scriptOnly) {
    printRecordingSheet(selectVideos(script.videos, opts.video));
    return;
  }

  if (opts.ttsOnly) {
    const check = await checkScript(script, {
      repoRoot: DEMO_CONFIG.repoRoot,
      pronunciationPath: DEMO_CONFIG.pronunciationPath,
      implementedBeatIds: implementedIds,
      checkLive: false,
      defaultPauseSec: DEMO_CONFIG.defaultPauseSec,
    });
    console.log(
      `[check] Script, word list & Zahlen-Abgleich (offline) OK (${check.numberChecks.length} checks).`,
    );
    for (const est of check.estimates) {
      console.log(
        `[estimate] Video ${est.videoId}: ${est.syllables} syllables | ` +
          `${est.estimatedSecAt5Syl.toFixed(1)}-${est.estimatedSecAt45Syl.toFixed(1)}s (limit ${getMaxDurationForVideo(DEMO_CONFIG, est.videoId).toFixed(1)}s)`,
      );
    }

    const targets = selectVideos(script.videos, opts.video);
    for (const video of targets) {
      const summary = await synthesizeVideoAudio(video, DEMO_CONFIG, opts.tts);
      printTtsSummary(summary);
    }
    return;
  }

  const git = await inspectGitState(DEMO_CONFIG.repoRoot);

  if (opts.mode === 'final') {
    if (!git.clean) {
      throw new Error(
        'Refusing --final run on dirty Git working tree. Commit or clean working tree first.',
      );
    }
    // The end card always names the author; a contact line is optional
    if (isPlaceholderAuthorValue(DEMO_CONFIG.author.name)) {
      throw new Error('DEMO_AUTHOR_NAME must be configured in demo/.env for --final mode.');
    }
  }

  // Run full parse + check against live stack
  const check = await checkScript(script, {
    repoRoot: DEMO_CONFIG.repoRoot,
    pronunciationPath: DEMO_CONFIG.pronunciationPath,
    implementedBeatIds: implementedIds,
    baseUrl: opts.baseUrl,
    checkLive: true,
    defaultPauseSec: DEMO_CONFIG.defaultPauseSec,
  });
  console.log(
    `[check] Script, beat mapping, word list, pronunciation & Zahlen-Abgleich OK (${check.numberChecks.length} checks).`,
  );
  for (const est of check.estimates) {
    console.log(
      `[estimate] Video ${est.videoId}: ${est.syllables} syllables | ` +
        `${est.estimatedSecAt5Syl.toFixed(1)}-${est.estimatedSecAt45Syl.toFixed(1)}s`,
    );
  }

  if (opts.checkOnly) {
    const preflight = await runPreflight(DEMO_CONFIG.repoRoot, opts.baseUrl);
    printFlightSummary('preflight', preflight);
    if (!preflight.ok) {
      throw new Error('Preflight check failed. Fix the reported stack issues and retry.');
    }

    const probeResults = await probeStackLocators(script, DEMO_CONFIG, opts.baseUrl);
    console.log('\n[probe] Locator probes:');
    let failed = 0;
    for (const r of probeResults) {
      console.log(`  - ${r.beatId} (${r.target}): ${r.ok ? 'PASS' : 'FAIL'} - ${r.details}`);
      if (!r.ok) failed += 1;
    }
    if (failed > 0) {
      throw new Error(`${failed} locator probe(s) failed against ${opts.baseUrl}`);
    }
    console.log('\n[demo:check] All checks passed.');
    return;
  }

  // Full build: Preflight -> TTS -> Record -> Assemble -> Postflight
  console.log(`[demo] Starting build in --${opts.mode} mode (git ${git.commitSha}, ${git.clean ? 'clean' : 'modified'})`);
  const preflight = await runPreflight(DEMO_CONFIG.repoRoot, opts.baseUrl);
  printFlightSummary('preflight', preflight);
  if (!preflight.ok) {
    throw new Error('Preflight check failed. Aborting recording.');
  }

  const removeSignals = registerSignalRecovery(DEMO_CONFIG.repoRoot, opts.baseUrl);
  const targets = selectVideos(script.videos, opts.video);
  const artifacts: VideoBuildArtifact[] = [];

  try {
    for (const video of targets) {
      const ttsSummary = await synthesizeVideoAudio(video, DEMO_CONFIG, opts.tts);
      printTtsSummary(ttsSummary);

      const recordedScenes = await recordVideoScenes(video, ttsSummary, DEMO_CONFIG, {
        baseUrl: opts.baseUrl,
        noLive: opts.noLive,
        mode: opts.mode,
      });

      const audioByBeat = new Map(ttsSummary.beats.map((b) => [b.beatId, b]));
      const budget = enforceDurationBudget(
        video.id,
        video.slug,
        recordedScenes,
        audioByBeat,
        DEMO_CONFIG,
      );

      if (budget.adjustments.length > 0) {
        console.log(
          `[budget] Applied adjustments for Video ${video.id}: ${budget.adjustments.join('; ')}`,
        );
      }

      const assembly = await assembleVideo(
        budget.timeline,
        video.outputFilename,
        DEMO_CONFIG,
        budget.maxDurationSec,
        opts.mode,
      );
      fs.rmSync(path.join(DEMO_CONFIG.cacheDir, 'recordings', video.slug), {
        recursive: true,
        force: true,
      });
      fs.rmSync(path.join(DEMO_CONFIG.cacheDir, 'assemble', video.slug), {
        recursive: true,
        force: true,
      });
      artifacts.push({
        videoId: video.id,
        slug: video.slug,
        maxDurationSec: budget.maxDurationSec,
        timeline: budget.timeline,
        adjustments: budget.adjustments,
        assembly,
      });
    }
  } finally {
    removeSignals();
  }

  const postflight = await restorePartnerComplianceAndVerify(DEMO_CONFIG.repoRoot, opts.baseUrl);
  printFlightSummary('postflight', postflight);
  if (!postflight.ok) {
    throw new Error('Postflight check failed after recording!');
  }

  const { cueLogPath, reportPath } = writeOutputsReport(
    DEMO_CONFIG.outDir,
    opts.baseUrl,
    opts.mode,
    git,
    check,
    preflight,
    postflight,
    artifacts,
  );

  console.log('\n=== Demo Build Summary ===');
  for (const a of artifacts) {
    console.log(`\nVideo ${a.videoId} (${a.slug}):`);
    console.log(`  - MP4 (with subtitles):    ${a.assembly.videoWithSubtitlesPath}`);
    console.log(`  - MP4 (without subtitles): ${a.assembly.videoWithoutSubtitlesPath}`);
    console.log(`  - SRT:                     ${a.assembly.srtPath}`);
    console.log(
      `  - Duration:                ${a.assembly.durationSec.toFixed(2)}s / limit ${a.maxDurationSec.toFixed(1)}s (timelapse saved: ${a.timeline.totalCompressedTimeSec.toFixed(2)}s)`,
    );
    console.log(
      `  - Stream:                  ${a.assembly.ffprobe.width}x${a.assembly.ffprobe.height} @ ${a.assembly.ffprobe.fps} fps | ${a.assembly.ffprobe.pixFmt} (${a.assembly.ffprobe.colorRange})`,
    );
    console.log(
      `  - Loudness / Max freeze:   ${a.assembly.loudnessMeasuredLufs.toFixed(2)} LUFS (${a.assembly.loudnessMeasuredTp.toFixed(2)} dBTP) | max freeze ${a.assembly.maxFreezeSec.toFixed(2)}s`,
    );
  }
  console.log(`\nReport:  ${reportPath}`);
  console.log(`Cue-Log: ${cueLogPath}`);
  console.log(`Preflight:  ${preflight.ok ? 'GREEN' : 'RED'}`);
  console.log(`Postflight: ${postflight.ok ? 'GREEN' : 'RED'}`);
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint || process.argv[1]?.endsWith('cli.ts')) {
  main().catch((err: unknown) => {
    console.error('\n[error]', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
