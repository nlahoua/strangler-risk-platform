import fs from 'node:fs';
import path from 'node:path';
import { execCommand } from '../util/exec.js';
import { ensurePiperReady } from './setup-piper.js';
import type { TtsProvider, TtsSynthesizeRequest } from './types.js';

export class PiperTtsProvider implements TtsProvider {
  public readonly name = 'piper' as const;
  public readonly defaultVoice: string;

  constructor(defaultVoice = 'de_DE-thorsten-high') {
    this.defaultVoice = defaultVoice;
  }

  async synthesize(req: TtsSynthesizeRequest): Promise<void> {
    const voiceId = req.voice || this.defaultVoice;
    const assets = await ensurePiperReady(req.cacheDir, voiceId);

    fs.mkdirSync(path.dirname(req.outputWavPath), { recursive: true });
    const rawWavPath = `${req.outputWavPath}.raw.wav`;

    try {
      await execCommand(
        assets.binaryPath,
        [
          '--model',
          assets.modelPath,
          '--config',
          assets.configPath,
          '--output_file',
          rawWavPath,
          '--length_scale',
          '1.04',
          '--noise_scale',
          '0.52',
          '--noise_w',
          '0.55',
          '--sentence_silence',
          '0.35',
        ],
        {
          cwd: path.dirname(assets.binaryPath),
          stdin: `${req.spokenText}\n`,
          timeoutMs: 60_000,
        },
      );

      // Gentle silence trimming + broadcast voice warmth EQ + fade-in
      const af = [
        'silenceremove=start_periods=1:start_silence=0.06:start_threshold=-50dB',
        'areverse',
        'silenceremove=start_periods=1:start_silence=0.10:start_threshold=-50dB',
        'areverse',
        'highpass=f=75',
        'equalizer=f=165:t=q:w=1.2:g=1.5',
        'equalizer=f=3200:t=q:w=1.4:g=1.0',
        'equalizer=f=6800:t=q:w=2.0:g=-2.0',
        'afade=t=in:st=0:d=0.02',
      ].join(',');

      await execCommand('ffmpeg', [
        '-y',
        '-i',
        rawWavPath,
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
    } finally {
      fs.rmSync(rawWavPath, { force: true });
    }
  }
}
