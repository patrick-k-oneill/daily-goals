import { EPOCH } from '@/lib/merge';

import { entriesForPeriod } from '.';
import type { GoalEntry, GoalTemplate, Goals, StarredGoalEntry } from '../types';

// The legal-pad date: Fri 8/21/26, ISO week 2026-W34 (Mon 8/17 – Sun 8/23).
export const TODAY = '2026-08-21';
// The pen touches the page mid-morning; a later write on another device is an hour on.
export const NOW = '2026-08-21T09:00:00.000Z';
export const LATER = '2026-08-21T10:00:00.000Z';

export function goals(overrides: Partial<Goals> = {}): Goals {
  return { templates: [], entries: [], tombstones: {}, ...overrides };
}

export function template(overrides: Partial<GoalTemplate> = {}): GoalTemplate {
  return {
    id: 't1',
    cadence: 'daily',
    title: 'Daily Prod',
    targetCount: 8,
    sortOrder: 1,
    updatedAt: EPOCH,
    ...overrides,
  };
}

export function entry(overrides: Partial<GoalEntry> = {}): GoalEntry {
  return {
    id: 'e1',
    cadence: 'daily',
    periodKey: TODAY,
    title: 'One-off',
    checks: ['empty'],
    sortOrder: 1,
    updatedAt: EPOCH,
    ...overrides,
  };
}

/** An entry as a pad persisted while the star was drawn carried it. */
export function starredEntry(overrides: Partial<StarredGoalEntry> = {}): StarredGoalEntry {
  return { ...entry(), ...overrides };
}

export function byId(state: Goals, id: string): GoalEntry | undefined {
  return state.entries.find((e) => e.id === id);
}

export function titlesOn(state: Goals, periodKey: string) {
  return entriesForPeriod(state.entries, periodKey).map((e) => e.title);
}
