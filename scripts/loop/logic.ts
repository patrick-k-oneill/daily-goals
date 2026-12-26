import type {
  Config,
  Control,
  Current,
  Finding,
  Idea,
  Issue,
  State,
  TestResult,
  Ticket,
  Usage,
  UsageDecision,
  UsageWindow,
} from './types.ts';

export const LABEL = {
  queue: 'loop',
  parked: 'loop-parked',
  done: 'loop-done',
  device: 'needs-device-test',
  control: 'loop-control',
  paused: 'loop-paused',
  screens: 'loop-screens',
  ideas: 'loop-ideas',
  triage: 'needs-triage',
} as const;

export const LOOP_MARK = '<!-- loop -->';

const HOUR = 3_600_000;

export function newState(now: number, runDays: number): State {
  return {
    startedAt: new Date(now).toISOString(),
    until: new Date(now + runDays * 24 * HOUR).toISOString(),
    phase: 'starting',
    current: null,
    attempts: {},
    parked: {},
    finished: [],
    pushed: {},
    filed: [],
    scouts: {},
    failuresInARow: 0,
    errorsInARow: 0,
    notice: null,
    lastFailure: {},
    leads: [],
    queueKey: '',
    order: [],
    held: [],
    focusKey: '',
    usage: { session: null, weekly: null },
    calls: 0,
    costUsd: 0,
    statusCommentId: null,
    statusIssue: null,
    pendingIdeas: [],
    pendingScreens: [],
    stopReason: null,
  };
}

function wroteIt(item: { author: string; editor: string | null }, owner: string): boolean {
  return item.author === owner && (item.editor === null || item.editor === owner);
}

export function trustedIssue(issue: Issue, owner: string): Issue | null {
  if (!wroteIt(issue, owner)) return null;
  return { ...issue, comments: issue.comments.filter((comment) => wroteIt(comment, owner)) };
}

function section(body: string, heading: string): string {
  const lines = body.replace(/\r/g, '').split('\n');
  const start = lines.findIndex(
    (line) => /^##\s/.test(line) && line.slice(2).trim().toLowerCase() === heading,
  );
  if (start === -1) return '';
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
}

export function parseControl(body: string): Control {
  return {
    focus: section(body, 'focus'),
    offLimits: section(body, 'off limits'),
    order: [...section(body, 'order').matchAll(/#(\d+)/g)].map((match) => Number(match[1])),
  };
}

function blockers(issue: Issue): number[] {
  return [issue.body, ...issue.comments.map((comment) => comment.body)]
    .flatMap((text) => text.split('\n'))
    .filter((line) => /^\s*(\*\*)?blocked by:?/i.test(line))
    .flatMap((line) => [...line.matchAll(/#(\d+)/g)].map((match) => Number(match[1])));
}

function hasReplySince(issue: Issue, at: string): boolean {
  return issue.comments.some(
    (comment) => !comment.body.includes(LOOP_MARK) && Date.parse(comment.at) > Date.parse(at),
  );
}

export function answeredIssues(issues: Issue[], state: State): Issue[] {
  return issues.filter((issue) => {
    const isLabelled = issue.labels.includes(LABEL.parked);
    const parked = state.parked[issue.number];
    if (parked !== undefined) return !isLabelled || hasReplySince(issue, parked.at);
    const note = issue.comments.findLast((comment) => comment.body.includes(LOOP_MARK));
    return isLabelled && note !== undefined && hasReplySince(issue, note.at);
  });
}

export function queue(issues: Issue[], state: State): Issue[] {
  const open = new Set(issues.map((issue) => issue.number));
  const finished = new Set(state.finished.map((item) => item.number));
  const inLoop = new Set(
    state.finished.filter((item) => !item.isDevice).map((item) => item.number),
  );
  return issues.filter(
    (issue) =>
      issue.labels.includes(LABEL.queue) &&
      !issue.labels.includes(LABEL.parked) &&
      !issue.labels.includes(LABEL.done) &&
      !finished.has(issue.number) &&
      state.parked[issue.number] === undefined &&
      !blockers(issue).some((number) => open.has(number) && !inLoop.has(number)),
  );
}

export function pickNext(
  ready: Issue[],
  pinned: number[],
  ranked: number[],
  held: number[],
): Issue | null {
  const allowed = ready.filter(
    (issue) => pinned.includes(issue.number) || !held.includes(issue.number),
  );
  const place = (issue: Issue): [number, number, number, number] => [
    pinned.includes(issue.number) ? pinned.indexOf(issue.number) : Infinity,
    ranked.includes(issue.number) ? ranked.indexOf(issue.number) : Infinity,
    issue.labels.includes('bug') ? 0 : 1,
    issue.number,
  ];
  const sorted = [...allowed].sort((a, b) => {
    const left = place(a);
    const right = place(b);
    const index = left.findIndex((value, at) => value !== right[at]);
    return index === -1 ? 0 : left[index]! < right[index]! ? -1 : 1;
  });
  return sorted[0] ?? null;
}

export function branchName(issue: Pick<Issue, 'number' | 'title'>): string {
  const slug = issue.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '');
  return `loop-${issue.number}/${slug || 'change'}`;
}

function isUnder(path: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) =>
    prefix.endsWith('/') ? path.startsWith(prefix) : path === prefix,
  );
}

export type ChangedFile = { path: string; content: string };
export type ChangeKind = 'forbidden' | 'device' | 'screen' | 'neither';

export function classifyChange(
  files: ChangedFile[],
  config: Pick<Config, 'forbiddenPaths' | 'devicePaths' | 'deviceImports'>,
): ChangeKind {
  if (files.some((file) => isUnder(file.path, config.forbiddenPaths))) return 'forbidden';
  const loads = config.deviceImports.map(
    (name) => new RegExp(`(from|import|require)\\s*\\(?\\s*['"]((\\.\\.?/)+)?${name}(/|['"])`),
  );
  const importsDevice = (file: ChangedFile) =>
    !/\.test\.tsx?$/.test(file.path) && loads.some((load) => load.test(file.content));
  if (files.some((file) => isUnder(file.path, config.devicePaths) || importsDevice(file))) {
    return 'device';
  }
  const isScreen = (path: string) =>
    path.startsWith('src/') && !/\.test\.tsx?$/.test(path) && /\.tsx$|theme\.ts$/.test(path);
  return files.some((file) => isScreen(file.path)) ? 'screen' : 'neither';
}

function toWindow(raw: unknown, isRejected: boolean): UsageWindow | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { utilization, resetsAt, status } = raw as Record<string, unknown>;
  if (typeof resetsAt !== 'number') return null;
  const share = typeof utilization === 'number' ? utilization : 0;
  return {
    percent: Math.round((share > 1.5 ? share : share * 100) * 10) / 10,
    resetsAt: resetsAt * 1000,
    isRejected: isRejected || status === 'rejected',
  };
}

export function readUsage(info: unknown, previous: Usage): Usage {
  if (typeof info !== 'object' || info === null) return previous;
  const { status, resetsAt, rateLimitType, unifiedWindows } = info as Record<string, unknown>;
  const windows = (unifiedWindows ?? {}) as Record<string, unknown>;
  const isWeekly = typeof rateLimitType === 'string' && rateLimitType.startsWith('seven_day');
  const isRejected = status === 'rejected';
  const claimed = { utilization: isRejected ? 1 : undefined, resetsAt, status };
  const session = toWindow(windows.five_hour, isRejected && !isWeekly);
  const weekly = toWindow(windows.seven_day, isRejected && isWeekly);
  return {
    session: session ?? (isWeekly ? null : toWindow(claimed, isRejected)) ?? previous.session,
    weekly: weekly ?? (isWeekly ? toWindow(claimed, isRejected) : null) ?? previous.weekly,
  };
}

export function decideUsage(
  usage: Usage,
  config: Pick<Config, 'stopAtWeeklyPercent' | 'pauseAtSessionPercent'>,
  now: number,
  until: number,
): UsageDecision {
  const isSpent = (window: UsageWindow | null, limit: number) =>
    window !== null && window.resetsAt > now && (window.isRejected || window.percent >= limit);
  if (isSpent(usage.weekly, config.stopAtWeeklyPercent)) {
    const { percent, resetsAt } = usage.weekly!;
    return resetsAt < until
      ? { action: 'sleep', until: resetsAt }
      : { action: 'stop', reason: `The weekly usage limit is ${percent}% spent.` };
  }
  if (isSpent(usage.session, config.pauseAtSessionPercent)) {
    return { action: 'sleep', until: usage.session!.resetsAt };
  }
  return { action: 'go' };
}

export function nextLens(
  state: Pick<State, 'scouts' | 'filed'>,
  config: Pick<Config, 'lenses' | 'maxScoutsPerLens' | 'maxTicketsPerRun'>,
): string | null {
  if (state.filed.length >= config.maxTicketsPerRun) return null;
  const runsOf = (lens: string) => state.scouts[lens]?.runs ?? 0;
  const candidates = config.lenses.filter(
    (lens) => runsOf(lens) < config.maxScoutsPerLens && !state.scouts[lens]?.isDry,
  );
  return candidates.sort((a, b) => runsOf(a) - runsOf(b))[0] ?? null;
}

function titleWords(title: string): Set<string> {
  return new Set(title.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
}

export function isSameTicket(a: string, b: string): boolean {
  const left = titleWords(a);
  const right = titleWords(b);
  if (left.size === 0 || right.size === 0) return false;
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / Math.min(left.size, right.size) >= 0.8;
}

export function newTickets(found: Ticket[], knownTitles: string[], limit: number): Ticket[] {
  const kept: Ticket[] = [];
  for (const ticket of found) {
    const titles = [...knownTitles, ...kept.map((item) => item.title)];
    if (titles.some((title) => isSameTicket(title, ticket.title))) continue;
    kept.push(ticket);
  }
  return kept.slice(0, limit);
}

export function ticketLabels(ticket: Ticket): string[] {
  if (ticket.kind === 'idea') return [LABEL.triage];
  const kind = ticket.kind === 'bug' ? ['bug'] : [];
  return ticket.needsDevice
    ? ['ready-for-agent', ...kind]
    : ['ready-for-agent', LABEL.queue, ...kind];
}

export function isTestable(paths: string[]): boolean {
  return paths.some((path) => /^src\/.*\.(ts|tsx|css)$/.test(path) && !/\.test\.tsx?$/.test(path));
}

export function linesChanged(before: string[], after: string[]): string[] {
  const left = new Map<string, number>();
  for (const line of before) left.set(line, (left.get(line) ?? 0) + 1);
  const added = after.filter((line) => {
    const count = left.get(line) ?? 0;
    left.set(line, count - 1);
    return count <= 0;
  });
  const removed = [...left].flatMap(([line, count]) =>
    Array.from({ length: Math.max(0, count) }, () => line),
  );
  return [...added.map((line) => `+ ${line}`), ...removed.map((line) => `- ${line}`)];
}

export function testFindings(results: TestResult[]): Finding[] {
  return results
    .filter((result) => result.verdict === 'fail')
    .map((result) => ({
      file: 'the running app',
      problem: `${result.what} should give: ${result.expect}`,
      scenario: `What happened: ${result.seen}`,
    }));
}

const IDEA_HEADING = /^### #(\d+) (.*)$/;

export const IDEAS_INTRO =
  'Tick **Yes** and the loop builds it. Tick **No** and the ticket closes. Leave both empty to decide later.';

export function ideaEntry({ number, title, pitch }: Idea): string {
  return [`### #${number} ${title}`, pitch, '- [ ] Yes\n- [ ] No'].join('\n\n');
}

type IdeaEntry = { number: number; text: string; answer: 'yes' | 'no' | null };

export function readIdeas(body: string): IdeaEntry[] {
  const entries: IdeaEntry[] = [];
  for (const line of body.replace(/\r/g, '').split('\n')) {
    const heading = line.match(IDEA_HEADING);
    if (heading) {
      entries.push({ number: Number(heading[1]), text: line, answer: null });
      continue;
    }
    const entry = entries.at(-1);
    if (!entry) continue;
    entry.text += `\n${line}`;
    const ticked = line.match(/^\s*[-*] \[[xX]\] (Yes|No)\s*$/);
    if (!ticked) continue;
    const answer = ticked[1] === 'Yes' ? 'yes' : 'no';
    entry.answer = entry.answer === null || entry.answer === answer ? answer : null;
  }
  return entries.map((entry) => ({ ...entry, text: entry.text.trim() }));
}

export function ideasBody(entries: string[]): string {
  const list = entries.length > 0 ? entries : ['Nothing to decide right now.'];
  return [IDEAS_INTRO, ...list].join('\n\n');
}

const PRAISE = new Set(
  'good great fine ok okay lgtm nice perfect love approved thanks awesome better'.split(' '),
);
const FILLER = new Set(
  'all both everything it its this that these they the look looks is are very really so much to me you i yes work works'.split(
    ' ',
  ),
);

export function queuedNote(number: number, reply: { at: string }): string {
  return `${LOOP_MARK}\n<!-- reply ${reply.at} -->\n\nQueued as #${number}.`;
}

export function screenReplies(issue: Issue): { at: string; text: string }[] {
  const notes = issue.comments.filter((comment) => comment.body.includes(LOOP_MARK));
  return issue.comments
    .filter((comment) => !notes.includes(comment) && !isApproval(comment.body))
    .filter(({ at }) => !notes.some((note) => note.body.includes(`<!-- reply ${at} -->`)))
    .map((comment) => ({ at: comment.at, text: comment.body.trim() }));
}

export function isApproval(reply: string): boolean {
  const words =
    reply
      .toLowerCase()
      .replace(/(\bpr )?#\d+|['’]/g, '')
      .match(/[\p{L}\d]+/gu) ?? [];
  if (words.length === 0) return /[👍👌✅❤💯🎉]/u.test(reply);
  return (
    words.some((word) => PRAISE.has(word)) &&
    words.every((word) => PRAISE.has(word) || FILLER.has(word))
  );
}

export function resumePoint(
  current: Current | null,
): 'none' | 'restart' | 'split' | 'publish' | 'finish' {
  if (!current) return 'none';
  if (current.stage === 'splitting' && current.split) return 'split';
  if (current.stage === 'reviewed') return 'publish';
  return current.stage === 'published' && current.prNumber !== null ? 'finish' : 'restart';
}

export type CheckRun = {
  name: string;
  status: string;
  conclusion: string | null;
  app: { slug: string };
};

export function ciVerdict(runs: CheckRun[], jobs: string[]): 'pending' | 'green' | 'red' {
  const ours = runs.filter((run) => run.app.slug === 'github-actions' && jobs.includes(run.name));
  if (ours.some((run) => run.status === 'completed' && run.conclusion !== 'success')) return 'red';
  const isGreen = jobs.every((job) =>
    ours.some((run) => run.name === job && run.conclusion === 'success'),
  );
  return isGreen ? 'green' : 'pending';
}

function windowLine(name: string, window: UsageWindow | null): string {
  if (!window) return `- ${name}: not read yet`;
  return `- ${name}: ${window.percent}% used, resets ${new Date(window.resetsAt).toISOString().slice(0, 16)}Z`;
}

export function statusReport(state: State, waiting: number | null, now: number): string {
  const merged = state.finished.filter((item) => !item.isDevice);
  const device = state.finished.filter((item) => item.isDevice);
  const parked = Object.entries(state.parked);
  const list = (lines: string[]) => (lines.length > 0 ? lines.join('\n') : '- none');
  return [
    LOOP_MARK,
    state.stopReason ? `**Stopped.** ${state.stopReason}` : `**Running:** ${state.phase}`,
    '',
    `Updated ${new Date(now).toISOString().slice(0, 16)}Z · started ${state.startedAt.slice(0, 10)}, ends by ${state.until.slice(0, 10)}${waiting === null ? '' : ` · ${waiting} waiting in the queue`} · ${state.calls} worker calls`,
    '',
    ...(state.notice ? [`> ${state.notice}`, ''] : []),
    '### Needs you',
    list(parked.map(([number, item]) => `- #${number}: ${item.reason.split('\n')[0]}`)),
    '',
    '### Waiting for a device test',
    list(device.map((item) => `- #${item.pr} for #${item.number}`)),
    '',
    '### In the loop branch',
    list(merged.map((item) => `- #${item.pr} for #${item.number}`)),
    '',
    '### Usage',
    windowLine('5 hours', state.usage.session),
    windowLine('Week', state.usage.weekly),
  ].join('\n');
}
