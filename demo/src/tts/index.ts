import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type DemoConfig, type TtsProviderName, getMaxDurationForVideo } from '../../config.js';
import type { VideoSpec } from '../script/parse.js';
import { probeDurationSec } from '../util/exec.js';
import { GeminiTtsProvider } from './gemini.js';
import { PiperTtsProvider } from './piper.js';
import { applyPronunciation, loadPronunciationLexicon } from './pronunciation.js';
import { RecordedTtsProvider } from './recorded.js';
import type { SynthesizedBeatAudio, TtsProvider, VideoTtsSummary } from './types.js';

export type { SynthesizedBeatAudio, TtsProvider, VideoTtsSummary } from './types.js';

export function createTtsProvider(name: TtsProviderName, config: DemoConfig): TtsProvider {
  if (name === 'gemini') {
    return new GeminiTtsProvider(config.geminiVoice);
  }
  if (name === 'recorded') {
    return new RecordedTtsProvider(config.voiceDir);
  }
  return new PiperTtsProvider(config.piperVoice);
}

export function computeTtsCacheKey(input: {
  text: string;
  spokenText: string;
  provider: TtsProviderName;
  voice: string;
  lexicon: Record<string, string>;
}): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ ...input, pipelineVersion: 'v2-prosody' }))
    .digest('hex');
}

function estimateSilentBeatsDuration(video: VideoSpec): number {
  let total = 0;
  for (const scene of video.scenes) {
    for (const beat of scene.beats) {
      if (beat.speech !== null) {
        if (beat.id === 'T6.1') {
          total += 1.5;
        }
        continue;
      }
      const match = beat.visualAndAction.match(/(\d+(?:[.,]\d+)?)\s*s\b/);
      if (match) {
        total += Number(match[1].replace(',', '.'));
      } else if (beat.id === 'T3.2') {
        total += 2.5;
      } else if (beat.id === 'T4.2') {
        total += 2.0;
      }
    }
  }
  return total;
}

export async function synthesizeVideoAudio(
  video: VideoSpec,
  config: DemoConfig,
  providerOverride?: TtsProviderName,
): Promise<VideoTtsSummary> {
  const providerName = providerOverride ?? config.ttsProvider;
  const provider = createTtsProvider(providerName, config);
  const voice = provider.defaultVoice;
  const lexicon = loadPronunciationLexicon(config.pronunciationPath);

  const ttsCacheDir = path.join(config.cacheDir, 'tts');
  const ttsOutDir = path.join(config.outDir, 'tts');
  fs.mkdirSync(ttsCacheDir, { recursive: true });
  fs.mkdirSync(ttsOutDir, { recursive: true });

  const beats: SynthesizedBeatAudio[] = [];
  let speechDurationSec = 0;

  for (const scene of video.scenes) {
    for (const beat of scene.beats) {
      if (!beat.speech) {
        continue;
      }
      const spokenText = applyPronunciation(beat.speech, lexicon);
      const cacheKey = computeTtsCacheKey({
        text: beat.speech,
        spokenText,
        provider: provider.name,
        voice,
        lexicon,
      });
      const cacheWavPath = path.join(ttsCacheDir, `${beat.id}-${cacheKey.slice(0, 16)}.wav`);
      const outWavPath = path.join(ttsOutDir, `${beat.id}.wav`);

      let cacheHit = false;
      if (fs.existsSync(cacheWavPath) && fs.statSync(cacheWavPath).size > 44) {
        cacheHit = true;
      } else {
        await provider.synthesize({
          beatId: beat.id,
          spokenText,
          outputWavPath: cacheWavPath,
          voice,
          cacheDir: config.cacheDir,
        });
      }

      fs.copyFileSync(cacheWavPath, outWavPath);
      const durationSec = await probeDurationSec(cacheWavPath);
      speechDurationSec += durationSec;

      beats.push({
        beatId: beat.id,
        videoId: video.id,
        sceneId: scene.id,
        originalText: beat.speech,
        spokenText,
        provider: provider.name,
        voice,
        cacheKey,
        cacheHit,
        cacheWavPath,
        outWavPath,
        durationSec,
      });
    }
  }

  const pausesDurationSec = beats.length * config.defaultPauseSec;
  const silentBeatsDurationSec = estimateSilentBeatsDuration(video);
  const projectedTotalSec = Number(
    (speechDurationSec + pausesDurationSec + silentBeatsDurationSec).toFixed(2),
  );

  const maxDurationSec = getMaxDurationForVideo(config, video.id);
  return {
    videoId: video.id,
    slug: video.slug,
    beats,
    speechDurationSec: Number(speechDurationSec.toFixed(2)),
    pausesDurationSec: Number(pausesDurationSec.toFixed(2)),
    silentBeatsDurationSec: Number(silentBeatsDurationSec.toFixed(2)),
    projectedTotalSec,
    exceedsMaxDuration: projectedTotalSec > maxDurationSec,
  };
}
