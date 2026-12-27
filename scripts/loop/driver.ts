import { createHash } from 'node:crypto';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { caged, makeToolFolders, toolEnv } from './cage.ts';
import type { GitHub } from './github.ts';
import {
  LABEL,
  answeredIssues,
  branchName,
  ciVerdict,
  classifyChange,
  ideaEntry,
  ideasBody,
  isTestable,
  decideUsage,
  newTickets,
  nextLens,
  parseControl,
  pickNext,
  queue,
  queuedNote,
  readIdeas,
  resumePoint,
  screenReplies,
  statusReport,
  testFindings,
  ticketLabels,
  trustedIssue,
} from './logic.ts';
import {
  InfraError,
  StopLoop,
  WAIT_MINUTE,
  isRefusal,
  mustRun,
  patiently,
  run,
  sleep,
  sleepUntil,
} from './process.ts';
import {
  BUILD_SCHEMA,
  ORDER_SCHEMA,
  REVIEW_SCHEMA,
  SCOUT_SCHEMA,
  TEST_SCHEMA,
  type BuildOutput,
  type TestOutput,
} from './schemas.ts';
import { smoke } from './smoke.ts';
import {
  SCREENS_INTRO,
  buildPrompt,
  findingsPrompt,
  gatePrompt,
  landingBody,
  marked,
  orderPrompt,
  pullBody,
  replyTicket,
  reportPrompt,
  reviewPrompt,
  scoutPrompt,
  screensComment,
  testPrompt,
} from './text.ts';
import type {
  Config,
  Control,
  Finding,
  Idea,
  Issue,
  Look,
  Shot,
  State,
  Step,
  TestResult,
  Ticket,
  WorkerRole,
} from './types.ts';
import { looksSame } from './pixels.ts';
import { walk } from './walk.ts';
import { runWorker, type Guard } from './worker.ts';

export type Places = {
  home: string;
  repo: string;
  trees: string;
  logs: string;
  shots: string;
  state: string;
  scripts: string;
};

export type DriverOptions = {
  config: Config;
  places: Places;
  github: GitHub;
  statusHub: GitHub;
  state: State;
  claudeConfigDir: string | null;
};

type Answer = { output: unknown; sessionId: string | null };
type Outcome = 'worked' | 'idle';
type Built = { built: BuildOutput; sessionId: string | null };
type Trial = { steps: Step[]; results: TestResult[]; shots: Shot[]; sessionId: string | null };
type Passed = Built & { trial: Trial | null };
type GateResult = { isGreen: boolean; output: string };

class TicketFailed extends Error {}

const SAFE_GIT = {
  GIT_CONFIG_COUNT: '2',
  GIT_CONFIG_KEY_0: 'core.fsmonitor',
  GIT_CONFIG_VALUE_0: 'false',
  GIT_CONFIG_KEY_1: 'core.hooksPath',
  GIT_CONFIG_VALUE_1: '/dev/null',
};

const OUT_OF_WORK =
  'Out of work. Change the focus, label an issue `loop`, or answer a question below, and it carries on.';

const SCREENS_BRANCH = 'loop-screens';

const LOST_SESSION = /no conversation found/i;
const OUTAGE = /overloaded|\b5\d\d\b|network|connect|ECONN|ENOTFOUND|timed out|fetch failed/i;

export function createDriver(options: DriverOptions) {
  const { config, places, github, statusHub, state, claudeConfigDir } = options;
  const base = config.integrationBranch;
  const remoteBase = `origin/${base}`;
  const baseShots = join(places.shots, 'base');
  const baseDist = join(places.home, 'base-dist');
  const rules = (name: string) =>
    readFileSync(join(places.scripts, 'prompts', `${name}.md`), 'utf8');
  let controlNumber = 0;
  let waiting: number | null = null;

  const folders = makeToolFolders(places.home);

  const guard: Guard = {
    allowedDomains: config.allowedDomains,
    denyWrite: [join(places.repo, '.git')],
    readable: [join(homedir(), '.nvm'), join(places.repo, '.git'), places.shots],
    folders,
    claudeConfigDir,
  };

  function save(): void {
    const draft = `${places.state}.next`;
    writeFileSync(draft, JSON.stringify(state, null, 2));
    renameSync(draft, places.state);
  }

  function log(message: string): void {
    const line = `${new Date().toISOString()} ${message}`;
    console.log(line);
    appendFileSync(join(places.logs, 'loop.log'), `${line}\n`);
  }

  function enter(phase: string): void {
    state.phase = phase;
    save();
    log(phase);
  }

  function git(cwd: string, ...args: string[]): Promise<string> {
    return mustRun('git', args, { cwd, env: { ...process.env, ...SAFE_GIT }, minutes: 5 });
  }

  function remoteGit(...args: string[]): Promise<string> {
    return patiently(() => git(places.repo, ...args));
  }

  function tryGit(cwd: string, ...args: string[]) {
    return run('git', args, { cwd, env: { ...process.env, ...SAFE_GIT } });
  }

  async function readControl(): Promise<{ control: Control; issues: Issue[] }> {
    const found = (await github.openIssues())
      .map((issue) => trustedIssue(issue, config.owner))
      .filter((issue) => issue !== null);
    const issue = found.find((item) => item.labels.includes(LABEL.control));
    if (!issue) throw new StopLoop('The control issue is closed.');
    controlNumber = issue.number;
    if (issue.labels.includes(LABEL.paused)) throw new Paused();
    return {
      control: parseControl(issue.body),
      issues: found.filter((item) => item.number !== issue.number),
    };
  }

  async function publishStatus(): Promise<void> {
    if (controlNumber === 0) return;
    if (state.statusIssue !== controlNumber) {
      Object.assign(state, { statusIssue: controlNumber, statusCommentId: null });
    }
    const body = statusReport(state, waiting, Date.now());
    try {
      if (state.statusCommentId !== null) {
        const id = state.statusCommentId;
        const isThere = await statusHub.editComment(id, body).then(
          () => true,
          (error: Error) => {
            if (isRefusal(error)) return false;
            throw error;
          },
        );
        if (isThere) return;
      }
      state.statusCommentId = (await statusHub.comment(controlNumber, body)).id;
      save();
    } catch (error) {
      log(`The status could not be posted: ${(error as Error).message.slice(0, 200)}`);
    }
  }

  async function waitForUsage(): Promise<void> {
    for (;;) {
      const until = Date.parse(state.until);
      if (Date.now() >= until) throw new StopLoop('The run reached its end date.');
      const decision = decideUsage(state.usage, config, Date.now(), until);
      if (decision.action === 'go') return;
      if (decision.action === 'stop') throw new StopLoop(decision.reason);
      enter(`Waiting for the usage limit to reset at ${new Date(decision.until).toISOString()}`);
      await publishStatus();
      await sleepUntil(decision.until + WAIT_MINUTE);
    }
  }

  async function ask(
    role: WorkerRole,
    cwd: string,
    prompt: string,
    schema: object,
    startSession: string | null = null,
  ): Promise<Answer> {
    const worker = config.workers[role];
    const logFile = join(places.logs, `${state.current?.number ?? role}-${role}.jsonl`);
    let sessionId = startSession;
    let message = prompt;
    let errors = 0;
    let hasAskedAgain = false;
    for (;;) {
      await waitForUsage();
      const result = await runWorker({
        cwd,
        prompt: message,
        schema,
        model: worker.model,
        effort: worker.effort,
        minutes: worker.minutes,
        isReadOnly: role !== 'build',
        sessionId,
        usage: state.usage,
        isSpent: (usage) => decideUsage(usage, config, Date.now(), Infinity).action !== 'go',
        logFile,
        guard,
      });
      state.usage = result.usage;
      state.calls += 1;
      state.costUsd += result.costUsd;
      save();
      log(`${role} worker: ${result.kind}, ${result.denials} denied calls`);
      if (result.kind === 'ok') return { output: result.output, sessionId: result.sessionId };
      if (result.kind === 'auth') {
        throw new StopLoop(`Claude refused the account: ${result.message.slice(0, 200)}`);
      }
      if (result.kind === 'limit') {
        const known = decideUsage(state.usage, config, Date.now(), Infinity);
        if (known.action === 'go') {
          state.usage.session = {
            percent: 100,
            resetsAt: Date.now() + 30 * WAIT_MINUTE,
            isRejected: true,
          };
        }
        if (result.sessionId && result.sessionId !== startSession) {
          sessionId = result.sessionId;
          message = 'A usage limit cut you off and has reset. Carry on from where you stopped.';
        }
        continue;
      }
      if (result.kind === 'timeout') {
        throw new TicketFailed(`The ${role} worker ran past ${worker.minutes} minutes.`);
      }
      if (result.kind === 'empty') {
        if (hasAskedAgain) throw new TicketFailed(`The ${role} worker gave no structured result.`);
        hasAskedAgain = true;
        sessionId = result.sessionId;
        message = 'Return the structured result now.';
        continue;
      }
      if (LOST_SESSION.test(result.message)) {
        sessionId = null;
        message = prompt;
      } else if (result.sessionId && result.sessionId !== startSession) {
        sessionId = result.sessionId;
        message = 'An error cut you off. Carry on from where you stopped.';
      }
      errors += 1;
      const isOutage = OUTAGE.test(result.message);
      if (errors > (isOutage ? 8 : 3)) {
        const problem = `The ${role} worker kept failing: ${result.message.slice(0, 300)}`;
        throw isOutage ? new InfraError(problem) : new TicketFailed(problem);
      }
      await sleep((isOutage ? Math.min(30, 2 ** (errors - 1)) : errors) * WAIT_MINUTE);
    }
  }

  async function dropTree(number: number): Promise<void> {
    const tree = join(places.trees, `issue-${number}`);
    rmSync(tree, { recursive: true, force: true });
    rmSync(`${tree}-tmp`, { recursive: true, force: true });
    await git(places.repo, 'worktree', 'prune');
  }

  async function freshTree(issue: Issue, branch: string): Promise<string> {
    await dropTree(issue.number);
    const tree = join(places.trees, `issue-${issue.number}`);
    await git(places.repo, 'worktree', 'add', '--force', '-B', branch, tree, remoteBase);
    await install(tree);
    return tree;
  }

  async function install(tree: string): Promise<void> {
    if (!config.install) return;
    const readable = [...guard.readable, folders.bin];
    const [command, args] = caged(config.install, readable, [tree, folders.cache]);
    await mustRun(command, args, { cwd: tree, env: toolEnv(folders) });
  }

  async function gate(tree: string, shots: string): Promise<GateResult> {
    const temp = `${tree}-tmp`;
    mkdirSync(temp, { recursive: true });
    const env = { ...toolEnv(folders), CHECK_BASE: remoteBase, TMPDIR: temp };
    const writable = [tree, temp, folders.cache];
    const results = await Promise.all(
      config.gate.map(async (step) => {
        const [command, args] = caged(step.command, [...guard.readable, folders.bin], writable);
        const result = await run(command, args, { cwd: tree, env, minutes: 15 });
        return { ...step, ...result };
      }),
    );
    const failures = results
      .filter((result) => result.code !== 0)
      .map((result) => `${result.name} (${result.command}):\n${result.output.slice(-4000)}`);
    if (failures.length === 0 && config.smoke) {
      rmSync(shots, { recursive: true, force: true });
      const problems = await smoke(join(tree, 'dist'), shots);
      if (problems.length > 0)
        failures.push(`browser check of the web build:\n${problems.join('\n')}`);
    }
    return { isGreen: failures.length === 0, output: failures.join('\n\n') };
  }

  function keepAsBase(dist: string): void {
    if (!existsSync(dist)) return;
    rmSync(baseDist, { recursive: true, force: true });
    cpSync(dist, baseDist, { recursive: true });
  }

  async function syncBase(): Promise<void> {
    await remoteGit('fetch', '--prune', 'origin');
    const hasBase = await tryGit(places.repo, 'rev-parse', '--verify', '--quiet', remoteBase);
    if (hasBase.code !== 0) {
      await remoteGit('push', 'origin', `origin/main:refs/heads/${base}`);
      await remoteGit('fetch', 'origin');
    }
    await git(places.repo, 'checkout', '--force', '-B', base, remoteBase);
    await git(places.repo, 'clean', '-fdq');
    const behind = await git(places.repo, 'rev-list', '--count', `${remoteBase}..origin/main`);
    if (behind === '0') return;
    enter('Bringing main into the loop branch');
    const note = 'Bring main into the loop branch';
    const merge = await tryGit(places.repo, 'merge', '--no-edit', '-m', note, 'origin/main');
    const undo = async (notice: string) => {
      await tryGit(places.repo, 'merge', '--abort');
      await git(places.repo, 'reset', '--hard', remoteBase);
      state.notice = notice;
      save();
    };
    if (merge.code !== 0) {
      await undo('main moved and conflicts with the loop branch. The loop carries on without it.');
      return;
    }
    await install(places.repo);
    const result = await gate(places.repo, baseShots);
    if (!result.isGreen) {
      await undo(
        'main moved and the checks fail with it merged in. The loop carries on without it.',
      );
      return;
    }
    keepAsBase(join(places.repo, 'dist'));
    await remoteGit('push', 'origin', `HEAD:refs/heads/${base}`);
    await remoteGit('fetch', 'origin');
    state.notice = null;
    save();
  }

  async function checkBase(): Promise<GateResult> {
    await install(places.repo);
    const result = await gate(places.repo, baseShots);
    if (result.isGreen) keepAsBase(join(places.repo, 'dist'));
    return result;
  }

  async function park(issue: Issue, reason: string): Promise<void> {
    log(`Parked #${issue.number}: ${reason}`);
    const note = marked(
      `**The loop parked this.** ${reason}\n\nReply here and the loop picks it up again.`,
    );
    const { created_at: at } = await github.comment(issue.number, note);
    await github.addLabels(issue.number, [LABEL.parked]);
    state.parked[issue.number] = { at, reason };
    state.current = null;
    save();
  }

  async function fail(issue: Issue, reason: string): Promise<void> {
    const attempts = (state.attempts[issue.number] ?? 0) + 1;
    state.attempts[issue.number] = attempts;
    state.lastFailure[issue.number] = reason.slice(0, 1500);
    state.failuresInARow += 1;
    log(`Attempt ${attempts} on #${issue.number} failed: ${reason.slice(0, 300)}`);
    if (attempts >= config.maxAttempts) {
      await park(issue, `${attempts} attempts failed. The last one: ${reason.slice(0, 1200)}`);
    }
    state.current = null;
    save();
    if (state.failuresInARow < config.maxFailuresInARow) return;
    const health = await checkBase();
    throw new StopLoop(
      health.isGreen
        ? `${state.failuresInARow} attempts in a row failed, so something is wrong beyond one ticket.`
        : `The loop branch fails its own checks: ${health.output.slice(0, 600)}`,
    );
  }

  async function inspect(cwd: string, commit: string | null) {
    const range = commit === null ? ['--cached', remoteBase] : [`${remoteBase}...${commit}`];
    const names = await git(cwd, 'diff', '--no-renames', '--name-only', '-z', ...range);
    const paths = names.split('\0').filter(Boolean);
    const read = async (at: string, path: string) =>
      (await tryGit(cwd, 'show', `${at}:${path}`)).stdout;
    const files = await Promise.all(
      paths.map(async (path) => ({
        path,
        content: `${await read(remoteBase, path)}\n${await read(commit ?? '', path)}`,
      })),
    );
    return {
      isEmpty: paths.length === 0,
      kind: classifyChange(files, config),
      isTestable: isTestable(paths),
    };
  }

  async function kindOfChange(tree: string) {
    const nested = await mustRun('/usr/bin/find', [
      ...[tree, '-mindepth', '2', '-name', 'node_modules', '-prune'],
      ...['-o', '-name', '.git', '-print'],
    ]);
    if (nested) throw new TicketFailed('The worker left another git repository in its tree.');
    await git(tree, 'add', '--all');
    return inspect(tree, null);
  }

  async function greenBuild(
    issue: Issue,
    tree: string,
    shots: string,
    first: Answer,
  ): Promise<Built> {
    let built = first.output as BuildOutput;
    let sessionId = first.sessionId;
    for (let repairs = 0; ; repairs += 1) {
      if (built.status !== 'built') return { built, sessionId };
      const change = await kindOfChange(tree);
      if (change.isEmpty)
        throw new TicketFailed('The worker said it was built but changed nothing.');
      if (change.kind === 'forbidden') {
        const reason = 'It needs changes to files the loop must leave alone (its own tooling).';
        return { built: { ...built, status: 'needs-decision', reason }, sessionId };
      }
      enter(`Checking #${issue.number}`);
      const result = await gate(tree, shots);
      if (result.isGreen) return { built, sessionId };
      if (repairs === config.maxGateRepairs) {
        throw new TicketFailed(`The checks still fail: ${result.output.slice(-1200)}`);
      }
      enter(`Repairing #${issue.number}`);
      const answer = await ask('build', tree, gatePrompt(result.output), BUILD_SCHEMA, sessionId);
      built = answer.output as BuildOutput;
      sessionId = answer.sessionId;
    }
  }

  async function commit(tree: string, issue: Issue, message: string | undefined): Promise<void> {
    await git(tree, 'add', '--all');
    const isClean = await tryGit(tree, 'diff', '--cached', '--quiet');
    if (isClean.code === 0) return;
    const subject = (message ?? issue.title).split('\n')[0]!.slice(0, 72);
    const trailer = 'Co-Authored-By: Claude <noreply@anthropic.com>';
    await git(tree, 'commit', '--no-verify', '-m', `${subject} (#${issue.number})`, '-m', trailer);
  }

  async function split(issue: Issue): Promise<void> {
    const { slices, made } = state.current!.split!;
    for (const slice of slices.slice(made.length)) {
      const previous = made.at(-1);
      const order = previous === undefined ? '' : `Blocked by: #${previous}\n\n`;
      const body = `${order}${slice.body}\n\nA slice of #${issue.number}.`;
      const created = await github.createIssue(slice.title, body, ['ready-for-agent', LABEL.queue]);
      made.push(created.number);
      save();
    }
    const list = made.map((number) => `#${number}`).join(', ');
    await park(
      issue,
      `Too large for one PR, so it is split into ${list}. Close this once they land.`,
    );
  }

  async function settle(issue: Issue, built: BuildOutput): Promise<void> {
    if (built.status === 'too-large' && built.slices?.length) {
      const planned = { slices: built.slices.slice(0, 5), made: [] };
      state.current = { ...state.current!, stage: 'splitting', split: planned };
      save();
      await split(issue);
      return;
    }
    await park(issue, built.reason ?? built.summary);
  }

  async function tryOut(
    issue: Issue,
    tree: string,
    built: BuildOutput,
    earlier: Trial | null,
  ): Promise<Trial> {
    enter(`Testing #${issue.number}`);
    const folder = join(places.shots, `issue-${issue.number}-test`);
    const diff = `git diff ${remoteBase}...HEAD`;
    const trial: Trial = {
      steps: earlier?.steps ?? [],
      results: [],
      shots: [],
      sessionId: earlier?.sessionId ?? null,
    };
    try {
      for (let runs = 0; runs <= config.maxTestRuns; runs += 1) {
        let prompt = testPrompt(rules('test'), issue, built, diff);
        if (trial.steps.length > 0) {
          const walked = await walk(join(tree, 'dist'), folder, trial.steps);
          trial.shots = walked.shots;
          const fixed = earlier && runs === 0 ? built : null;
          prompt = reportPrompt(trial.steps, walked, fixed, runs === config.maxTestRuns);
        }
        const answer = await ask('test', tree, prompt, TEST_SCHEMA, trial.sessionId);
        const output = answer.output as TestOutput;
        trial.sessionId = answer.sessionId;
        trial.results = output.results ?? [];
        if (output.status === 'done') break;
        trial.steps = output.steps ?? [];
      }
    } catch (error) {
      if (!(error instanceof TicketFailed)) throw error;
      log(`#${issue.number} could not be tested: ${error.message}`);
    }
    if (trial.results.length === 0) {
      trial.results = (earlier?.results ?? []).filter((result) => result.verdict === 'fail');
    }
    const count = (verdict: string) =>
      trial.results.filter((result) => result.verdict === verdict).length;
    log(
      `Tested #${issue.number}: ${count('pass')} passed, ${count('fail')} failed, ${count('blocked')} blocked`,
    );
    return trial;
  }

  async function passReview(
    issue: Issue,
    tree: string,
    shots: string,
    first: Built,
  ): Promise<Passed | null> {
    let { built, sessionId } = first;
    let trial: Trial | null = null;
    let findings: Finding[] = [];
    for (let round = 0; ; round += 1) {
      const { kind, isTestable: canTry } = await kindOfChange(tree);
      if (config.smoke && canTry) trial = await tryOut(issue, tree, built, trial);
      enter(`Reviewing #${issue.number}`);
      const pair = kind === 'screen' && config.smoke ? { before: baseShots, after: shots } : null;
      const diff = `git diff ${remoteBase}...HEAD`;
      const review = await ask(
        'review',
        tree,
        reviewPrompt(rules('review'), issue, built, diff, pair, trial, findings),
        REVIEW_SCHEMA,
      );
      await git(tree, 'reset', '--hard', 'HEAD');
      await git(tree, 'clean', '-fdq');
      findings = [
        ...testFindings(trial?.results ?? []),
        ...(review.output as { findings: Finding[] }).findings,
      ];
      if (findings.length === 0) return { built, sessionId, trial };
      const summary = findings.map((item) => `${item.file}: ${item.problem}`).join('; ');
      if (round === config.maxReviewRounds) {
        throw new TicketFailed(`The test or the review still fails: ${summary}`);
      }
      enter(`Fixing ${findings.length} findings on #${issue.number}`);
      const fixed = await greenBuild(
        issue,
        tree,
        shots,
        await ask('build', tree, findingsPrompt(findings), BUILD_SCHEMA, sessionId),
      );
      if (fixed.built.status !== 'built') {
        await settle(issue, fixed.built);
        return null;
      }
      ({ built, sessionId } = fixed);
      await commit(tree, issue, `Fix review findings: ${built.commitMessage ?? issue.title}`);
    }
  }

  async function pushScreens(files: { path: string; file: string }[], note: string) {
    const env = {
      ...process.env,
      ...SAFE_GIT,
      GIT_INDEX_FILE: join(places.home, 'screens-index'),
    };
    const plumb = (...args: string[]) => mustRun('git', args, { cwd: places.repo, env });
    rmSync(env.GIT_INDEX_FILE, { force: true });
    await remoteGit('fetch', 'origin');
    const branch = `origin/${SCREENS_BRANCH}`;
    const parent = await tryGit(places.repo, 'rev-parse', '--verify', '--quiet', branch);
    const last = parent.code === 0 ? parent.stdout.trim() : null;
    if (last) await plumb('read-tree', last);
    for (const { path, file } of files) {
      const blob = await plumb('hash-object', '-w', file);
      await plumb('update-index', '--add', '--cacheinfo', `100644,${blob},${path}`);
    }
    const tree = await plumb('write-tree');
    const commit = await plumb('commit-tree', tree, ...(last ? ['-p', last] : []), '-m', note);
    await remoteGit('push', 'origin', `${commit}:refs/heads/${SCREENS_BRANCH}`);
    return commit;
  }

  async function makeLooks(issue: Issue, trial: Trial, sha: string): Promise<Look[]> {
    if (trial.shots.length === 0) return [];
    try {
      const folder = join(places.shots, `issue-${issue.number}-before`);
      const old = existsSync(baseDist) ? (await walk(baseDist, folder, trial.steps)).shots : [];
      const pairs = trial.shots
        .map((shot) => ({ shot, before: old.find((item) => item.name === shot.name) ?? null }))
        .filter(
          ({ shot, before }) =>
            before === null || !looksSame(readFileSync(before.file), readFileSync(shot.file)),
        );
      if (pairs.length === 0) return [];
      const at = (name: string, when: string) =>
        `issue-${issue.number}/${sha.slice(0, 7)}/${name}-${when}.png`;
      const commit = await pushScreens(
        pairs.flatMap(({ shot, before }) => [
          { path: at(shot.name, 'after'), file: shot.file },
          ...(before ? [{ path: at(shot.name, 'before'), file: before.file }] : []),
        ]),
        `Screenshots for #${issue.number}`,
      );
      const url = (path: string) =>
        `https://raw.githubusercontent.com/${config.repo}/${commit}/${path}`;
      return pairs.map(({ shot, before }) => ({
        caption: shot.caption,
        before: before && url(at(shot.name, 'before')),
        after: url(at(shot.name, 'after')),
      }));
    } catch (error) {
      log(`The screenshots could not be posted: ${(error as Error).message.slice(0, 200)}`);
      return [];
    }
  }

  async function deskOf(label: string, title: string, body: string): Promise<Issue> {
    const found = (await github.openIssues()).find((issue) => issue.labels.includes(label));
    if (found) return found;
    const { number } = await github.createIssue(title, body, [label]);
    return {
      number,
      title,
      body,
      state: 'OPEN',
      author: config.owner,
      editor: null,
      labels: [label],
      comments: [],
    };
  }

  async function showScreens(): Promise<void> {
    if (state.pendingScreens.length === 0) return;
    try {
      const desk = await deskOf(LABEL.screens, 'Screens to review', SCREENS_INTRO);
      for (const shown of [...state.pendingScreens]) {
        await github.comment(desk.number, screensComment(shown, shown.pr, shown.looks));
        state.pendingScreens.shift();
        save();
      }
    } catch (error) {
      if (!(error instanceof InfraError)) throw error;
      log(`The screens could not be shown: ${error.message.slice(0, 200)}`);
    }
  }

  async function landInTree(
    issue: Issue,
    tree: string,
    shots: string,
    answer: Answer,
    message?: string,
  ): Promise<Passed | null> {
    const first = await greenBuild(issue, tree, shots, answer);
    if (first.built.status !== 'built') {
      await settle(issue, first.built);
      return null;
    }
    await commit(tree, issue, message ?? first.built.commitMessage);
    const passed = await passReview(issue, tree, shots, first);
    if (passed === null) return null;
    const sha = await git(tree, 'rev-parse', 'HEAD');
    const { kind } = await inspect(tree, sha);
    const isDevice = kind === 'device' || issue.labels.includes(LABEL.device);
    const looks = passed.trial ? await makeLooks(issue, passed.trial, sha) : [];
    const results = passed.trial?.results ?? null;
    const body = pullBody(issue, passed.built, results, looks, isDevice, sha);
    state.current = { ...state.current!, stage: 'reviewed', isDevice, sha, body, looks };
    save();
    return passed;
  }

  async function build(issue: Issue, control: Control): Promise<void> {
    const branch = branchName(issue);
    state.current = {
      number: issue.number,
      title: issue.title,
      branch,
      stage: 'building',
      isDevice: false,
      prNumber: null,
      sha: '',
      body: '',
      split: null,
    };
    const tree = await freshTree(issue, branch);
    const shots = join(places.shots, `issue-${issue.number}`);
    const prompt = buildPrompt(rules('build'), issue, control, state.lastFailure[issue.number]);
    const answer = await ask('build', tree, prompt, BUILD_SCHEMA);
    const passed = await landInTree(issue, tree, shots, answer);
    if (passed === null) return;
    state.leads.push(
      ...(passed.built.followUps ?? []).map((item) => `${item.title}: ${item.body}`),
    );
    save();
    await publish(issue, passed.sessionId);
  }

  async function pushOver(branch: string, sha: string): Promise<boolean> {
    const lease = `--force-with-lease=refs/heads/${branch}:${state.pushed[branch] ?? ''}`;
    try {
      await remoteGit('push', lease, 'origin', `${sha}:refs/heads/${branch}`);
    } catch (error) {
      if (isRefusal(error)) return false;
      throw error;
    }
    state.pushed[branch] = sha;
    save();
    return true;
  }

  async function publish(issue: Issue, sessionId: string | null): Promise<void> {
    enter(`Publishing #${issue.number}`);
    const { sha, body } = state.current!;
    if (!(await pushOver(state.current!.branch, sha))) {
      const branch = `${state.current!.branch}-${sha.slice(0, 7)}`;
      state.current = { ...state.current!, branch };
      save();
      if (!(await pushOver(branch, sha))) throw new TicketFailed(`${branch} could not be pushed.`);
    }
    const { branch } = state.current!;
    const title = `[#${issue.number}] ${issue.title}`;
    const existing = await github.findPull(branch, base);
    if (existing) await github.editPull(existing.number, body);
    const pull =
      existing ??
      (await github.createPull({ title, body, head: branch, base }).catch(async (error) => {
        const made = await github.findPull(branch, base);
        if (!made) throw error;
        return made;
      }));
    state.current = { ...state.current!, stage: 'published', prNumber: pull.number };
    save();
    await finish(issue, sessionId);
  }

  async function waitForCi(number: number, sha: string): Promise<'green' | 'red' | 'pending'> {
    enter(`Waiting for CI on PR #${number}`);
    const deadline = Date.now() + config.ciWaitMinutes * WAIT_MINUTE;
    for (;;) {
      const verdict = ciVerdict(await github.checkRuns(sha), config.ciJobs);
      if (verdict !== 'pending' || Date.now() >= deadline) return verdict;
      await sleep(WAIT_MINUTE / 3);
    }
  }

  async function settledPull(number: number, sha: string) {
    for (let tries = 1; ; tries += 1) {
      const pull = await github.pull(number);
      if (pull.merged || pull.state === 'closed' || pull.head.sha === sha || tries === 6) {
        return pull;
      }
      await sleep(WAIT_MINUTE / 6);
    }
  }

  async function repairCi(issue: Issue, tree: string, sessionId: string): Promise<boolean> {
    const { prNumber, sha } = state.current!;
    enter(`Repairing CI on PR #${prNumber}`);
    const logs = await github.failedLogs(sha);
    const answer = await ask('build', tree, gatePrompt(logs), BUILD_SCHEMA, sessionId);
    const shots = join(places.shots, `issue-${issue.number}`);
    const passed = await landInTree(issue, tree, shots, answer, 'Fix the CI failure');
    if (passed === null) return false;
    const { branch, sha: fixed, body } = state.current!;
    if (!(await pushOver(branch, fixed))) {
      await park(issue, `PR #${prNumber} changed after its review, so the loop left it open.`);
      return false;
    }
    await github.editPull(prNumber!, body);
    state.current = { ...state.current!, stage: 'published' };
    save();
    return true;
  }

  async function mergePull(issue: Issue, number: number, sha: string): Promise<void> {
    const title = `[#${issue.number}] ${issue.title} (#${number})`;
    try {
      const { merged } = await github.merge(number, sha, title);
      if (!merged) throw new InfraError(`GitHub did not merge PR #${number}`);
    } catch (error) {
      if (!(await github.pull(number)).merged) throw error;
    }
  }

  async function finish(issue: Issue, sessionId: string | null): Promise<void> {
    const number = state.current!.prNumber!;
    const tree = join(places.trees, `issue-${issue.number}`);
    const pull = await settledPull(number, state.current!.sha);
    if (!pull.merged) {
      if (pull.state === 'closed') {
        await park(issue, `PR #${number} was closed without merging, so the loop let it go.`);
        return;
      }
      if (pull.head.sha !== state.current!.sha) {
        await park(issue, `PR #${number} changed after its review, so the loop left it open.`);
        return;
      }
      let verdict = await waitForCi(number, state.current!.sha);
      if (verdict === 'red' && sessionId && existsSync(tree)) {
        if (!(await repairCi(issue, tree, sessionId))) return;
        verdict = await waitForCi(number, state.current!.sha);
      }
      if (verdict === 'red') throw new TicketFailed(`CI on PR #${number} is red.`);
      const now = await github.pull(number);
      if (verdict === 'pending') {
        if (now.mergeable === false) throw new TicketFailed(`PR #${number} has conflicts.`);
        throw new InfraError(`CI on PR #${number} is not finishing.`);
      }
      if (now.state === 'closed') {
        await park(issue, `PR #${number} was closed without merging, so the loop let it go.`);
        return;
      }
      const fresh = (await readControl()).issues.find((item) => item.number === issue.number);
      if (!fresh) {
        log(`#${issue.number} was closed while it was being built, so PR #${number} stays open`);
        state.current = null;
        save();
        return;
      }
      const { sha } = state.current!;
      const { kind } = await inspect(places.repo, sha);
      if (kind === 'forbidden') throw new TicketFailed('It changes files the loop must leave.');
      state.current!.isDevice = kind === 'device' || fresh.labels.includes(LABEL.device);
      save();
      if (state.current!.isDevice) await github.addLabels(number, [LABEL.device]);
      else await mergePull(issue, number, sha);
    }
    await github.addLabels(issue.number, [LABEL.done]);
    const { isDevice, branch, looks = [] } = state.current!;
    state.finished.push({
      number: issue.number,
      title: issue.title,
      pr: number,
      at: new Date().toISOString(),
      isDevice,
    });
    if (looks.length > 0) {
      state.pendingScreens.push({ number: issue.number, title: issue.title, pr: number, looks });
    }
    state.current = null;
    state.failuresInARow = 0;
    save();
    log(`Finished #${issue.number} with PR #${number}`);
    await showScreens();
    if (isDevice) return;
    const shots = join(places.shots, `issue-${issue.number}`);
    if (existsSync(shots)) {
      rmSync(baseShots, { recursive: true, force: true });
      cpSync(shots, baseShots, { recursive: true });
    }
    keepAsBase(join(tree, 'dist'));
    await tryGit(places.repo, 'push', 'origin', '--delete', branch);
    delete state.pushed[branch];
    save();
    await openLandingPull();
  }

  async function openLandingPull(): Promise<void> {
    try {
      const open = new Set((await github.openIssues()).map((issue) => issue.number));
      const body = landingBody(state.finished.filter((item) => open.has(item.number)));
      const existing = await github.findPull(base, 'main');
      if (existing) {
        await github.editPull(existing.number, body);
        return;
      }
      await github.createPull({
        title: `Loop: what it finished since ${state.startedAt.slice(0, 10)}`,
        body,
        head: base,
        base: 'main',
        draft: true,
      });
    } catch (error) {
      if (!(error instanceof InfraError)) throw error;
      log(`The landing PR could not be updated: ${error.message.slice(0, 200)}`);
    }
  }

  async function noteLandedDevicePulls(): Promise<void> {
    const waiting = state.finished.filter((item) => item.isDevice);
    for (const item of waiting) {
      if ((await github.pull(item.pr)).merged) item.isDevice = false;
    }
    if (waiting.every((item) => item.isDevice)) return;
    save();
    await openLandingPull();
  }

  async function onTicket(issue: Issue, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (!(error instanceof TicketFailed) && !isRefusal(error)) throw error;
      await fail(issue, (error as Error).message);
    } finally {
      await dropTree(issue.number).catch((error: Error) => log(error.message));
    }
  }

  async function askOrSkip(
    role: WorkerRole,
    prompt: string,
    schema: object,
  ): Promise<Answer | null> {
    try {
      return await ask(role, places.repo, prompt, schema);
    } catch (error) {
      if (!(error instanceof TicketFailed)) throw error;
      log(`Skipped: ${error.message}`);
      return null;
    }
  }

  async function rank(ready: Issue[], control: Control): Promise<void> {
    const key = createHash('sha1')
      .update(JSON.stringify([control, ready.map((issue) => issue.number)]))
      .digest('hex');
    if (state.queueKey === key) return;
    if (ready.length < 2 && !control.focus && !control.offLimits) {
      Object.assign(state, { order: [], held: [], queueKey: key });
      return;
    }
    const known = new Set(state.order);
    if (
      state.focusKey === JSON.stringify(control) &&
      ready.every((issue) => known.has(issue.number))
    ) {
      state.queueKey = key;
      return;
    }
    enter('Ranking the queue');
    const prompt = orderPrompt(rules('order'), control, ready);
    const answer = await askOrSkip('order', prompt, ORDER_SCHEMA);
    if (answer === null) {
      state.queueKey = key;
      return;
    }
    const { order, hold } = answer.output as { order: number[]; hold: number[] };
    Object.assign(state, { order, held: hold, queueKey: key });
    save();
  }

  async function scout(control: Control): Promise<Outcome> {
    const lens = nextLens(state, config);
    if (lens === null) {
      if (!config.isIdleWhenDone) {
        throw new StopLoop('The queue is empty and the scouts found nothing more worth doing.');
      }
      if (state.phase !== OUT_OF_WORK) enter(OUT_OF_WORK);
      await publishStatus();
      return 'idle';
    }
    enter(`Scouting: ${lens}`);
    await publishStatus();
    const limit = Math.min(config.maxTicketsPerScout, config.maxTicketsPerRun - state.filed.length);
    const known = await github.recentTitles();
    const titles = known.map((item) => item.title);
    const ours = known.filter((item) => item.author === config.owner).map((item) => item.title);
    await install(places.repo);
    const prompt = scoutPrompt(rules('scout'), lens, control, ours, state.leads, limit);
    const answer = await askOrSkip('scout', prompt, SCOUT_SCHEMA);
    const found = (answer?.output as { tickets: Ticket[] } | undefined)?.tickets ?? [];
    const tickets = newTickets(found, titles, limit);
    for (const ticket of tickets) {
      const body = `${ticket.body}\n\nFound by the loop's ${lens} scout.`;
      const labels = ticketLabels(ticket);
      const created = await github.createIssue(ticket.title, body, labels);
      if (!labels.includes(LABEL.queue)) {
        const { title, pitch } = ticket;
        state.pendingIdeas.push({ number: created.number, title, pitch });
      }
      state.filed.push({ number: created.number, title: ticket.title, lens });
      save();
    }
    await offerIdeas();
    const runs = (state.scouts[lens]?.runs ?? 0) + 1;
    state.scouts[lens] = { runs, isDry: tickets.length === 0 };
    save();
    log(`The ${lens} scout filed ${tickets.length} tickets`);
    return 'worked';
  }

  async function offerIdeas(): Promise<void> {
    if (state.pendingIdeas.length === 0) return;
    const desk = await deskOf(LABEL.ideas, 'Ideas: yes or no', ideasBody([]));
    const listed = readIdeas(await github.issueBody(desk.number));
    const isListed = (idea: Idea) => listed.some((entry) => entry.number === idea.number);
    const added = state.pendingIdeas.filter((idea) => !isListed(idea)).map(ideaEntry);
    await github.editIssue(desk.number, {
      body: ideasBody([...listed.map((entry) => entry.text), ...added]),
    });
    state.pendingIdeas = [];
    save();
  }

  async function takeIdeaAnswers(issues: Issue[]): Promise<boolean> {
    const desk = issues.find((issue) => issue.labels.includes(LABEL.ideas));
    if (!desk) return false;
    const entries = readIdeas(desk.body);
    const waiting = new Set(issues.map((issue) => issue.number));
    for (const { number, answer } of entries) {
      if (answer === null || !waiting.delete(number)) continue;
      log(`#${number} got a ${answer}`);
      if (answer === 'yes') {
        await github.addLabels(number, ['ready-for-agent', LABEL.queue]);
        await github.removeLabel(number, LABEL.triage);
      } else {
        await github.editIssue(number, { state: 'closed', state_reason: 'not_planned' });
      }
    }
    const settled = new Set(
      entries.map((entry) => entry.number).filter((number) => !waiting.has(number)),
    );
    if (settled.size === 0) return false;
    const left = readIdeas(await github.issueBody(desk.number))
      .filter((entry) => !settled.has(entry.number))
      .map((entry) => entry.text);
    await github.editIssue(desk.number, { body: ideasBody(left) });
    return true;
  }

  async function takeScreenReplies(issues: Issue[]): Promise<boolean> {
    const desk = issues.find((issue) => issue.labels.includes(LABEL.screens));
    if (!desk) return false;
    const replies = screenReplies(desk);
    for (const reply of replies) {
      const { title, body } = replyTicket(desk, reply);
      const made = issues.find((issue) => issue.title === title && issue.body === body);
      const labels = ['ready-for-agent', LABEL.queue];
      const { number } = made ?? (await github.createIssue(title, body, labels));
      await github.comment(desk.number, queuedNote(number, reply));
    }
    return replies.length > 0;
  }

  async function takeBackAnswered(issues: Issue[]): Promise<void> {
    for (const issue of answeredIssues(issues, state)) {
      log(`#${issue.number} was answered, so it goes back in the queue`);
      await github.removeLabel(issue.number, LABEL.parked);
      issue.labels = issue.labels.filter((label) => label !== LABEL.parked);
      delete state.parked[issue.number];
      delete state.attempts[issue.number];
      save();
    }
  }

  async function tick(): Promise<Outcome> {
    await waitForUsage();
    const { control, issues } = await readControl();
    await syncBase();
    const focusKey = JSON.stringify(control);
    if (state.focusKey !== focusKey) {
      state.scouts = {};
      state.queueKey = '';
      state.order = [];
    }
    await takeBackAnswered(issues);
    await noteLandedDevicePulls();
    await showScreens();
    await offerIdeas();
    const hasIdeaAnswers = await takeIdeaAnswers(issues);
    const hasReplies = await takeScreenReplies(issues);
    if (hasIdeaAnswers || hasReplies) return 'worked';
    const current = issues.find((issue) => issue.number === state.current?.number);
    const resume = {
      split: () => split(current!),
      publish: () => publish(current!, null),
      finish: () => finish(current!, null),
      none: null,
      restart: null,
    }[resumePoint(state.current)];
    if (current && resume) {
      await onTicket(current, resume);
      return 'worked';
    }
    state.current = null;
    const ready = queue(issues, state);
    await rank(ready, control);
    state.focusKey = focusKey;
    save();
    const next = pickNext(ready, control.order, state.order, state.held);
    waiting = next ? ready.length - 1 : ready.length;
    if (!next) return scout(control);
    enter(`Building #${next.number} ${next.title}`);
    await publishStatus();
    await onTicket(next, () => build(next, control));
    return 'worked';
  }

  return { tick, checkBase, publishStatus, readControl, syncBase, save, log, enter };
}

export class Paused extends Error {}
