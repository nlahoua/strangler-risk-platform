import { spawn } from 'node:child_process';

export interface ExecResult {
  command: string;
  args: string[];
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface ExecOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  stdin?: string;
  timeoutMs?: number;
  allowNonZero?: boolean;
}

/**
 * Execute an external command directly without shell interpolation.
 */
export function execCommand(
  command: string,
  args: string[],
  options: ExecOptions = {},
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: false,
      windowsHide: true,
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    let timedOut = false;
    let timer: NodeJS.Timeout | undefined;
    if (options.timeoutMs && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGTERM');
      }, options.timeoutMs);
    }

    child.on('error', (err) => {
      if (timer) clearTimeout(timer);
      reject(new Error(`Failed to execute "${command} ${args.join(' ')}": ${err.message}`));
    });

    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      const durationMs = Math.round(performance.now() - start);
      const stdout = Buffer.concat(stdoutChunks).toString('utf8');
      const stderr = Buffer.concat(stderrChunks).toString('utf8');
      const exitCode = code ?? -1;

      if (timedOut) {
        reject(
          new Error(
            `Command timed out after ${options.timeoutMs} ms: ${command} ${args.join(' ')}\n${stderr}`,
          ),
        );
        return;
      }

      if (exitCode !== 0 && !options.allowNonZero) {
        reject(
          new Error(
            `Command failed with exit code ${exitCode}: ${command} ${args.join(' ')}\n${stderr || stdout}`,
          ),
        );
        return;
      }

      resolve({
        command,
        args,
        exitCode,
        stdout,
        stderr,
        durationMs,
      });
    });

    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin, 'utf8');
      child.stdin.end();
    } else {
      child.stdin.end();
    }
  });
}

/**
 * Measure media duration in seconds using ffprobe.
 */
export async function probeDurationSec(filePath: string): Promise<number> {
  const res = await execCommand('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'default=noprint_wrappers=1:nokey=1',
    filePath,
  ]);
  const sec = Number(res.stdout.trim());
  if (!Number.isFinite(sec) || sec <= 0) {
    throw new Error(`Invalid ffprobe duration for "${filePath}": "${res.stdout.trim()}"`);
  }
  return sec;
}
