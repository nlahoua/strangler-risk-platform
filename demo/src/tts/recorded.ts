import fs from 'node:fs';
import path from 'node:path';
import { execCommand } from '../util/exec.js';
import type { TtsProvider, TtsSynthesizeRequest } from './types.js';

/**
 * TTS provider that reads pre-recorded human voice clips from demo/voice/<Beat>.wav
 * and normalizes them to 48 kHz mono PCM WAV.
 */
export class RecordedTtsProvider implements TtsProvider {
  public readonly name = 'recorded' as const;
  public readonly defaultVoice: string;
  private readonly voiceDir: string;

  constructor(voiceDir: string, defaultVoice = 'human') {
    this.voiceDir = voiceDir;
    this.defaultVoice = defaultVoice;
  }

  async synthesize(req: TtsSynthesizeRequest): Promise<void> {
    const sourceWav = path.join(this.voiceDir, `${req.beatId}.wav`);
    if (!fs.existsSync(sourceWav)) {
      throw new Error(
        `Missing recorded voice file for beat ${req.beatId}: expected ${sourceWav}. Run "npm run demo:script" to print the recording sheet.`,
      );
    }

    fs.mkdirSync(path.dirname(req.outputWavPath), { recursive: true });
    const af = [
      'silenceremove=start_periods=1:start_silence=0.05:start_threshold=-50dB',
      'areverse',
      'silenceremove=start_periods=1:start_silence=0.08:start_threshold=-50dB',
      'areverse',
      'afade=t=in:st=0:d=0.015',
    ].join(',');

    await execCommand('ffmpeg', [
      '-y',
      '-i',
      sourceWav,
      '-af',
      af,
      '-ar',
      '48000',
      '-ac',
      '1',
      '-c:a',
      'pcm_s16le',
      req.outputWavPath,
    ]);
  }
}
