import type { Scheme, SizeName } from './browser.ts';

export type WorkerRole = 'build' | 'test' | 'review' | 'scout' | 'order';

export type GateStep = { name: string; command: string };

export type Config = {
  repo: string;
  owner: string;
  integrationBranch: string;
  runDays: number;
  stopAtWeeklyPercent: number;
  pauseAtSessionPercent: number;
  maxAttempts: number;
  maxGateRepairs: number;
  maxReviewRounds: number;
  maxTestRuns: number;
  maxFailuresInARow: number;
  maxScoutsPerLens: number;
  maxTicketsPerScout: number;
  maxTicketsPerRun: number;
  ciJobs: string[];
  ciWaitMinutes: number;
  workers: Record<WorkerRole, { model: string; effort: string; minutes: number }>;
  lenses: string[];
  install: string;
  gate: GateStep[];
  smoke: boolean;
  isIdleWhenDone: boolean;
  allowedDomains: string[];
  forbiddenPaths: string[];
  devicePaths: string[];
  deviceImports: string[];
};

export type Comment = { author: string; editor: string | null; body: string; at: string };

export type Issue = {
  number: number;
  title: string;
  body: string;
  state: 'OPEN' | 'CLOSED';
  author: string;
  editor: string | null;
  labels: string[];
  comments: Comment[];
};

export type Control = { focus: string; offLimits: string; order: number[] };

export type UsageWindow = { percent: number; resetsAt: number; isRejected: boolean };

export type Usage = { session: UsageWindow | null; weekly: UsageWindow | null };

export type Stage = 'building' | 'splitting' | 'reviewed' | 'published';

export type Action = {
  do:
    | 'open'
    | 'reload'
    | 'clock'
    | 'seed'
    | 'tap'
    | 'hold'
    | 'hover'
    | 'scale'
    | 'drag'
    | 'type'
    | 'key'
    | 'leave'
    | 'dialog'
    | 'wait'
    | 'js'
    | 'shoot';
  target?: string;
  role?: string;
  nth?: number;
  to?: string;
  text?: string;
  path?: string;
  size?: SizeName;
  scheme?: Scheme;
};

export type Step = { what: string; expect: string; actions: Action[] };

export type StepReport = {
  failure: string | null;
  answers: string[];
  errors: string[];
  page: string[];
};

export type Shot = { name: string; caption: string; file: string };

export type TestResult = {
  what: string;
  expect: string;
  verdict: 'pass' | 'fail' | 'blocked';
  seen: string;
};

export type Look = { caption: string; before: string | null; after: string };

export type Current = {
  number: number;
  title: string;
  branch: string;
  stage: Stage;
  isDevice: boolean;
  prNumber: number | null;
  sha: string;
  body: string;
  looks?: Look[];
  split: { slices: { title: string; body: string }[]; made: number[] } | null;
};

export type Parked = { at: string; reason: string };

export type Finished = { number: number; title: string; pr: number; at: string; isDevice: boolean };

export type State = {
  startedAt: string;
  until: string;
  phase: string;
  current: Current | null;
  attempts: Record<string, number>;
  parked: Record<string, Parked>;
  finished: Finished[];
  pushed: Record<string, string>;
  filed: { number: number; title: string; lens: string }[];
  scouts: Record<string, { runs: number; isDry: boolean }>;
  failuresInARow: number;
  errorsInARow: number;
  notice: string | null;
  lastFailure: Record<string, string>;
  leads: string[];
  queueKey: string;
  order: number[];
  held: number[];
  focusKey: string;
  usage: Usage;
  calls: number;
  costUsd: number;
  statusCommentId: number | null;
  statusIssue: number | null;
  pendingIdeas: Idea[];
  pendingScreens: { number: number; title: string; pr: number; looks: Look[] }[];
  stopReason: string | null;
};

export type Ticket = {
  title: string;
  body: string;
  kind: 'bug' | 'refactor' | 'polish' | 'idea';
  needsDevice: boolean;
  pitch: string;
};

export type Idea = { number: number; title: string; pitch: string };

export type Finding = { file: string; problem: string; scenario: string };

export type UsageDecision =
  { action: 'go' } | { action: 'sleep'; until: number } | { action: 'stop'; reason: string };
