import {
  LABEL,
  LOOP_MARK,
  answeredIssues,
  branchName,
  ciVerdict,
  classifyChange,
  decideUsage,
  ideaEntry,
  ideasBody,
  isApproval,
  isSameTicket,
  isTestable,
  linesChanged,
  newState,
  newTickets,
  nextLens,
  parseControl,
  pickNext,
  queue,
  queuedNote,
  readIdeas,
  readUsage,
  resumePoint,
  screenReplies,
  statusReport,
  testFindings,
  ticketLabels,
  trustedIssue,
} from './logic.ts';
import type { Issue, Ticket, Usage } from './types.ts';

const NOW = Date.parse('2026-12-25T00:00:00Z');
const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

function issue(number: number, changes: Partial<Issue> = {}): Issue {
  return {
    number,
    title: `Ticket ${number}`,
    body: '',
    state: 'OPEN',
    author: 'owner',
    editor: null,
    labels: [LABEL.queue],
    comments: [],
    ...changes,
  };
}

const numbers = (issues: Issue[]) => issues.map((item) => item.number);

describe('who the loop listens to', () => {
  const said = (author: string, editor: string | null = null) => ({
    author,
    editor,
    body: author,
    at: '2026-12-25T00:00:00Z',
  });

  it('drops an issue somebody else wrote or edited', () => {
    expect(trustedIssue(issue(1, { author: 'stranger' }), 'owner')).toBeNull();
    expect(trustedIssue(issue(1, { editor: 'stranger' }), 'owner')).toBeNull();
    expect(trustedIssue(issue(1, { editor: 'owner' }), 'owner')).not.toBeNull();
  });

  it('keeps only the owner’s own comments', () => {
    const mixed = issue(1, {
      comments: [said('owner'), said('stranger'), said('owner', 'stranger')],
    });
    expect(trustedIssue(mixed, 'owner')?.comments).toEqual([said('owner')]);
  });
});

describe('the control issue', () => {
  it('reads each section and the pinned order', () => {
    const body =
      '## Focus\r\nCalmer page.\r\n\r\n## Off limits\nCalendar\n## Order\n#12, then #7\n';
    expect(parseControl(body)).toEqual({
      focus: 'Calmer page.',
      offLimits: 'Calendar',
      order: [12, 7],
    });
  });

  it('is empty when a section is missing', () => {
    expect(parseControl('just words')).toEqual({ focus: '', offLimits: '', order: [] });
  });
});

describe('the queue', () => {
  it('holds back unlabelled, parked, done and blocked tickets', () => {
    const state = newState(NOW, 7);
    const issues = [
      issue(1),
      issue(2, { labels: [] }),
      issue(3, { labels: [LABEL.queue, LABEL.parked] }),
      issue(4, { labels: [LABEL.queue, LABEL.done] }),
      issue(5, { body: 'Blocked by: #1' }),
      issue(6, { body: 'Blocked by: #99' }),
      issue(7, {
        comments: [{ author: 'owner', editor: null, body: 'Blocked by: #1', at: '' }],
      }),
    ];
    expect(numbers(queue(issues, state))).toEqual([1, 6]);
  });

  it('releases a ticket once its blocker is in the loop branch', () => {
    const state = newState(NOW, 7);
    state.finished.push({ number: 1, title: '', pr: 9, at: '', isDevice: false });
    const issues = [issue(1), issue(5, { body: 'Blocked by: #1' })];
    expect(numbers(queue(issues, state))).toEqual([5]);
    state.finished[0]!.isDevice = true;
    expect(numbers(queue(issues, state))).toEqual([]);
  });

  it('takes pinned tickets first, then the ranking, then bugs, then age', () => {
    const issues = [issue(1), issue(2, { labels: ['loop', 'bug'] }), issue(3), issue(4)];
    expect(pickNext(issues, [4], [3], [])?.number).toBe(4);
    expect(pickNext(issues, [], [3], [])?.number).toBe(3);
    expect(pickNext(issues, [], [], [])?.number).toBe(2);
    expect(pickNext(issues, [], [], [2])?.number).toBe(1);
    expect(pickNext(issues, [2], [], [2])?.number).toBe(2);
    expect(pickNext([], [1], [1], [])).toBeNull();
  });

  it('takes a parked ticket back after a reply, not after its own note', () => {
    const state = newState(NOW, 7);
    state.parked[1] = { at: '2026-12-25T00:00:00Z', reason: '' };
    const labels = [LABEL.queue, LABEL.parked];
    const comment = (body: string, at: string) =>
      issue(1, { labels, comments: [{ author: 'owner', editor: null, body, at }] });
    const later = '2026-12-25T01:00:00Z';
    expect(answeredIssues([comment(`${LOOP_MARK} parked`, later)], state)).toEqual([]);
    expect(answeredIssues([comment('Blue', '2026-12-24T00:00:00Z')], state)).toEqual([]);
    expect(numbers(answeredIssues([comment('Blue', later)], state))).toEqual([1]);
    expect(numbers(answeredIssues([issue(1)], state))).toEqual([1]);
  });

  it('reads the parking time from its own note when it forgot it', () => {
    const state = newState(NOW, 7);
    const labels = [LABEL.queue, LABEL.parked];
    const said = (body: string, at: string) => ({ author: 'owner', editor: null, body, at });
    const note = said(`${LOOP_MARK} parked`, '2026-12-25T00:00:00Z');
    const reply = said('Blue', '2026-12-25T01:00:00Z');
    const parked = (...comments: Issue['comments']) => issue(1, { labels, comments });
    expect(numbers(answeredIssues([parked(note, reply)], state))).toEqual([1]);
    expect(answeredIssues([parked(note)], state)).toEqual([]);
    expect(answeredIssues([parked(reply)], state)).toEqual([]);
  });
});

describe('what a change needs', () => {
  const rules = {
    forbiddenPaths: ['scripts/loop/', 'CLAUDE.md'],
    devicePaths: ['modules/', 'app.json'],
    deviceImports: ['expo-haptics', 'modules'],
  };
  const file = (path: string, content = '') => ({ path, content });

  it.each([
    ['forbidden', [file('src/a.tsx'), file('scripts/loop/config.json')]],
    ['device', [file('src/a.tsx'), file('app.json')]],
    ['device', [file('src/lib/buzz.ts', "import * as Haptics from 'expo-haptics';")]],
    ['device', [file('src/lib/buzz.ts', "const load = () => import('expo-haptics');")]],
    ['device', [file('src/lib/zoom.ts', "import Zoom from '../../modules/zoom-menu';")]],
    ['screen', [file('src/components/ui/form.tsx', "import a from '@/lib/modules';")]],
    ['screen', [file('src/constants/theme.ts')]],
    ['neither', [file('src/lib/dates.ts'), file('src/lib/form.test.tsx')]],
    ['neither', [file('src/lib/buzz.test.ts', "import * as Haptics from 'expo-haptics';")]],
    ['neither', [file('docs/CLAUDE.md'), file('src/app.json')]],
  ] as const)('is %s', (kind, files) => {
    expect(classifyChange([...files], rules)).toBe(kind);
  });
});

describe('usage limits', () => {
  const limits = { stopAtWeeklyPercent: 95, pauseAtSessionPercent: 92 };
  const spent = (percent: number, inHours: number, isRejected = false) => ({
    percent,
    resetsAt: NOW + inHours * HOUR,
    isRejected,
  });
  const decide = (usage: Usage) => decideUsage(usage, limits, NOW, NOW + WEEK);

  it('goes while there is room, and before anything was read', () => {
    expect(decide({ session: null, weekly: null })).toEqual({ action: 'go' });
    expect(decide({ session: spent(91, 3), weekly: spent(94, 90) })).toEqual({ action: 'go' });
  });

  it('waits out a spent session', () => {
    const until = NOW + 3 * HOUR;
    expect(decide({ session: spent(92, 3), weekly: null })).toEqual({ action: 'sleep', until });
    expect(decide({ session: spent(10, 3, true), weekly: null })).toEqual({
      action: 'sleep',
      until,
    });
  });

  it('forgets a window that has already reset', () => {
    expect(decide({ session: spent(100, -1, true), weekly: null })).toEqual({ action: 'go' });
  });

  it('stops on a spent week unless it resets before the run ends', () => {
    expect(decide({ session: null, weekly: spent(95, 200) }).action).toBe('stop');
    expect(decide({ session: null, weekly: spent(95, 60) })).toEqual({
      action: 'sleep',
      until: NOW + 60 * HOUR,
    });
  });

  it('reads the windows a worker reports', () => {
    const seconds = NOW / 1000;
    const info = {
      status: 'rejected',
      rateLimitType: 'five_hour',
      resetsAt: seconds + 60,
      unifiedWindows: {
        five_hour: { utilization: 1, resetsAt: seconds + 60, status: 'rejected' },
        seven_day: { utilization: 0.4, resetsAt: seconds + 9000, status: 'allowed' },
      },
    };
    expect(readUsage(info, { session: null, weekly: null })).toEqual({
      session: { percent: 100, resetsAt: NOW + 60_000, isRejected: true },
      weekly: { percent: 40, resetsAt: NOW + 9_000_000, isRejected: false },
    });
  });

  it('reads a bare weekly rejection and keeps the session it knew', () => {
    const session = spent(20, 2);
    const info = { status: 'rejected', rateLimitType: 'seven_day', resetsAt: NOW / 1000 + 60 };
    expect(readUsage(info, { session, weekly: null })).toEqual({
      session,
      weekly: { percent: 100, resetsAt: NOW + 60_000, isRejected: true },
    });
  });
});

describe('scouting', () => {
  const rules = { lenses: ['bugs', 'tests'], maxScoutsPerLens: 2, maxTicketsPerRun: 3 };
  const filed = (count: number) =>
    Array.from({ length: count }, (_, number) => ({ number, title: '', lens: 'bugs' }));

  it('takes turns, skips dry lenses, and ends', () => {
    expect(nextLens({ scouts: {}, filed: [] }, rules)).toBe('bugs');
    expect(nextLens({ scouts: { bugs: { runs: 1, isDry: false } }, filed: [] }, rules)).toBe(
      'tests',
    );
    const bugsLeft = { bugs: { runs: 1, isDry: false }, tests: { runs: 1, isDry: true } };
    expect(nextLens({ scouts: bugsLeft, filed: [] }, rules)).toBe('bugs');
    const none = { bugs: { runs: 2, isDry: false }, tests: { runs: 1, isDry: true } };
    expect(nextLens({ scouts: none, filed: [] }, rules)).toBeNull();
    expect(nextLens({ scouts: {}, filed: filed(3) }, rules)).toBeNull();
  });

  const ticket = (title: string, changes: Partial<Ticket> = {}): Ticket => ({
    title,
    body: '',
    kind: 'polish',
    needsDevice: false,
    pitch: '',
    ...changes,
  });

  it('drops a ticket already known under nearly the same title', () => {
    expect(
      isSameTicket(
        'Hover styling does nothing in the Mac app',
        'Mac app hover styling does nothing',
      ),
    ).toBe(true);
    expect(isSameTicket('Pause a recurring goal', 'Rename a recurring goal')).toBe(false);
    const found = [ticket('Pause a goal'), ticket('Fix the footer'), ticket('Fix the footer!')];
    expect(newTickets(found, ['Pause a goal'], 5).map((item) => item.title)).toEqual([
      'Fix the footer',
    ]);
  });

  it('queues only what it may build alone', () => {
    expect(ticketLabels(ticket('a', { kind: 'bug' }))).toEqual(['ready-for-agent', 'loop', 'bug']);
    expect(ticketLabels(ticket('a', { needsDevice: true }))).toEqual(['ready-for-agent']);
    expect(ticketLabels(ticket('a', { kind: 'idea' }))).toEqual(['needs-triage']);
  });
});

describe('publishing', () => {
  it('names a branch git accepts', () => {
    expect(branchName({ number: 7, title: '  Fix: “Later” & more…  ' })).toBe(
      'loop-7/fix-later-more',
    );
    expect(branchName({ number: 7, title: '…' })).toBe('loop-7/change');
  });

  const job = (name: string, conclusion: string | null, slug = 'github-actions') => ({
    name,
    status: conclusion ? 'completed' : 'in_progress',
    conclusion,
    app: { slug },
  });

  it('needs every CI job green and ignores other apps', () => {
    const jobs = ['checks', 'web-build'];
    expect(ciVerdict([], jobs)).toBe('pending');
    expect(ciVerdict([job('checks', 'success')], jobs)).toBe('pending');
    expect(ciVerdict([job('checks', null), job('web-build', 'failure')], jobs)).toBe('red');
    const green = [
      job('checks', 'success'),
      job('web-build', 'success'),
      job('checks', null, 'bot'),
    ];
    expect(ciVerdict(green, jobs)).toBe('green');
  });

  it('picks up after a crash where the work was saved', () => {
    const current = {
      number: 1,
      title: '',
      branch: '',
      isDevice: false,
      prNumber: null,
      sha: 'abc',
      body: '',
      split: null,
    };
    expect(resumePoint(null)).toBe('none');
    expect(resumePoint({ ...current, stage: 'building' })).toBe('restart');
    expect(resumePoint({ ...current, stage: 'reviewed' })).toBe('publish');
    const split = { slices: [{ title: 'a', body: '' }], made: [] };
    expect(resumePoint({ ...current, stage: 'splitting', split })).toBe('split');
    expect(resumePoint({ ...current, stage: 'published', prNumber: 3 })).toBe('finish');
  });
});

describe('the status comment', () => {
  it('says how many tickets are waiting, and nothing when the queue is unread', () => {
    const state = newState(NOW, 7);
    expect(statusReport(state, 3, NOW)).toContain(' · 3 waiting in the queue · ');
    expect(statusReport(state, null, NOW)).not.toContain('waiting in the queue');
  });
});

describe('testing a change in the browser', () => {
  it('tries anything that ships in the app, and nothing else', () => {
    expect(isTestable(['src/features/goals/logic/edit.ts'])).toBe(true);
    expect(isTestable(['src/features/goals/logic/edit.test.ts', 'CONTEXT.md'])).toBe(false);
    expect(isTestable(['scripts/loop/logic.ts'])).toBe(false);
  });

  it('reports what came and went on the page, counting repeats', () => {
    expect(linesChanged(['check', 'check', 'title'], ['check', 'title', 'new'])).toEqual([
      '+ new',
      '- check',
    ]);
    expect(linesChanged(['a', 'b'], ['b', 'a'])).toEqual([]);
  });

  it('sends only failures back to the builder', () => {
    const result = { what: 'Tap Add', expect: 'a new line', seen: 'nothing' };
    const findings = testFindings([
      { ...result, verdict: 'pass' },
      { ...result, verdict: 'blocked' },
      { ...result, verdict: 'fail' },
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.problem).toBe('Tap Add should give: a new line');
  });
});

describe('the yes or no list', () => {
  const swipe = ideaEntry({
    number: 201,
    title: 'Swipe between days',
    pitch: 'Turn with a flick.',
  });
  const hold = ideaEntry({ number: 200, title: 'Long-press a check', pitch: 'One tap less.' });
  const answers = (body: string) => readIdeas(body).map(({ number, answer }) => [number, answer]);

  it('reads back what it wrote, undecided', () => {
    const body = ideasBody([swipe, hold]);
    expect(answers(body)).toEqual([
      [201, null],
      [200, null],
    ]);
    expect(ideasBody(readIdeas(body).map((entry) => entry.text))).toBe(body);
  });

  it('reads each tick under its own idea', () => {
    const yes = swipe.replace('[ ] Yes', '[x] Yes');
    const no = hold.replace('[ ] No', '[X] No');
    expect(answers(ideasBody([yes, no]).replace(/\n/g, '\r\n'))).toEqual([
      [201, 'yes'],
      [200, 'no'],
    ]);
  });

  it('takes both boxes ticked as undecided', () => {
    expect(answers(swipe.replace('[ ] Yes', '[x] Yes').replace('[ ] No', '[x] No'))).toEqual([
      [201, null],
    ]);
  });
});

describe('replies to the screenshots', () => {
  it('tells praise from a request', () => {
    for (const praise of [
      '👍',
      'Looks good!',
      'All good',
      'These look great',
      'ok, thanks',
      '#150 looks good',
    ]) {
      expect(isApproval(praise)).toBe(true);
    }
    for (const request of [
      'The label is too small',
      'Good, but the gap under the title is too big',
      'Fine except dark mode',
      'No',
    ]) {
      expect(isApproval(request)).toBe(false);
    }
  });

  it('skips its own comments and the ones already handled', () => {
    const comment = (body: string, at: string) => ({ author: 'owner', editor: null, body, at });
    const desk = issue(9, {
      comments: [
        comment(`${LOOP_MARK}\n### #1 A change`, '1'),
        comment('Too big', '2'),
        comment(queuedNote(12, { at: '2' }), '3'),
        comment('Looks good', '4'),
        comment('Too red', '5'),
      ],
    });
    expect(screenReplies(desk)).toEqual([{ at: '5', text: 'Too red' }]);
  });
});
