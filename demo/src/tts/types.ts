import type { TtsProviderName } from '../../config.js';

export interface TtsSynthesizeRequest {
  beatId: string;
  spokenText: string;
  outputWavPath: string;
  voice: string;
  cacheDir: string;
}

export interface TtsProvider {
  readonly name: TtsProviderName;
  readonly defaultVoice: string;
  synthesize(req: TtsSynthesizeRequest): Promise<void>;
}

export interface SynthesizedBeatAudio {
  beatId: string;
  videoId: 'G' | 'T';
  sceneId: string;
  originalText: string;
  spokenText: string;
  provider: TtsProviderName;
  voice: string;
  cacheKey: string;
  cacheHit: boolean;
  cacheWavPath: string;
  outWavPath: string;
  durationSec: number;
}

export interface VideoTtsSummary {
  videoId: 'G' | 'T';
  slug: 'gf' | 'technik';
  beats: SynthesizedBeatAudio[];
  speechDurationSec: number;
  pausesDurationSec: number;
  silentBeatsDurationSec: number;
  projectedTotalSec: number;
  exceedsMaxDuration: boolean;
}
