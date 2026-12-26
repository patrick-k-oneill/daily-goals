import type { Step, TestResult } from './types.ts';

const text = { type: 'string' };
const texts = { type: 'array', items: text };
const numbers = { type: 'array', items: { type: 'integer' } };

function object(properties: Record<string, object>, required = Object.keys(properties)): object {
  return { type: 'object', properties, required, additionalProperties: false };
}

const slice = object({ title: text, body: text });
const whole = { type: 'integer' };

export const BUILD_SCHEMA = object(
  {
    status: { type: 'string', enum: ['built', 'needs-decision', 'too-large', 'already-done'] },
    summary: text,
    changes: texts,
    testSteps: texts,
    commitMessage: text,
    reason: text,
    slices: { type: 'array', items: slice },
    followUps: { type: 'array', items: slice },
  },
  ['status', 'summary'],
);

const action = object(
  {
    do: {
      type: 'string',
      enum: [
        'open',
        'reload',
        'clock',
        'seed',
        'tap',
        'hold',
        'hover',
        'scale',
        'drag',
        'type',
        'key',
        'leave',
        'dialog',
        'wait',
        'js',
        'shoot',
      ],
    },
    target: text,
    role: text,
    nth: whole,
    to: text,
    text,
    path: text,
    size: { type: 'string', enum: ['phone', 'tablet', 'desktop'] },
    scheme: { type: 'string', enum: ['light', 'dark'] },
  },
  ['do'],
);

export const TEST_SCHEMA = object(
  {
    status: { type: 'string', enum: ['run', 'done'] },
    steps: {
      type: 'array',
      items: object({ what: text, expect: text, actions: { type: 'array', items: action } }),
    },
    results: {
      type: 'array',
      items: object({
        what: text,
        expect: text,
        verdict: { type: 'string', enum: ['pass', 'fail', 'blocked'] },
        seen: text,
      }),
    },
  },
  ['status'],
);

export const REVIEW_SCHEMA = object({
  findings: {
    type: 'array',
    items: object({ file: text, problem: text, scenario: text }),
  },
});

export const SCOUT_SCHEMA = object({
  tickets: {
    type: 'array',
    items: object({
      title: text,
      body: text,
      kind: { type: 'string', enum: ['bug', 'refactor', 'polish', 'idea'] },
      needsDevice: { type: 'boolean' },
      pitch: text,
    }),
  },
});

export const ORDER_SCHEMA = object({ order: numbers, hold: numbers });

export type TestOutput = { status: 'run' | 'done'; steps?: Step[]; results?: TestResult[] };

export type Slice = { title: string; body: string };

export type BuildOutput = {
  status: 'built' | 'needs-decision' | 'too-large' | 'already-done';
  summary: string;
  changes?: string[];
  testSteps?: string[];
  commitMessage?: string;
  reason?: string;
  slices?: Slice[];
  followUps?: Slice[];
};
