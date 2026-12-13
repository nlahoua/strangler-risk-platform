import fs from 'node:fs';
import path from 'node:path';
import type { DemoConfig, DemoRunMode } from '../../config.js';
import { execCommand, probeDurationSec } from '../util/exec.js';
import {
  buildAssContent,
  buildChapterAssContent,
  type ChapterBandCue,
  writeAssFile,
} from './ass.js';
import { buildSubtitleCues, writeSrtFile } from './srt.js';
import type { SceneSegmentPlan, VideoTimelinePlan } from './timeline.js';

export interface FreezeInterval {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface FfprobeSummary {
  videoCodec: string;
  videoProfile: string;
  pixFmt: string;
  colorRange: string;
  width: number;
  height: number;
  fps: number;
  audioCodec: string;
  audioSampleRate: number;
  durationSec: number;
}

export interface AssemblyOutput {
  videoWithSubtitlesPath: string;
  videoWithoutSubtitlesPath: string;
  srtPath: string;
  assPath: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  loudnessMeasuredLufs: number;
  loudnessMeasuredTp: number;
  maxFreezeSec: number;
  freezeIntervals: FreezeInterval[];
  ffprobe: FfprobeSummary;
}

function escapeFilterValue(value: string): string {
  return value
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

function findDrawtextFont(config: DemoConfig): string | null {
  const bundled = path.join(config.fontsDir, 'Inter-Regular.ttf');
  if (fs.existsSync(bundled)) {
    return bundled;
  }
  const candidates =
    process.platform === 'win32'
      ? ['C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf']
      : [
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
          '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
        ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

function buildSegmentVideoFilter(
  seg: SceneSegmentPlan,
  inLabel: string,
  outLabel: string,
  fps: number,
  fontPath: string | null,
): string {
  const start = seg.rawStartSec.toFixed(4);
  const end = seg.rawEndSec.toFixed(4);
  const targetDur = Math.max(0.033, seg.outEndSec - seg.outStartSec);
  const actualRate = (seg.rawEndSec - seg.rawStartSec) / targetDur;

  const filters: string[] = [
    `trim=start=${start}:end=${end}`,
    `setpts=(PTS-STARTPTS)/${actualRate.toFixed(6)}`,
    `fps=${fps}`,
    'settb=AVTB',
  ];

  if (seg.kind === 'timelapse' && seg.badgeText) {
    const fontOpt = fontPath ? `fontfile='${escapeFilterValue(fontPath)}':` : '';
    const escapedText = escapeFilterValue(seg.badgeText);
    // Position at top-center of browser canvas so it clears sidebar, top-right ticker, and bottom cmd card
    filters.push(
      `drawtext=${fontOpt}text='${escapedText}':x=(w-tw)/2:y=78:fontsize=24:fontcolor=white:box=1:boxcolor=0x0b1f3a@0.94:boxborderw=12`,
    );
  }

  return `[${inLabel}]${filters.join(',')}[${outLabel}]`;
}

async function renderVideoTrack(
  timeline: VideoTimelinePlan,
  outputVideoOnlyPath: string,
  config: DemoConfig,
): Promise<void> {
  const fontPath = findDrawtextFont(config);
  const inputArgs: string[] = [];
  const filterChains: string[] = [];
  const concatLabels: string[] = [];
  let segIndex = 0;

  for (let sIdx = 0; sIdx < timeline.scenes.length; sIdx++) {
    const scene = timeline.scenes[sIdx];
    inputArgs.push('-i', scene.rawVideoPath);

    for (const seg of scene.segments) {
      const label = `vseg${segIndex}`;
      filterChains.push(
        buildSegmentVideoFilter(seg, `${sIdx}:v`, label, config.fps, fontPath),
      );
      concatLabels.push(`[${label}]`);
      segIndex += 1;
    }
  }

  if (concatLabels.length === 0) {
    throw new Error('Cannot assemble video track: no segments in timeline');
  }

  filterChains.push(`${concatLabels.join('')}concat=n=${concatLabels.length}:v=1:a=0[vconcat]`);
  // Add fixed 120 px Navy subtitle band at bottom (1920x960 -> 1920x1080, TV-range yuv420p)
  filterChains.push(
    `[vconcat]pad=${config.width}:${config.height}:0:0:color=0x0b1f3a,scale=in_range=tv:out_range=tv,format=yuv420p[vout]`,
  );

  await execCommand(
    'ffmpeg',
    [
      '-y',
      ...inputArgs,
      '-filter_complex',
      filterChains.join(';'),
      '-map',
      '[vout]',
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-pix_fmt',
      'yuv420p',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      '-crf',
      '16',
      '-preset',
      'medium',
      '-r',
      String(config.fps),
      '-fps_mode',
      'cfr',
      '-an',
      outputVideoOnlyPath,
    ],
    { timeoutMs: 180_000 },
  );
}

interface LoudnormMeasurement {
  input_i: string;
  input_tp: string;
  input_lra: string;
  input_thresh: string;
  target_offset: string;
}

async function renderNormalizedAudioTrack(
  timeline: VideoTimelinePlan,
  outputAudioWavPath: string,
): Promise<{ lufs: number; truePeak: number }> {
  const totalSec = Math.max(0.5, timeline.totalDurationSec);
  const rawMixedWav = `${outputAudioWavPath}.mixed.wav`;

  try {
    if (timeline.audioPlacements.length === 0) {
      await execCommand('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `anullsrc=r=48000:cl=mono:d=${totalSec.toFixed(4)}`,
        '-c:a',
        'pcm_s16le',
        outputAudioWavPath,
      ]);
      return { lufs: -70, truePeak: -70 };
    }

    const inputArgs: string[] = [
      '-f',
      'lavfi',
      '-i',
      `anullsrc=r=48000:cl=mono:d=${totalSec.toFixed(4)}`,
    ];
    const filterParts: string[] = [
      '[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono[base]',
    ];
    const mixInputs: string[] = ['[base]'];

    for (let i = 0; i < timeline.audioPlacements.length; i++) {
      const clip = timeline.audioPlacements[i];
      inputArgs.push('-i', clip.wavPath);
      const inIdx = i + 1;
      const delayMs = Math.max(0, Math.round(clip.startSec * 1000));
      const chain: string[] = ['aresample=48000', 'aformat=sample_fmts=fltp:channel_layouts=mono'];
      if (Math.abs(clip.tempoFactor - 1.0) > 0.0005) {
        chain.push(`atempo=${clip.tempoFactor.toFixed(4)}`);
      }
      if (delayMs > 0) {
        chain.push(`adelay=${delayMs}|${delayMs}`);
      }
      filterParts.push(`[${inIdx}:a]${chain.join(',')}[a${i}]`);
      mixInputs.push(`[a${i}]`);
    }

    filterParts.push(
      `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0[mixed]`,
      '[mixed]acompressor=threshold=-20dB:ratio=2.2:attack=15:release=140:makeup=2,alimiter=limit=-1.5dB[mastered]',
    );

    await execCommand('ffmpeg', [
      '-y',
      ...inputArgs,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[mastered]',
      '-t',
      totalSec.toFixed(4),
      '-ar',
      '48000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      rawMixedWav,
    ]);

    const pass1 = await execCommand('ffmpeg', [
      '-y',
      '-i',
      rawMixedWav,
      '-af',
      'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json',
      '-f',
      'null',
      '-',
    ]);

    const jsonMatch = pass1.stderr.match(/\{[\s\S]*"input_i"[\s\S]*\}/);
    if (!jsonMatch) {
      await execCommand('ffmpeg', [
        '-y',
        '-i',
        rawMixedWav,
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        '-ar',
        '48000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outputAudioWavPath,
      ]);
      return { lufs: -16.0, truePeak: -1.5 };
    }

    const measured = JSON.parse(jsonMatch[0]) as LoudnormMeasurement;

    const pass2Filter =
      `loudnorm=I=-16:TP=-1.5:LRA=11:linear=true:` +
      `measured_I=${measured.input_i}:measured_TP=${measured.input_tp}:` +
      `measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}:` +
      `offset=${measured.target_offset}:print_format=json`;

    const pass2 = await execCommand('ffmpeg', [
      '-y',
      '-i',
      rawMixedWav,
      '-af',
      pass2Filter,
      '-ar',
      '48000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      outputAudioWavPath,
    ]);

    let finalLufs = -16.0;
    let finalTp = -1.5;
    const jsonMatch2 = pass2.stderr.match(/\{[\s\S]*"output_i"[\s\S]*\}/);
    if (jsonMatch2) {
      const outM = JSON.parse(jsonMatch2[0]) as { output_i?: string; output_tp?: string };
      if (outM.output_i && Number.isFinite(Number(outM.output_i))) {
        finalLufs = Number(outM.output_i);
      }
      if (outM.output_tp && Number.isFinite(Number(outM.output_tp))) {
        finalTp = Number(outM.output_tp);
      }
    }

    return { lufs: finalLufs, truePeak: finalTp };
  } finally {
    fs.rmSync(rawMixedWav, { force: true });
  }
}

export function parseFreezedetectStderr(
  stderr: string,
  endcardStartSec: number,
): { maxContentFreezeSec: number; intervals: FreezeInterval[] } {
  const intervals: FreezeInterval[] = [];
  let currentStart: number | null = null;

  for (const line of stderr.split(/\r?\n/)) {
    const startMatch = line.match(/freeze_start:\s*([0-9.]+)/);
    if (startMatch) {
      currentStart = Number(startMatch[1]);
      continue;
    }
    const endMatch = line.match(/freeze_end:\s*([0-9.]+)/);
    if (endMatch && currentStart !== null) {
      const endSec = Number(endMatch[1]);
      intervals.push({
        startSec: currentStart,
        endSec,
        durationSec: Number((endSec - currentStart).toFixed(3)),
      });
      currentStart = null;
    }
  }

  let maxContentFreezeSec = 0;
  for (const iv of intervals) {
    // Only count freeze overlap strictly before the endcard begins
    if (iv.startSec >= endcardStartSec - 0.1) {
      continue;
    }
    const overlapEnd = Math.min(iv.endSec, endcardStartSec);
    const contentDur = Math.max(0, overlapEnd - iv.startSec);
    if (contentDur > maxContentFreezeSec) {
      maxContentFreezeSec = contentDur;
    }
  }

  return {
    maxContentFreezeSec: Number(maxContentFreezeSec.toFixed(2)),
    intervals,
  };
}

async function detectFreezes(
  videoPath: string,
  endcardStartSec: number,
): Promise<{ maxContentFreezeSec: number; intervals: FreezeInterval[] }> {
  const res = await execCommand('ffmpeg', [
    '-y',
    '-i',
    videoPath,
    '-vf',
    'freezedetect=n=0.0008:d=0.5',
    '-f',
    'null',
    '-',
  ]);
  return parseFreezedetectStderr(res.stderr, endcardStartSec);
}

async function verifyFinalVideoSpec(
  filePath: string,
  expectedWidth: number,
  expectedHeight: number,
  expectedFps: number,
  maxDurationSec: number,
): Promise<FfprobeSummary> {
  const res = await execCommand('ffprobe', [
    '-v',
    'error',
    '-show_streams',
    '-show_format',
    '-of',
    'json',
    filePath,
  ]);
  const data = JSON.parse(res.stdout) as {
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      profile?: string;
      pix_fmt?: string;
      color_range?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      sample_rate?: string;
    }>;
    format?: { duration?: string };
  };

  const vStream = data.streams?.find((s) => s.codec_type === 'video');
  const aStream = data.streams?.find((s) => s.codec_type === 'audio');
  if (!vStream || vStream.codec_name !== 'h264') {
    throw new Error(`Expected H.264 video stream in ${filePath}`);
  }
  if (vStream.pix_fmt !== 'yuv420p') {
    throw new Error(`Expected yuv420p pixel format in ${filePath}, got ${vStream.pix_fmt}`);
  }
  if (vStream.color_range && vStream.color_range !== 'tv') {
    throw new Error(`Expected TV color_range in ${filePath}, got ${vStream.color_range}`);
  }
  if (!aStream || aStream.codec_name !== 'aac') {
    throw new Error(`Expected AAC audio stream in ${filePath}`);
  }
  if (vStream.width !== expectedWidth || vStream.height !== expectedHeight) {
    throw new Error(
      `Expected ${expectedWidth}x${expectedHeight} in ${filePath}, got ${vStream.width}x${vStream.height}`,
    );
  }
  const [num, den] = (vStream.r_frame_rate ?? '30/1').split('/').map(Number);
  const fps = den ? num / den : num;
  if (Math.abs(fps - expectedFps) > 0.1) {
    throw new Error(`Expected ${expectedFps} fps in ${filePath}, got ${fps}`);
  }
  const durationSec = Number(data.format?.duration ?? (await probeDurationSec(filePath)));
  if (!Number.isFinite(durationSec) || durationSec > maxDurationSec + 0.05) {
    throw new Error(
      `Video ${filePath} duration ${durationSec.toFixed(2)}s exceeds ${maxDurationSec.toFixed(1)}s`,
    );
  }

  return {
    videoCodec: vStream.codec_name ?? 'h264',
    videoProfile: vStream.profile ?? 'High',
    pixFmt: vStream.pix_fmt,
    colorRange: vStream.color_range ?? 'tv',
    width: vStream.width,
    height: vStream.height,
    fps,
    audioCodec: aStream.codec_name ?? 'aac',
    audioSampleRate: Number(aStream.sample_rate ?? 48000),
    durationSec,
  };
}

export async function assembleVideo(
  timeline: VideoTimelinePlan,
  outputFilename: string,
  config: DemoConfig,
  maxDurationSec: number,
  mode: DemoRunMode,
): Promise<AssemblyOutput> {
  fs.mkdirSync(config.outDir, { recursive: true });

  const baseName = outputFilename.replace(/\.mp4$/i, '');
  const videoWithSubtitlesPath = path.join(config.outDir, `${baseName}.mp4`);
  const videoWithoutSubtitlesPath = path.join(config.outDir, `${baseName}-ohne-untertitel.mp4`);
  const srtPath = path.join(config.outDir, `${baseName}.srt`);

  const workDir = path.join(config.cacheDir, 'assemble', timeline.slug);
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });

  const videoOnlyPath = path.join(workDir, 'video-only.mp4');
  const audioWavPath = path.join(workDir, 'audio-norm.wav');
  const assPath = path.join(workDir, 'subtitles.ass');
  const chapterAssPath = path.join(workDir, 'chapters.ass');

  await renderVideoTrack(timeline, videoOnlyPath, config);
  const loudness = await renderNormalizedAudioTrack(timeline, audioWavPath);

  const cues = buildSubtitleCues(timeline.audioPlacements);
  writeSrtFile(srtPath, timeline.audioPlacements);

  const assOpts = {
    width: config.width,
    height: config.height,
    bandHeight: config.bandHeight,
    fontName: config.subtitleFontName,
    fontSize: 40,
  };
  writeAssFile(assPath, buildAssContent(cues, assOpts));

  const chapterCues: ChapterBandCue[] = timeline.scenes.map((s) => ({
    sceneId: s.sceneId,
    title: s.sceneTitle,
    startSec: s.outStartSec,
    endSec: s.outStartSec + s.outDurationSec,
  }));
  writeAssFile(chapterAssPath, buildChapterAssContent(chapterCues, assOpts));

  const fontsDirOpt = fs.existsSync(config.fontsDir)
    ? `:fontsdir='${escapeFilterValue(config.fontsDir)}'`
    : '';

  // 1) Render version without speech subtitles (chapter title in bottom 120 px Navy band)
  const chapterFilter = `ass='${escapeFilterValue(chapterAssPath)}'${fontsDirOpt},format=yuv420p`;
  await execCommand('ffmpeg', [
    '-y',
    '-i',
    videoOnlyPath,
    '-i',
    audioWavPath,
    '-vf',
    chapterFilter,
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-crf',
    '18',
    '-preset',
    'medium',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    '-shortest',
    videoWithoutSubtitlesPath,
  ]);

  // Run freezedetect on the no-subtitle track (Requirement 3.10)
  const lastEndcardBeat =
    timeline.beats.find((b) => b.beatId === 'T6.1' || b.beatId === 'G4.6') ??
    timeline.beats[timeline.beats.length - 1];
  const endcardStartSec = lastEndcardBeat ? lastEndcardBeat.outStartSec : timeline.totalDurationSec;
  const freezeInfo = await detectFreezes(videoWithoutSubtitlesPath, endcardStartSec);

  if (freezeInfo.maxContentFreezeSec > config.maxFreezeSec) {
    const msg = `[freeze] Video ${timeline.videoId} longest content freeze is ${freezeInfo.maxContentFreezeSec.toFixed(2)}s (> ${config.maxFreezeSec.toFixed(1)}s limit)`;
    if (mode === 'final') {
      throw new Error(msg);
    }
    console.warn(msg);
  }

  // 2) Render primary video with ASS white Inter 40px subtitles inside the bottom 120 px Navy band
  const subtitleFilter = `ass='${escapeFilterValue(assPath)}'${fontsDirOpt},format=yuv420p`;
  await execCommand('ffmpeg', [
    '-y',
    '-i',
    videoOnlyPath,
    '-i',
    audioWavPath,
    '-vf',
    subtitleFilter,
    '-c:v',
    'libx264',
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-crf',
    '18',
    '-preset',
    'medium',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    '-shortest',
    videoWithSubtitlesPath,
  ]);

  const verifiedWithSub = await verifyFinalVideoSpec(
    videoWithSubtitlesPath,
    config.width,
    config.height,
    config.fps,
    maxDurationSec,
  );
  await verifyFinalVideoSpec(
    videoWithoutSubtitlesPath,
    config.width,
    config.height,
    config.fps,
    maxDurationSec,
  );

  return {
    videoWithSubtitlesPath,
    videoWithoutSubtitlesPath,
    srtPath,
    assPath,
    durationSec: verifiedWithSub.durationSec,
    width: verifiedWithSub.width,
    height: verifiedWithSub.height,
    fps: verifiedWithSub.fps,
    loudnessMeasuredLufs: loudness.lufs,
    loudnessMeasuredTp: loudness.truePeak,
    maxFreezeSec: freezeInfo.maxContentFreezeSec,
    freezeIntervals: freezeInfo.intervals,
    ffprobe: verifiedWithSub,
  };
}
