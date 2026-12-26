import { LOOP_MARK } from './logic.ts';
import type { BuildOutput } from './schemas.ts';
import type {
  Control,
  Finding,
  Finished,
  Issue,
  Look,
  Shot,
  Step,
  StepReport,
  TestResult,
} from './types.ts';

function block(tag: string, content: string): string {
  return `<${tag}>\n${content.trim() || 'none'}\n</${tag}>`;
}

function guidance(control: Control): string {
  return [block('focus', control.focus), block('off-limits', control.offLimits)].join('\n\n');
}

function ticket(issue: Issue): string {
  const comments = issue.comments.map((comment) => comment.body.replace(LOOP_MARK, '').trim());
  return block(
    'ticket',
    [
      `#${issue.number} ${issue.title}`,
      issue.body,
      ...comments.map((body) => `Comment:\n${body}`),
    ].join('\n\n'),
  );
}

export function buildPrompt(
  rules: string,
  issue: Issue,
  control: Control,
  lastFailure: string | undefined,
): string {
  const earlier = lastFailure
    ? [block('earlier-attempt', `An earlier attempt was thrown away: ${lastFailure}`)]
    : [];
  return [rules, guidance(control), ticket(issue), ...earlier].join('\n\n');
}

export function gatePrompt(output: string): string {
  return `The driver ran the checks on your tree and they failed. Fix the cause, not the check, and return the structured result again for the whole change.\n\n${block('failures', output)}`;
}

export function findingsPrompt(findings: Finding[]): string {
  const list = findings.map(
    (item, index) => `${index + 1}. ${item.file}: ${item.problem}\n   ${item.scenario}`,
  );
  return `A reviewer read your change. Check each finding against the code. Fix the ones that are real, with a test where one fits; for one that is wrong, change nothing and say why in \`summary\`. Then return the structured result again for the whole change.\n\n${block('findings', list.join('\n'))}`;
}

export function testPrompt(rules: string, issue: Issue, built: BuildOutput, diff: string): string {
  return [
    rules,
    ticket(issue),
    block('builder-summary', built.summary),
    block('builder-steps', (built.testSteps ?? []).map((step) => `- ${step}`).join('\n')),
    `Diff command: \`${diff}\``,
  ].join('\n\n');
}

function stepReport(step: Step, report: StepReport | undefined, index: number): string {
  if (!report) return `Step ${index + 1} (${step.what}): never ran, the browser stopped first.`;
  const page = report.page.slice(0, 150);
  return [
    `Step ${index + 1} (${step.what})`,
    ...(report.failure ? [report.failure] : ['Every action ran.']),
    ...report.answers,
    ...report.errors,
    index === 0 ? 'The page afterwards:' : 'What changed on the page (+ new, - gone):',
    page.length > 0 ? page.join('\n').slice(0, 6000) : 'nothing',
  ].join('\n');
}

export function reportPrompt(
  steps: Step[],
  walked: { reports: StepReport[]; shots: Shot[]; problems: string[] },
  fixed: BuildOutput | null,
  isLastRun: boolean,
): string {
  const parts = [
    ...(fixed ? [`The builder changed the code since your last run: ${fixed.summary}`] : []),
    block(
      'report',
      steps.map((step, index) => stepReport(step, walked.reports[index], index)).join('\n\n'),
    ),
    block('browser-problems', walked.problems.join('\n')),
    block('screenshots', walked.shots.map((shot) => `- ${shot.file} (${shot.caption})`).join('\n')),
    isLastRun
      ? 'That was the last run. Return `done` with your verdicts now.'
      : 'Return `done` with your verdicts, or `run` with corrected steps when a step was wrong and not the app.',
  ];
  return parts.join('\n\n');
}

export function reviewPrompt(
  rules: string,
  issue: Issue,
  built: BuildOutput,
  diff: string,
  shots: { before: string; after: string } | null,
  tested: { results: TestResult[]; shots: Shot[] } | null,
  earlier: Finding[],
): string {
  const parts = [
    rules,
    ticket(issue),
    block('builder-summary', built.summary),
    `Diff command: \`${diff}\``,
  ];
  if (shots) {
    parts.push(
      `Screenshots, the same file names in both folders: before in ${shots.before}, after in ${shots.after}.`,
    );
  }
  if (tested) {
    const results = tested.results.map(
      (result) => `- ${result.verdict}: ${result.what} ${result.seen}`,
    );
    const seen = tested.shots.map((shot) => `- ${shot.file} (${shot.caption})`);
    parts.push(block('browser-test', [...results, ...seen].join('\n')));
  }
  if (earlier.length > 0) {
    parts.push(
      `You are reading a second version. First check these findings from the last round against the new code, and drop the ones the builder's summary rightly refutes. Beyond them, report only what the fixes broke or a wrong result a user would hit.\n\n${block('last-findings', earlier.map((item) => `- ${item.file}: ${item.problem} ${item.scenario}`).join('\n'))}`,
    );
  }
  return parts.join('\n\n');
}

export function scoutPrompt(
  rules: string,
  lens: string,
  control: Control,
  titles: string[],
  leads: string[],
  limit: number,
): string {
  return [
    rules,
    `Your lens: **${lens}**. File at most ${limit} tickets, best first.`,
    guidance(control),
    block('known-titles', titles.map((title) => `- ${title}`).join('\n')),
    block('leads-from-builds', leads.map((lead) => `- ${lead}`).join('\n')),
  ].join('\n\n');
}

export function orderPrompt(rules: string, control: Control, issues: Issue[]): string {
  const tickets = issues.map(
    (issue) =>
      `#${issue.number} [${issue.labels.join(', ')}] ${issue.title}\n${issue.body.slice(0, 500)}`,
  );
  return [rules, guidance(control), block('queue', tickets.join('\n\n'))].join('\n\n');
}

function testedList(results: TestResult[]): string {
  return results
    .map((result, index) => {
      const isTested = result.verdict === 'pass';
      const note = isTested ? '' : ` Not tested: ${result.seen}`;
      return `- [${isTested ? 'x' : ' '}] **S${index + 1}** · ${result.what}\n  → ${result.expect}${note}`;
    })
    .join('\n\n');
}

export function looksTable(looks: Look[]): string {
  const image = (url: string | null, name: string) =>
    url === null ? 'not there before' : `<img alt="${name}" width="320" src="${url}">`;
  return looks
    .map((look) =>
      [
        look.caption,
        '',
        '| Before | After |',
        '| --- | --- |',
        `| ${image(look.before, 'Before')} | ${image(look.after, 'After')} |`,
      ].join('\n'),
    )
    .join('\n\n');
}

export function pullBody(
  issue: Issue,
  built: BuildOutput,
  results: TestResult[] | null,
  looks: Look[],
  isDevice: boolean,
  sha: string,
): string {
  const steps = (built.testSteps ?? []).map((step, index) => `- [ ] **S${index + 1}** · ${step}`);
  const isTested = results !== null && results.length > 0;
  const tested = isTested ? 'a test of the change in a browser' : 'browser check';
  const parts = [
    built.summary,
    ...(isDevice
      ? [
          '**Needs a device test before it merges.** The loop built and reviewed it, and left it open.',
        ]
      : []),
    ...(built.changes?.length
      ? ['## What changed', built.changes.map((item) => `- ${item}`).join('\n')]
      : []),
    ...(isTested ? ['## Tested by the loop, in a browser', testedList(results)] : []),
    ...(!isTested && steps.length > 0 ? ['## To see it', steps.join('\n\n')] : []),
    ...(looks.length > 0 ? ['## Screens', looksTable(looks)] : []),
    `Built by the loop. Checks, web build, ${tested} and a separate review passed on ${sha.slice(0, 7)}.`,
    `Closes #${issue.number}`,
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
  ];
  return parts.join('\n\n');
}

export const SCREENS_INTRO =
  'What the loop changed on screen, one comment per ticket. The loop has already tested that these work, so this is only about how they look.\n\nReply here with anything that looks wrong and the loop fixes it. Name the ticket number unless you mean the newest one.';

export function screensComment(
  issue: Pick<Issue, 'number' | 'title'>,
  pull: number,
  looks: Look[],
): string {
  return marked(`### #${issue.number} ${issue.title}\n\nPR #${pull}\n\n${looksTable(looks)}`);
}

export function replyTicket(
  desk: Issue,
  reply: { at: string; text: string },
): { title: string; body: string } {
  const first = reply.text.split('\n')[0]!;
  const title = first.length > 70 ? `${first.slice(0, 69).trimEnd()}…` : first;
  const shown = desk.comments
    .filter((comment) => Date.parse(comment.at) <= Date.parse(reply.at))
    .flatMap((comment) => comment.body.match(/^### (#\d+ .*)$/m)?.[1] ?? [])
    .slice(-5)
    .reverse();
  const quote = reply.text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
  const body = [
    `## Problem\n\nThe owner looked at the screenshots on #${desk.number} and replied:\n\n${quote}`,
    `The tickets shown before that reply, newest first. A reply that names none is about the newest:\n\n${shown.map((item) => `- ${item}`).join('\n') || '- none'}`,
    '## Acceptance\n\n- [ ] What the reply asks for is visible in a new screenshot, in light and dark',
  ];
  return { title, body: body.join('\n\n') };
}

export function landingBody(finished: Finished[]): string {
  const merged = finished.filter((item) => !item.isDevice);
  return [
    'Everything the loop finished and checked, one commit per ticket. Each line links the PR that holds its diff and its review.',
    merged.map((item) => `- #${item.pr} ${item.title}. Closes #${item.number}`).join('\n'),
    'Merge it with **Rebase and merge** to keep one commit per ticket, so any one of them can be reverted alone. Merging deploys the web build.',
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
  ].join('\n\n');
}

export function marked(body: string): string {
  return `${LOOP_MARK}\n\n${body}`;
}
