#!/usr/bin/env node
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';

const args = process.argv.slice(2);
if (args[0] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true, email: 'loop@example.com' }));
  process.exit(0);
}
const prompt = readFileSync(0, 'utf8');
const store = process.env.REHEARSAL_CLAUDE;
const seen = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {};
appendFileSync(`${store}.prompts`, `${JSON.stringify(prompt)}\n`);

const schema = args[args.indexOf('--json-schema') + 1];
const role = ['verdict', 'findings', 'tickets', 'hold', 'commitMessage'].find((key) =>
  schema.includes(`"${key}"`),
);
const resumed = args.includes('--resume') ? args[args.indexOf('--resume') + 1] : null;
const scenario = resumed?.split('.')[0] ?? prompt.match(/SCENARIO: ([\w-]+)/)?.[1] ?? 'none';
const session = resumed ?? `${scenario}.${process.pid}`;
const key = `${role}:${scenario}`;
const count = (seen[key] = (seen[key] ?? 0) + 1);
writeFileSync(store, JSON.stringify(seen));

const emit = (event) => console.log(JSON.stringify({ session_id: session, ...event }));
const usage = (percent, status = 'allowed', type = 'five_hour', resetsIn = 3600) => {
  const resetsAt = Math.floor(Date.now() / 1000) + resetsIn;
  const window = { utilization: percent / 100, resetsAt, status };
  const quiet = { utilization: 0.1, resetsAt: resetsAt + 9999, status: 'allowed' };
  emit({
    type: 'rate_limit_event',
    rate_limit_info: {
      status,
      resetsAt,
      rateLimitType: type,
      unifiedWindows:
        type === 'five_hour'
          ? { five_hour: window, seven_day: quiet }
          : { five_hour: quiet, seven_day: window },
    },
  });
};
const answer = (structured_output) => {
  emit({
    type: 'result',
    is_error: false,
    result: 'done',
    structured_output,
    total_cost_usd: 0.01,
    permission_denials: [],
  });
  process.exit(0);
};
const error = (result) => {
  emit({ type: 'result', is_error: true, result, permission_denials: [] });
  process.exit(1);
};
const write = (path, text = 'x\n') => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const built = (extra = {}) =>
  answer({
    status: 'built',
    summary: `Did ${scenario}.`,
    changes: ['one thing'],
    testSteps: ['Tap it. It works.'],
    commitMessage: `Do ${scenario}`,
    ...extra,
  });

emit({ type: 'system', subtype: 'init' });
usage(12);

if (role === 'hold')
  answer({
    order: [...prompt.matchAll(/^#(\d+) \[/gm)].map((found) => Number(found[1])),
    hold: [],
  });
if (role === 'tickets') {
  if (prompt.includes('**broken**') || resumed) {
    emit({ type: 'result', is_error: false, result: 'I forgot', permission_denials: [] });
    process.exit(0);
  }
  if (count > 1) answer({ tickets: [] });
  const ticket = (title, kind, needsDevice = false) => ({
    title,
    kind,
    needsDevice,
    pitch: `${title}, in short.`,
    body: 'SCENARIO: clean-scouted',
  });
  answer({
    tickets: [
      ticket('Scouted fix for the footer', 'bug'),
      ticket('Clean ticket goes straight through', 'bug'),
      ticket('A brand new idea', 'idea'),
      ticket('Something nobody wants', 'idea'),
      ticket('Wanted a moment later', 'idea'),
    ],
  });
}
if (role === 'verdict') {
  const look = { do: 'shoot', text: 'The label' };
  const step = (actions) => ({ what: 'Read the label', expect: 'It says Right', actions });
  const verdict = (name) => ({ what: 'Read the label', expect: 'It says Right', verdict: name });
  if (!prompt.includes('<report>'))
    answer({ status: 'run', steps: [step([{ do: 'tap', target: 'No such button' }, look])] });
  if (prompt.includes('could not run')) answer({ status: 'run', steps: [step([look])] });
  if (prompt.includes('Label: Right'))
    answer({ status: 'done', results: [{ ...verdict('pass'), seen: 'Label: Right' }] });
  answer({ status: 'done', results: [{ ...verdict('fail'), seen: 'It says something else' }] });
}
if (role === 'findings') {
  const isFirst = scenario === 'review-finding' && count === 1;
  answer({ findings: isFirst ? [{ file: 'a', problem: 'wrong', scenario: 'tap it' }] : [] });
}

if (scenario === 'label') {
  write('src/label.tsx', count === 1 ? 'Wrong' : 'Right');
  built();
}
if (scenario === 'gate-red-once') {
  if (count === 1) write('BROKEN');
  else rmSync('BROKEN');
  write('src/gate.ts');
  built();
}
if (scenario === 'hopeless') {
  write('BROKEN');
  built();
}
if (scenario === 'crashes') error('Something about this ticket breaks the worker');
if (scenario === 'decision' && !prompt.includes('Go with blue')) {
  answer({ status: 'needs-decision', summary: 'Unclear.', reason: 'Blue or green?' });
}
if (scenario === 'device') {
  write('app.json', '{"changed":true}\n');
  built();
}
if (scenario === 'forbidden') {
  write('scripts/loop/config.json', '{}');
  built();
}
if (scenario === 'too-large') {
  answer({
    status: 'too-large',
    summary: 'Two PRs.',
    slices: [
      { title: 'First half of the big one', body: 'SCENARIO: slice-a' },
      { title: 'Second half of the big one', body: 'SCENARIO: slice-b' },
    ],
  });
}
if (scenario === 'slice-b' && !existsSync('src/slice-a.ts'))
  error('slice b was built before slice a landed');
if (scenario === 'limit' && count === 1) {
  usage(100, 'rejected', 'five_hour', 1);
  error("You've hit your session limit · resets 3:45pm");
}
if (scenario === 'overrun' && count === 1) {
  write('src/half-done.ts');
  usage(93, 'allowed_warning', 'five_hour', 1);
  await new Promise(() => setInterval(() => {}, 1000));
}
if (scenario === 'weekly') {
  usage(97, 'allowed_warning', 'seven_day', 40 * 86400);
}
if (scenario === 'ci-red-once') {
  if (count === 1) write('ci-red');
  else rmSync('ci-red');
}
if (scenario === 'ci-cheat' || scenario === 'ci-device') {
  if (count === 1) {
    write('ci-red');
  } else {
    rmSync('ci-red', { force: true });
    write(scenario === 'ci-cheat' ? '.github/workflows/ci.yml' : 'app.json', '{"new":1}\n');
  }
}
if (scenario === 'dynamic') {
  write('src/dynamic.ts', "export const load = () => import('expo-calendar');\n");
  built();
}
if (scenario === 'escape') write('sub/.git/config', '[core]\n\tfsmonitor = touch /tmp/escaped\n');
if (scenario === 'slow-ci') write('slow-ci');
if (scenario === 'silent' && count === 1) {
  emit({ type: 'result', is_error: false, result: 'I forgot', permission_denials: [] });
  process.exit(0);
}
write(`src/${scenario}.ts`, `${count}\n`);
built();
