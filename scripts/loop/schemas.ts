const text = { type: 'string' };
const texts = { type: 'array', items: text };
const numbers = { type: 'array', items: { type: 'integer' } };

function object(properties: Record<string, object>, required = Object.keys(properties)): object {
  return { type: 'object', properties, required, additionalProperties: false };
}

const slice = object({ title: text, body: text });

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
    }),
  },
});

export const ORDER_SCHEMA = object({ order: numbers, hold: numbers });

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
