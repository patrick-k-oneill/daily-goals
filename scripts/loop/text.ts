import { LOOP_MARK } from './logic.ts';
import type { BuildOutput } from './schemas.ts';
import type { Control, Finding, Finished, Issue } from './types.ts';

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

export function reviewPrompt(
  rules: string,
  issue: Issue,
  built: BuildOutput,
  diff: string,
  shots: { before: string; after: string } | null,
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

export function pullBody(issue: Issue, built: BuildOutput, isDevice: boolean, sha: string): string {
  const steps = (built.testSteps ?? []).map((step, index) => `- [ ] **S${index + 1}** · ${step}`);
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
    ...(steps.length > 0 ? ['## To see it', steps.join('\n\n')] : []),
    `Built by the loop. Checks, web build, browser check and a separate review passed on ${sha.slice(0, 7)}.`,
    `Closes #${issue.number}`,
    '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
  ];
  return parts.join('\n\n');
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
  return `${LOOP_MARK}\n${body}`;
}
