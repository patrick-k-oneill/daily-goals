import { appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { toolEnv, type ToolFolders } from './cage.ts';
import { readUsage } from './logic.ts';
import { run } from './process.ts';
import type { Usage } from './types.ts';

const CLAUDE = process.env.LOOP_CLAUDE_BIN ?? 'claude';

export type WorkerCall = {
  cwd: string;
  prompt: string;
  schema: object;
  model: string;
  effort: string;
  minutes: number;
  isReadOnly: boolean;
  sessionId: string | null;
  usage: Usage;
  isSpent: (usage: Usage) => boolean;
  logFile: string;
  guard: Guard;
};

export type Guard = {
  allowedDomains: string[];
  denyWrite: string[];
  readable: string[];
  folders: ToolFolders;
  claudeConfigDir: string | null;
};

export type WorkerResult = {
  kind: 'ok' | 'empty' | 'limit' | 'timeout' | 'auth' | 'error';
  output: unknown;
  message: string;
  sessionId: string | null;
  usage: Usage;
  costUsd: number;
  denials: number;
};

const LIMIT = /hit your .*limit|usage limit reached/i;
const ACCOUNT =
  /\/login|not logged in|authentication|oauth|spend limit|shared budget|account.*hold/i;

export function workerEnv(guard: Guard): NodeJS.ProcessEnv {
  return {
    ...toolEnv(guard.folders),
    ...(guard.claudeConfigDir ? { CLAUDE_CONFIG_DIR: guard.claudeConfigDir } : {}),
    CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  };
}

export function workerSettings(guard: Guard, cwd: string, isReadOnly: boolean): object {
  const { cache, bin } = guard.folders;
  return {
    autoMemoryEnabled: false,
    permissions: {
      allow: ['Bash'],
      deny: ['Bash(git push *)', 'Bash(gh *)', 'Bash(eas *)', 'Bash(npx eas-cli *)'],
    },
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      autoAllowBashIfSandboxed: true,
      allowUnsandboxedCommands: false,
      filesystem: {
        denyRead: [homedir(), '/Volumes'],
        allowRead: [cwd, cache, bin, ...guard.readable],
        allowWrite: [cache],
        denyWrite: [
          ...guard.denyWrite,
          ...(isReadOnly ? [cwd] : [join(cwd, '.git'), join(cwd, '.claude')]),
        ],
      },
      network: { allowedDomains: guard.allowedDomains, allowLocalBinding: true },
    },
  };
}

export function workerArgs(call: WorkerCall): string[] {
  return [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--model',
    call.model,
    '--effort',
    call.effort,
    '--json-schema',
    JSON.stringify(call.schema),
    '--tools',
    call.isReadOnly ? 'Bash,Read' : 'Bash,Read,Edit,Write',
    '--permission-mode',
    call.isReadOnly ? 'dontAsk' : 'acceptEdits',
    '--permission-prompts',
    'none',
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--settings',
    JSON.stringify(workerSettings(call.guard, call.cwd, call.isReadOnly)),
    ...call.guard.readable.flatMap((path) => ['--add-dir', path]),
    ...(call.sessionId ? ['--resume', call.sessionId] : []),
  ];
}

export async function runWorker(call: WorkerCall): Promise<WorkerResult> {
  let usage = call.usage;
  let sessionId = call.sessionId;
  let final: Record<string, unknown> | null = null;
  const onLine = (line: string) => {
    appendFileSync(call.logFile, `${line}\n`);
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof event.session_id === 'string') sessionId = event.session_id;
    if (event.type === 'rate_limit_event') usage = readUsage(event.rate_limit_info, usage);
    if (event.type === 'result') final = event;
  };
  const result = await run(CLAUDE, workerArgs(call), {
    cwd: call.cwd,
    env: workerEnv(call.guard),
    input: call.prompt,
    minutes: call.minutes,
    onLine,
    isOver: () => final === null && call.isSpent(usage),
  });
  const ended = final as Record<string, unknown> | null;
  const message = String(ended?.result ?? result.output.slice(-800));
  const isError = ended === null || ended.is_error === true;
  const output = ended?.structured_output ?? null;
  const kind = (): WorkerResult['kind'] => {
    if (!isError) return output === null ? 'empty' : 'ok';
    if (LIMIT.test(message) || (ended === null && call.isSpent(usage))) return 'limit';
    if (result.isTimeout) return 'timeout';
    return ACCOUNT.test(message) ? 'auth' : 'error';
  };
  return {
    kind: kind(),
    output,
    message,
    sessionId,
    usage,
    costUsd: Number(ended?.total_cost_usd ?? 0),
    denials: Array.isArray(ended?.permission_denials) ? ended.permission_denials.length : 0,
  };
}
