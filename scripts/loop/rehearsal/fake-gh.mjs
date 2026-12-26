#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.env.REHEARSAL_GITHUB;
const remote = process.env.LOOP_REMOTE;
const data = JSON.parse(readFileSync(file, 'utf8'));
const args = process.argv.slice(2);
const git = (...rest) => execFileSync('git', ['-C', remote, ...rest], { encoding: 'utf8' }).trim();
const save = () => writeFileSync(file, JSON.stringify(data, null, 2));
const now = () => new Date().toISOString();
const reply = (value) => {
  save();
  process.stdout.write(JSON.stringify(value));
  process.exit(0);
};
const fail = (message) => {
  process.stderr.write(message);
  process.exit(1);
};
const issueOf = (number) => data.issues.find((issue) => issue.number === Number(number));
const pullOf = (number) => data.pulls.find((pull) => pull.number === Number(number));
const chaos = (data.chaos ??= {});
const headOf = (pull) => git('rev-parse', `refs/heads/${pull.head}`);

if (args[0] === 'run') {
  process.stdout.write('CI says: the ci-red marker is still there');
  process.exit(0);
}
if (args[1] === 'graphql') {
  const who = (login) => ({ login });
  const nodes = data.issues
    .filter((issue) => issue.state === 'OPEN')
    .map((issue) => ({
      ...issue,
      author: who(issue.author),
      editor: null,
      labels: { nodes: issue.labels.map((name) => ({ name })) },
      comments: {
        nodes: issue.comments.map((comment) => ({
          body: comment.body,
          createdAt: comment.at,
          author: who(comment.author),
          editor: null,
        })),
      },
    }));
  reply({
    data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: '' }, nodes } } },
  });
}

const method = args[2];
const path = args[3].replace(/^repos\/[^/]+\/[^/]+\//, '');
const body = args.includes('--input') ? JSON.parse(readFileSync(0, 'utf8')) : null;
const on = (verb, pattern) => (method === verb ? path.match(pattern) : null);
let match;

if (on('GET', /^issues\?/)) {
  reply(data.issues.map((issue) => ({ ...issue, user: { login: issue.author } })).reverse());
}
if (on('POST', /^issues$/)) {
  const issue = {
    number: (data.next += 1),
    title: body.title,
    body: body.body,
    state: 'OPEN',
    author: 'owner',
    labels: body.labels,
    comments: [],
  };
  data.issues.push(issue);
  reply(issue);
}
if ((match = on('GET', /^issues\/(\d+)$/))) reply(issueOf(match[1]));
if ((match = on('PATCH', /^issues\/(\d+)$/))) {
  const issue = issueOf(match[1]);
  if (body.body !== undefined) issue.body = body.body;
  if (body.state) issue.state = body.state.toUpperCase();
  if (body.state && chaos.lateYes) {
    const list = data.issues.find((item) => item.labels.includes('loop-ideas'));
    const [before, after] = list.body.split(` ${chaos.lateYes}\n`);
    list.body = `${before} ${chaos.lateYes}\n${after.replace('[ ] Yes', '[x] Yes')}`;
    chaos.lateYes = null;
  }
  reply(issue);
}
if ((match = on('POST', /^issues\/(\d+)\/comments$/))) {
  const comment = { id: (data.next += 1), author: 'owner', body: body.body, at: now() };
  issueOf(match[1]).comments.push(comment);
  reply({ ...comment, created_at: comment.at });
}
if ((match = on('PATCH', /^issues\/comments\/(\d+)$/))) {
  const comment = data.issues
    .flatMap((issue) => issue.comments)
    .find((item) => item.id === Number(match[1]));
  if (chaos.dropStatus) {
    chaos.dropStatus = false;
    for (const issue of data.issues) {
      issue.comments = issue.comments.filter((item) => item !== comment);
    }
    save();
    fail('gh: Not Found (HTTP 404)');
  }
  if (!comment) fail('gh: Not Found (HTTP 404)');
  comment.body = body.body;
  if (chaos.answer && body.body.includes('Out of work')) {
    const asked = data.issues.find((issue) => issue.title === chaos.answer);
    chaos.answer = null;
    asked.comments.push({ id: (data.next += 1), author: 'owner', body: 'Go with blue', at: now() });
  }
  reply(comment);
}
if ((match = on('POST', /^issues\/(\d+)\/labels$/))) {
  const target = issueOf(match[1]) ?? pullOf(match[1]);
  target.labels = [...new Set([...target.labels, ...body.labels])];
  reply(target.labels);
}
if ((match = on('DELETE', /^issues\/(\d+)\/labels\/(.+)$/))) {
  const issue = issueOf(match[1]);
  issue.labels = issue.labels.filter((label) => label !== match[2]);
  reply(issue.labels);
}
if (on('GET', /^labels/)) reply(data.labels.map((name) => ({ name })));
if (on('POST', /^labels$/)) {
  data.labels.push(body.name);
  reply(body);
}
if ((match = on('GET', /^pulls\?state=open&head=[^:]+:([^&]+)&base=([^&]+)$/))) {
  const [head, base] = [match[1], match[2]].map(decodeURIComponent);
  reply(
    data.pulls.filter((pull) => pull.state === 'open' && pull.head === head && pull.base === base),
  );
}
if (on('POST', /^pulls$/)) {
  if (chaos.pullOutages > 0) {
    chaos.pullOutages -= 1;
    save();
    fail('error connecting to api.github.com');
  }
  const pull = {
    ...body,
    number: (data.next += 1),
    state: 'open',
    merged: false,
    labels: [],
    checks: 0,
  };
  data.pulls.push(pull);
  if (chaos.pushOver && pull.title.includes(chaos.pushOver)) {
    const head = headOf(pull);
    const mine = git('commit-tree', `${head}^{tree}`, '-p', head, '-m', 'A commit of my own');
    git('update-ref', `refs/heads/${pull.head}`, mine);
    chaos.pushOver = null;
  }
  reply(pull);
}
if ((match = on('PATCH', /^pulls\/(\d+)$/))) {
  Object.assign(pullOf(match[1]), body);
  reply(pullOf(match[1]));
}
if ((match = on('GET', /^pulls\/(\d+)$/))) {
  const pull = pullOf(match[1]);
  reply({
    state: pull.state,
    merged: pull.merged,
    head: { sha: pull.merged ? pull.sha : headOf(pull) },
  });
}
if ((match = on('GET', /^commits\/(\w+)\/check-runs/))) {
  const pull = data.pulls.find((item) => item.state === 'open' && headOf(item) === match[1]);
  pull.checks += 1;
  if (chaos.closePull && pull.title.includes(chaos.closePull)) pull.state = 'closed';
  if (chaos.lateLabel && pull.title.includes(chaos.lateLabel)) {
    data.issues.find((issue) => issue.title === chaos.lateLabel).labels.push('needs-device-test');
    chaos.lateLabel = null;
  }
  const files = git('ls-tree', '-r', '--name-only', match[1]).split('\n');
  const isSlow =
    (files.includes('slow-ci') && pull.checks < 25) || pull.checks < (chaos.slowPolls ?? 0);
  const run = (name) => ({
    name,
    status: isSlow ? 'in_progress' : 'completed',
    conclusion: isSlow ? null : files.includes('ci-red') ? 'failure' : 'success',
    app: { slug: 'github-actions' },
  });
  const stuck = { name: 'review bot', status: 'queued', conclusion: null, app: { slug: 'bot' } };
  reply({ check_runs: [run('checks'), run('web-build'), stuck] });
}
if (on('GET', /^actions\/runs/)) reply({ workflow_runs: [{ id: 1, conclusion: 'failure' }] });
if ((match = on('PUT', /^pulls\/(\d+)\/merge$/))) {
  const pull = pullOf(match[1]);
  const head = headOf(pull);
  if (head !== body.sha || pull.state !== 'open') fail('gh: not mergeable (HTTP 405)');
  if (pull.base === 'main') fail('the loop must never merge into main');
  const parent = git('rev-parse', `refs/heads/${pull.base}`);
  const commit = git('commit-tree', `${head}^{tree}`, '-p', parent, '-m', body.commit_title);
  git('update-ref', `refs/heads/${pull.base}`, commit);
  Object.assign(pull, { state: 'closed', merged: true, sha: head });
  reply({ merged: true });
}
fail(`fake gh has no ${method} ${path}`);
