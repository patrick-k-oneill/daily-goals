import { spawn, type ChildProcess } from 'node:child_process';

export class InfraError extends Error {}

export class StopLoop extends Error {}

export type RunOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  input?: string;
  minutes?: number;
  onLine?: (line: string) => void;
  isOver?: () => boolean;
};

export type RunResult = { code: number | null; output: string; stdout: string; isTimeout: boolean };

export const WAIT_MINUTE = Number(process.env.LOOP_WAIT_MINUTE_MS ?? 60_000);

const children = new Set<ChildProcess>();

function killGroup(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

export function track(child: ChildProcess): void {
  children.add(child);
  child.on('close', () => children.delete(child));
}

export function killAll(): void {
  for (const child of children) killGroup(child, 'SIGKILL');
}

export function run(command: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
  const { cwd, env, input, minutes = 10, onLine, isOver } = options;
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env, detached: true });
    children.add(child);
    let stdout = '';
    let output = '';
    let pending = '';
    let isTimeout = false;
    let isEnding = false;
    const end = () => {
      if (isEnding) return;
      isEnding = true;
      killGroup(child, 'SIGTERM');
      setTimeout(() => killGroup(child, 'SIGKILL'), 5000).unref();
    };
    const timer = setTimeout(() => {
      isTimeout = true;
      end();
    }, minutes * 60_000);
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      if (!onLine) {
        stdout += text;
        output += text;
        return;
      }
      const lines = (pending + text).split('\n');
      pending = lines.pop() ?? '';
      lines.forEach(onLine);
      if (isOver?.()) end();
    });
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      output += text;
    });
    const finish = (code: number | null, extra = '') => {
      clearTimeout(timer);
      children.delete(child);
      if (onLine && pending) onLine(pending);
      resolve({ code, stdout, output: output + extra, isTimeout });
    };
    child.on('exit', () => setTimeout(() => killGroup(child, 'SIGKILL'), 2000).unref());
    child.on('error', (error) => finish(null, error.message));
    child.on('close', (code) => finish(code));
    child.stdin.on('error', () => undefined);
    child.stdin.end(input ?? '');
  });
}

export async function mustRun(
  command: string,
  args: string[],
  options: RunOptions = {},
): Promise<string> {
  const result = await run(command, args, options);
  if (result.code !== 0) {
    throw new InfraError(
      `${command} ${args.slice(0, 4).join(' ')} failed: ${result.output.slice(-800)}`,
    );
  }
  return result.stdout.trim();
}

const REFUSED = /HTTP (404|405|409|410|422)\b|\[(remote )?rejected\]/;

export function isRefusal(error: unknown): boolean {
  return error instanceof InfraError && REFUSED.test(error.message);
}

export type KeepTrying = <T>(work: () => Promise<T>) => Promise<T>;

export const once: KeepTrying = (work) => work();

export const patiently: KeepTrying = async (work) => {
  for (let tries = 1; ; tries += 1) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof InfraError) || isRefusal(error) || tries > 8) throw error;
      await sleep(Math.min(30, 2 ** (tries - 1)) * WAIT_MINUTE);
    }
  }
};

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sleepUntil(at: number, onTick?: () => Promise<void>): Promise<void> {
  while (Date.now() < at) {
    await sleep(Math.min(60_000, Math.max(0, at - Date.now())));
    await onTick?.();
  }
}
