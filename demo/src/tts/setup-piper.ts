import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { fileURLToPath } from 'node:url';
import { DEMO_CONFIG } from '../../config.js';
import { execCommand } from '../util/exec.js';

dns.setDefaultResultOrder('ipv4first');

export interface VoiceAssetSpec {
  id: string;
  onnxUrl: string;
  onnxSha256: string;
  configUrl: string;
  configSha256: string;
  license: string;
}

export const PIPER_VOICES: Record<string, VoiceAssetSpec> = {
  'de_DE-thorsten-high': {
    id: 'de_DE-thorsten-high',
    onnxUrl:
      'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx',
    onnxSha256: '9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1',
    configUrl:
      'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx.json',
    configSha256: '6de734444e4c3f9e33b7ebe2746dbc19b71e85f613e79c65acf623200b99a76a',
    license: 'CC0 (Thorsten-Voice)',
  },
};

export interface PiperSetupResult {
  binaryPath: string;
  modelPath: string;
  configPath: string;
  voiceId: string;
  license: string;
}

function sha256File(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toLowerCase();
}

async function downloadFile(url: string, targetPath: string): Promise<void> {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(300_000) });
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText}`);
  }
  const tmpPath = `${targetPath}.part`;
  await pipeline(
    Readable.fromWeb(response.body as unknown as NodeReadableStream),
    fs.createWriteStream(tmpPath),
  );
  fs.renameSync(tmpPath, targetPath);
}

async function ensureVerifiedFile(
  url: string,
  targetPath: string,
  expectedSha256: string,
  label: string,
): Promise<void> {
  if (fs.existsSync(targetPath)) {
    const actual = sha256File(targetPath);
    if (actual === expectedSha256.toLowerCase()) {
      return;
    }
    console.warn(`[tts/piper] Checksum mismatch for cached ${label}, re-downloading...`);
  }
  console.log(`[tts/piper] Downloading ${label}...`);
  await downloadFile(url, targetPath);
  const actual = sha256File(targetPath);
  if (actual !== expectedSha256.toLowerCase()) {
    fs.rmSync(targetPath, { force: true });
    throw new Error(
      `SHA-256 verification failed for ${label}: expected ${expectedSha256}, got ${actual}`,
    );
  }
  console.log(`[tts/piper] Verified ${label} (SHA-256 ${actual.slice(0, 12)}...)`);
}

function findExecutableRecursive(dir: string, filename: string): string | null {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = findExecutableRecursive(full, filename);
      if (nested) return nested;
    } else if (entry.isFile() && entry.name.toLowerCase() === filename.toLowerCase()) {
      return full;
    }
  }
  return null;
}

async function ensurePiperBinary(cacheDir: string): Promise<string> {
  const override = process.env.PIPER_BIN;
  if (override && fs.existsSync(override)) {
    return override;
  }

  const exeName = process.platform === 'win32' ? 'piper.exe' : 'piper';
  const piperDir = path.join(cacheDir, 'piper');
  const existing = findExecutableRecursive(piperDir, exeName);
  if (existing) {
    return existing;
  }

  let archiveUrl: string;
  let archiveName: string;
  if (process.platform === 'win32') {
    archiveUrl =
      'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip';
    archiveName = 'piper_windows_amd64.zip';
  } else if (process.platform === 'linux' && process.arch === 'x64') {
    archiveUrl =
      'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz';
    archiveName = 'piper_linux_x86_64.tar.gz';
  } else {
    throw new Error(
      `Unsupported platform for automatic Piper download (${process.platform}/${process.arch}). Set PIPER_BIN to your local Piper executable.`,
    );
  }

  fs.mkdirSync(piperDir, { recursive: true });
  const archivePath = path.join(piperDir, archiveName);
  if (!fs.existsSync(archivePath)) {
    console.log(`[tts/piper] Downloading Piper runtime (${archiveName})...`);
    await downloadFile(archiveUrl, archivePath);
  }

  console.log(`[tts/piper] Extracting ${archiveName}...`);
  if (archiveName.endsWith('.zip')) {
    await execCommand('tar', ['-xf', archivePath, '-C', piperDir]);
  } else {
    await execCommand('tar', ['-xzf', archivePath, '-C', piperDir]);
  }

  const binaryPath = findExecutableRecursive(piperDir, exeName);
  if (!binaryPath) {
    throw new Error(`Piper binary "${exeName}" not found after extracting ${archivePath}`);
  }
  return binaryPath;
}

export async function ensurePiperReady(
  cacheDir: string,
  voiceId: string,
): Promise<PiperSetupResult> {
  const voice = PIPER_VOICES[voiceId];
  if (!voice) {
    throw new Error(
      `Unsupported Piper voice "${voiceId}". Supported voices: ${Object.keys(PIPER_VOICES).join(', ')}`,
    );
  }

  const binaryPath = await ensurePiperBinary(cacheDir);
  const modelsDir = path.join(cacheDir, 'models');
  const modelPath = path.join(modelsDir, `${voice.id}.onnx`);
  const configPath = path.join(modelsDir, `${voice.id}.onnx.json`);

  await ensureVerifiedFile(voice.onnxUrl, modelPath, voice.onnxSha256, `${voice.id}.onnx`);
  await ensureVerifiedFile(voice.configUrl, configPath, voice.configSha256, `${voice.id}.onnx.json`);

  return {
    binaryPath,
    modelPath,
    configPath,
    voiceId: voice.id,
    license: voice.license,
  };
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  ensurePiperReady(DEMO_CONFIG.cacheDir, DEMO_CONFIG.piperVoice)
    .then((res) => {
      console.log(`[tts/piper] Ready: binary=${res.binaryPath}, model=${res.modelPath}`);
    })
    .catch((err: unknown) => {
      console.error('[tts/piper] Setup failed:', err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
