import fs from 'node:fs';
import path from 'node:path';
import { execCommand } from '../util/exec.js';
import type { TtsProvider, TtsSynthesizeRequest } from './types.js';

interface GeminiInlineData {
  mimeType?: string;
  data?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: GeminiInlineData;
      }>;
    };
  }>;
  error?: { message?: string };
}

export class GeminiTtsProvider implements TtsProvider {
  public readonly name = 'gemini' as const;
  public readonly defaultVoice: string;

  constructor(defaultVoice = 'Kore') {
    this.defaultVoice = defaultVoice;
  }

  async synthesize(req: TtsSynthesizeRequest): Promise<void> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        'TTS_PROVIDER=gemini requires GEMINI_API_KEY in the environment or in demo/.env',
      );
    }

    const voice = req.voice || this.defaultVoice;
    const endpoint =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent';

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: `Lies den folgenden deutschen Satz ruhig, sachlich und klar betont vor:\n${req.spokenText}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voice,
              },
            },
          },
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini TTS API failed with HTTP ${response.status}: ${errText}`);
    }

    const payload = (await response.json()) as GeminiResponse;
    const inline = payload.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      throw new Error(
        `Gemini TTS response missing inlineData audio: ${payload.error?.message ?? JSON.stringify(payload)}`,
      );
    }

    fs.mkdirSync(path.dirname(req.outputWavPath), { recursive: true });
    const rawBuffer = Buffer.from(inline.data, 'base64');
    const mime = (inline.mimeType ?? 'audio/L16;codec=pcm;rate=24000').toLowerCase();
    const rateMatch = mime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? rateMatch[1] : '24000';

    const rawFile = `${req.outputWavPath}.raw`;
    fs.writeFileSync(rawFile, rawBuffer);

    try {
      const inputArgs = mime.includes('wav')
        ? ['-i', rawFile]
        : ['-f', 's16le', '-ar', sampleRate, '-ac', '1', '-i', rawFile];

      await execCommand('ffmpeg', [
        '-y',
        ...inputArgs,
        '-af',
        'silenceremove=start_periods=1:start_silence=0.03:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_silence=0.05:start_threshold=-45dB,areverse',
        '-ar',
        '48000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        req.outputWavPath,
      ]);
    } finally {
      fs.rmSync(rawFile, { force: true });
    }
  }
}
