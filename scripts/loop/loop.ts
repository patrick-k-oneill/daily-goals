import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Paused, createDriver, type Places } from './driver.ts';
import { connect } from './github.ts';
import { LABEL, newState } from './logic.ts';
import {
  InfraError,
  StopLoop,
  WAIT_MINUTE,
  killAll,
  mustRun,
  once,
  run,
  sleep,
} from './process.ts';
import type { Config, State } from './types.ts';

type Driver = ReturnType<typeof createDriver>;
type Local = { account: string; claudeConfigDir: string | null };

const SCRIPTS = dirname(fileURLToPath(import.meta.url));
const HOME = process.env.LOOP_HOME ?? join(homedir(), 'Code', 'daily-goals-loop');
const JOB = 'com.patrickoneill.daily-goals-loop';
const PLIST = join(homedir(), 'Library', 'LaunchAgents', `${JOB}.plist`);
const LOCAL = join(HOME, 'local.json');
const LOCK = join(HOME, 'lock');

const places: Places = {
  home: HOME,
  repo: join(HOME, 'repo'),
  trees: join(HOME, 'trees'),
  logs: join(HOME, 'logs'),
  shots: join(HOME, 'shots'),
  state: join(HOME, 'state.json'),
  scripts: SCRIPTS,
};

const config = readJson<Config>(process.env.LOOP_CONFIG ?? join(SCRIPTS, 'config.json'));

const HELP = `npm run loop -- <command>

  start --account <email> [--config-dir <dir>] [--days <n>]
             check everything, then run in the background until done
  stop       stop now; "start" carries on later
  status     what it is doing
  doctor     check everything it needs, change nothing
  once       one ticket or one scout in this terminal
  reset      forget the last run's memory`;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function option(name: string): string | null {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? null : (process.argv[at + 1] ?? null);
}

function local(): Local {
  const saved = existsSync(LOCAL) ? readJson<Local>(LOCAL) : null;
  const account = option('account') ?? saved?.account;
  if (!account) {
    throw new StopLoop('Say which Claude account to spend: --account <email>.');
  }
  return { account, claudeConfigDir: option('config-dir') ?? saved?.claudeConfigDir ?? null };
}

function loadState(): State {
  const days = Number(option('days') ?? config.runDays);
  if (!existsSync(places.state)) return newState(Date.now(), days);
  return { ...newState(Date.now(), days), ...readJson<State>(places.state) };
}

async function checkAccount({ account, claudeConfigDir }: Local): Promise<void> {
  const claude = process.env.LOOP_CLAUDE_BIN ?? 'claude';
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(CLAUDE|ANTHROPIC)/.test(name)),
  );
  if (claudeConfigDir) env.CLAUDE_CONFIG_DIR = claudeConfigDir;
  const result = await run(claude, ['auth', 'status'], { env, minutes: 1 });
  if (!result.stdout.trim().startsWith('{')) {
    throw new InfraError(`Claude did not say who is signed in: ${result.output.slice(-300)}`);
  }
  const status = JSON.parse(result.stdout) as { loggedIn?: boolean; email?: string };
  if (!status.loggedIn) throw new StopLoop('Claude is not signed in for the loop.');
  if (status.email !== account) {
    throw new StopLoop(`Claude is signed in as ${status.email}, not ${account}.`);
  }
}

async function prepare(): Promise<void> {
  for (const path of [HOME, places.trees, places.logs, places.shots]) {
    mkdirSync(path, { recursive: true });
  }
  const disk = statfsSync(HOME);
  if (disk.bavail * disk.bsize < 10 * 1024 ** 3) throw new StopLoop('Under 10 GB of disk is free.');
  if (existsSync(join(places.repo, '.git'))) return;
  const url = process.env.LOOP_REMOTE ?? `https://github.com/${config.repo}.git`;
  await mustRun('git', ['clone', url, places.repo], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  const set = (key: string, value: string) =>
    mustRun('git', ['config', key, value], { cwd: places.repo });
  await set('credential.https://github.com.helper', '!gh auth git-credential');
  await set('gc.auto', '0');
}

async function ensureLabels(): Promise<void> {
  const github = connect(config.repo);
  await github.ensureLabel(LABEL.queue, '1f6f43', 'The loop may build and merge this');
  await github.ensureLabel(LABEL.parked, 'd93f0b', 'The loop stopped here and needs an answer');
  await github.ensureLabel(LABEL.done, '0e8a16', 'Built by the loop; closes when it lands on main');
  await github.ensureLabel(
    LABEL.device,
    'fbca04',
    'Built by the loop; needs a device test to merge',
  );
  await github.ensureLabel(LABEL.control, '5319e7', 'Steers the loop; close it to stop');
  await github.ensureLabel(LABEL.screens, 'c5def5', 'Screenshots from the loop, to look over');
  await github.ensureLabel(LABEL.ideas, 'c5def5', 'Yes or no: what the loop may build next');
  await github.ensureLabel(LABEL.paused, 'cccccc', 'On the control issue: the loop waits');
}

function startOf(pid: number): string {
  try {
    return execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' });
  } catch {
    return '';
  }
}

function runningPid(): number | null {
  if (!existsSync(LOCK)) return null;
  const [pid, started] = readFileSync(LOCK, 'utf8').split('\n');
  return started && startOf(Number(pid)).trim() === started ? Number(pid) : null;
}

function takeLock(): void {
  const pid = runningPid();
  if (pid !== null && pid !== process.pid) throw new StopLoop(`The loop already runs (${pid}).`);
  writeFileSync(LOCK, `${process.pid}\n${startOf(process.pid).trim()}\n`);
}

async function checkBaseBranch(driver: Driver): Promise<void> {
  driver.enter('Checking the loop branch');
  for (let tries = 1; ; tries += 1) {
    const health = await driver.checkBase();
    if (health.isGreen) return;
    if (tries === 3) {
      throw new StopLoop(`The loop branch fails its own checks: ${health.output.slice(0, 800)}`);
    }
    driver.log(`The loop branch failed its checks, trying again: ${health.output.slice(0, 300)}`);
    await sleep(5 * WAIT_MINUTE);
  }
}

async function work(isOnce: boolean): Promise<void> {
  const settings = local();
  await prepare();
  takeLock();
  const state = loadState();
  if (state.stopReason && !isOnce) return;
  state.stopReason = null;
  const driver = createDriver({
    config,
    places,
    github: connect(config.repo),
    statusHub: connect(config.repo, once),
    state,
    claudeConfigDir: settings.claudeConfigDir,
  });
  const quit = () => {
    killAll();
    driver.save();
    rmSync(LOCK, { force: true });
    process.exit(0);
  };
  process.on('SIGTERM', quit);
  process.on('SIGINT', quit);
  if (process.platform === 'darwin') {
    spawn('caffeinate', ['-is', '-w', String(process.pid)], { stdio: 'ignore' }).unref();
  }

  try {
    await checkAccount(settings);
    await ensureLabels();
    await driver.readControl().catch((error) => {
      if (!(error instanceof Paused)) throw error;
    });
    await driver.syncBase();
    await checkBaseBranch(driver);
    for (;;) {
      try {
        const outcome = await driver.tick();
        state.errorsInARow = 0;
        if (outcome === 'idle' && !isOnce) await sleep(10 * WAIT_MINUTE);
      } catch (error) {
        if (error instanceof StopLoop) throw error;
        if (error instanceof Paused) {
          driver.enter('Paused by the loop-paused label');
          await driver.publishStatus();
          await sleep(5 * WAIT_MINUTE);
          continue;
        }
        state.errorsInARow += 1;
        driver.log(`Trouble ${state.errorsInARow}: ${(error as Error).stack ?? String(error)}`);
        driver.save();
        const isInfra = error instanceof InfraError;
        if (isOnce || state.errorsInARow > (isInfra ? 24 : 5)) {
          throw new StopLoop(`It kept hitting trouble: ${(error as Error).message.slice(0, 400)}`);
        }
        await sleep(Math.min(30, 2 ** state.errorsInARow) * WAIT_MINUTE);
      }
      if (isOnce) {
        driver.enter('Finished a single turn');
        break;
      }
    }
  } catch (error) {
    if (!(error instanceof StopLoop)) throw error;
    state.stopReason = error.message;
    state.phase = 'stopped';
    driver.save();
    driver.log(`Stopped: ${error.message}`);
    rmSync(PLIST, { force: true });
  } finally {
    await driver.publishStatus();
    driver.save();
    rmSync(LOCK, { force: true });
  }
}

function plist(script: string): string {
  const path = [
    dirname(process.execPath),
    '/opt/homebrew/bin',
    join(homedir(), '.local/bin'),
    '/usr/local/bin',
    '/usr/bin',
    '/bin',
    '/usr/sbin',
    '/sbin',
  ].join(':');
  const args = [process.execPath, script, 'run'].map((arg) => `    <string>${arg}</string>`);
  const log = join(places.logs, 'launchd.log');
  const certificates = process.env.NODE_EXTRA_CA_CERTS;
  const settings = [
    ['PATH', path],
    ['LOOP_HOME', HOME],
    ...(certificates ? [['NODE_EXTRA_CA_CERTS', certificates]] : []),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${JOB}</string>
  <key>ProgramArguments</key>
  <array>
${args.join('\n')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${settings.map(([name, value]) => `    <key>${name}</key><string>${value}</string>`).join('\n')}
  </dict>
  <key>WorkingDirectory</key><string>${HOME}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>60</integer>
  <key>StandardOutPath</key><string>${log}</string>
  <key>StandardErrorPath</key><string>${log}</string>
</dict>
</plist>
`;
}

const domain = `gui/${process.getuid?.() ?? 501}`;

async function endJob(): Promise<void> {
  await run('launchctl', ['bootout', `${domain}/${JOB}`]);
  for (let tries = 0; runningPid() !== null; tries += 1) {
    if (tries === 30) throw new StopLoop(`The loop is still running (${runningPid()}).`);
    await sleep(1000);
  }
  await sleep(1000);
}

async function start(): Promise<void> {
  const settings = local();
  await prepare();
  await checkAccount(settings);
  await endJob();
  writeFileSync(LOCAL, JSON.stringify(settings, null, 2));
  if (existsSync(places.state)) {
    const state = readJson<State>(places.state);
    const until = Date.now() + Number(option('days') ?? config.runDays) * 86_400_000;
    writeFileSync(
      places.state,
      JSON.stringify(
        {
          ...state,
          stopReason: null,
          errorsInARow: 0,
          failuresInARow: 0,
          scouts: {},
          until: new Date(until).toISOString(),
        },
        null,
        2,
      ),
    );
  }
  const pinned = join(HOME, 'scripts');
  rmSync(pinned, { recursive: true, force: true });
  cpSync(SCRIPTS, pinned, { recursive: true });
  mkdirSync(dirname(PLIST), { recursive: true });
  writeFileSync(PLIST, plist(join(pinned, 'loop.ts')));
  await mustRun('launchctl', ['bootstrap', domain, PLIST]);
  console.log(`Running. Watch it with "npm run loop -- status" or in ${places.logs}/loop.log`);
}

async function stop(): Promise<void> {
  await endJob();
  rmSync(PLIST, { force: true });
  console.log('Stopped. "start" carries on from the queue.');
}

function status(): void {
  if (!existsSync(places.state)) {
    console.log('The loop has not run yet.');
    return;
  }
  const state = readJson<State>(places.state);
  const pid = runningPid();
  console.log(pid === null ? 'Not running' : `Running (${pid}): ${state.phase}`);
  if (state.stopReason) console.log(`Stopped: ${state.stopReason}`);
  console.log(
    `Finished ${state.finished.length}, parked ${Object.keys(state.parked).length}, filed ${state.filed.length}, worker calls ${state.calls}`,
  );
  const { session, weekly } = state.usage;
  console.log(`Usage: 5 hours ${session?.percent ?? '?'}%, week ${weekly?.percent ?? '?'}%`);
}

async function doctor(): Promise<void> {
  const settings = local();
  const checks: [string, () => Promise<unknown>][] = [
    ['Claude account', () => checkAccount(settings)],
    ['Disk and clone', prepare],
    [
      'GitHub issues and the control issue',
      () =>
        createDriver({
          config,
          places,
          github: connect(config.repo, once),
          statusHub: connect(config.repo, once),
          state: loadState(),
          claudeConfigDir: null,
        }).readControl(),
    ],
    [
      'Push access',
      () =>
        mustRun('git', ['push', '--dry-run', 'origin', 'origin/main:refs/heads/loop-doctor'], {
          cwd: places.repo,
        }),
    ],
    [
      'Chrome',
      async () => {
        if (config.smoke && !existsSync('/Applications/Google Chrome.app'))
          throw new Error('Google Chrome is missing');
      },
    ],
  ];
  for (const [name, check] of checks) {
    const problem = await check().then(
      () => null,
      (error: Error) => error.message,
    );
    console.log(`${problem ? 'FAIL' : 'PASS'}  ${name}${problem ? `: ${problem}` : ''}`);
    if (problem) process.exitCode = 1;
  }
}

const commands: Record<string, () => Promise<void> | void> = {
  start,
  stop,
  status,
  doctor,
  run: () => work(false),
  once: () => work(true),
  reset: () => rmSync(places.state, { force: true }),
};

const command = commands[process.argv[2] ?? ''];
if (!command) {
  console.log(HELP);
} else {
  try {
    await command();
  } catch (error) {
    if (existsSync(places.logs)) {
      appendFileSync(join(places.logs, 'loop.log'), `${(error as Error).stack}\n`);
    }
    console.error((error as Error).message);
    process.exitCode = error instanceof StopLoop ? 0 : 1;
    if (error instanceof StopLoop && process.argv[2] !== 'run') process.exitCode = 1;
  }
}
