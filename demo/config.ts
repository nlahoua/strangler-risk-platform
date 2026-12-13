import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Load key=value pairs from demo/.env into process.env without overwriting existing environment variables.
 */
export function loadDemoEnv(envPath = path.join(__dirname, '.env')): void {
  if (!fs.existsSync(envPath)) {
    return;
  }
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) {
      continue;
    }
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDemoEnv();

export type TtsProviderName = 'piper' | 'gemini' | 'recorded';
export type DemoRunMode = 'draft' | 'final';

export interface DemoConfig {
  repoRoot: string;
  demoRoot: string;
  scriptPath: string;
  pronunciationPath: string;
  fontsDir: string;
  subtitleFontName: string;
  voiceDir: string;
  outDir: string;
  cacheDir: string;
  baseUrl: string;
  width: number;
  height: number;
  browserWidth: number;
  browserHeight: number;
  bandHeight: number;
  cssViewportWidth: number;
  cssViewportHeight: number;
  deviceScaleFactor: number;
  fps: number;
  maxDurationSec: number;
  maxDurationByVideo: Record<'G' | 'T', number>;
  targetDurationByVideo: Record<'G' | 'T', number>;
  defaultPauseSec: number;
  minPauseSec: number;
  timelapseThresholdSec: number;
  maxTimelapseDurationSec: number;
  minTimelapseDurationSec: number;
  maxTempoFactor: number;
  maxFreezeSec: number;
  ttsProvider: TtsProviderName;
  piperVoice: string;
  geminiVoice: string;
  author: {
    name: string;
    contact: string;
  };
  footerDisclaimer: string;
}

function parseProvider(raw: string | undefined): TtsProviderName {
  if (raw === 'gemini' || raw === 'recorded') {
    return raw;
  }
  return 'piper';
}

export function normalizeBaseUrl(raw: string | undefined): string {
  const cleaned = (raw ?? 'http://127.0.0.1:5173').trim().replace(/\/+$/, '');
  return cleaned.replace(/^http:\/\/localhost(?=:|$)/i, 'http://127.0.0.1');
}

export function isPlaceholderAuthorValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.length === 0 || /^<.*>$/.test(trimmed);
}

export function getMaxDurationForVideo(config: DemoConfig, videoId: 'G' | 'T'): number {
  return config.maxDurationByVideo[videoId] ?? config.maxDurationSec;
}

export const DEMO_CONFIG: DemoConfig = {
  repoRoot: path.resolve(__dirname, '..'),
  demoRoot: __dirname,
  scriptPath: path.join(__dirname, 'DREHBUCH.md'),
  pronunciationPath: path.join(__dirname, 'aussprache.json'),
  fontsDir: path.join(__dirname, 'assets', 'fonts'),
  subtitleFontName: 'Inter',
  voiceDir: path.join(__dirname, 'voice'),
  outDir: path.join(__dirname, 'out'),
  cacheDir: path.join(__dirname, '.cache'),
  baseUrl: normalizeBaseUrl(process.env.DEMO_BASE_URL),
  width: 1920,
  height: 1080,
  browserWidth: 1920,
  browserHeight: 960,
  bandHeight: 120,
  cssViewportWidth: 1280,
  cssViewportHeight: 640,
  deviceScaleFactor: 1.5,
  fps: 30,
  maxDurationSec: 60.0,
  maxDurationByVideo: {
    T: 60.0,
    G: 60.0,
  },
  targetDurationByVideo: {
    T: 56.5,
    G: 52.0,
  },
  defaultPauseSec: 0.25,
  minPauseSec: 0.15,
  timelapseThresholdSec: 2.0,
  maxTimelapseDurationSec: 1.5,
  minTimelapseDurationSec: 1.0,
  maxTempoFactor: 1.08,
  maxFreezeSec: 3.0,
  ttsProvider: parseProvider(process.env.TTS_PROVIDER),
  piperVoice: process.env.PIPER_VOICE || 'de_DE-thorsten-high',
  geminiVoice: process.env.GEMINI_TTS_VOICE || 'Kore',
  author: {
    name: (process.env.DEMO_AUTHOR_NAME ?? '').trim(),
    contact: (process.env.DEMO_AUTHOR_CONTACT ?? '').trim(),
  },
  footerDisclaimer:
    'Unabhängige Open-Source-Referenzarchitektur (Enterprise Risk Platform). Alle Fachdaten, Unternehmen und Kennzahlen sind frei erfunden und rein synthetisch.',
};
