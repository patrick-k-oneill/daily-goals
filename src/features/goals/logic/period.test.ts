import { EPOCH } from '@/lib/merge';

import {
  addGoal,
  carriedEntryId,
  ensurePeriod,
  entriesForPeriod,
  materializedEntryId,
  materializeToday,
  periodKeyFor,
  seedGoals,
  waitingGoalLabel,
  waitingGoals,
} from '.';
import { entry, goals, NOW, template, titlesOn, TODAY } from './test-fixtures';

describe('periods', () => {
  it('maps a day to each cadence period', () => {
    expect(periodKeyFor('daily', TODAY)).toBe('2026-08-21');
    expect(periodKeyFor('weekly', TODAY)).toBe('2026-W34');
    expect(periodKeyFor('annual', TODAY)).toBe('2026');
  });
});

describe('entriesForPeriod', () => {
  it("reads one period's lines in their stored order, however they were written", () => {
    const state = goals({
      entries: [
        entry({ id: 'b', sortOrder: 2 }),
        entry({ id: 'a', sortOrder: 1 }),
        entry({ id: 'other', periodKey: '2026-08-22' }),
      ],
    });
    expect(entriesForPeriod(state.entries, TODAY).map((e) => e.id)).toEqual(['a', 'b']);
  });
});

describe('ensurePeriod', () => {
  it('materializes active templates onto the current period with their checks and labels', () => {
    const labels = ['Legs', 'Push', 'Pull'];
    const state = ensurePeriod(
      goals({ templates: [template({ targetCount: 3, checkLabels: labels })] }),
      'daily',
      TODAY,
      TODAY,
    );
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({
      templateId: 't1',
      periodKey: TODAY,
      title: 'Daily Prod',
      checks: ['empty', 'empty', 'empty'],
      checkLabels: labels,
    });
  });

  it('is idempotent and returns the same value when nothing is missing', () => {
    const once = ensurePeriod(goals({ templates: [template()] }), 'daily', TODAY, TODAY);
    const twice = ensurePeriod(once, 'daily', TODAY, TODAY);
    expect(twice).toBe(once);
    expect(twice.entries).toHaveLength(1);
  });

  it('writes nothing onto past or future pages — paper shows only what was written', () => {
    const start = goals({ templates: [template()] });
    expect(ensurePeriod(start, 'daily', '2026-08-20', TODAY)).toBe(start);
    expect(ensurePeriod(start, 'daily', '2026-08-22', TODAY)).toBe(start);
    expect(ensurePeriod(start, 'weekly', '2026-W33', TODAY)).toBe(start);
  });

  it('rolls over at the ISO week and year boundaries', () => {
    const weekly = goals({ templates: [template({ cadence: 'weekly' })] });
    expect(ensurePeriod(weekly, 'weekly', '2026-W34', '2026-08-23').entries).toHaveLength(1); // Sun
    expect(ensurePeriod(weekly, 'weekly', '2026-W34', '2026-08-24')).toBe(weekly); // Mon
    expect(ensurePeriod(weekly, 'weekly', '2026-W35', '2026-08-24').entries).toHaveLength(1);

    const annual = goals({ templates: [template({ cadence: 'annual' })] });
    expect(ensurePeriod(annual, 'annual', '2025', '2025-12-31').entries).toHaveLength(1);
    expect(ensurePeriod(annual, 'annual', '2025', '2026-01-01')).toBe(annual);
  });

  it('skips inactive templates and other cadences', () => {
    const state = ensurePeriod(
      goals({
        templates: [
          template({ id: 'off', retiredAt: NOW }),
          template({ id: 'wk', cadence: 'weekly' }),
        ],
      }),
      'daily',
      TODAY,
      TODAY,
    );
    expect(state.entries).toHaveLength(0);
  });

  it('starts each new day with a fresh line for every recurring goal', () => {
    const friday = ensurePeriod(goals({ templates: [template()] }), 'daily', TODAY, TODAY);
    const saturday = ensurePeriod(friday, 'daily', '2026-08-22', '2026-08-22');
    expect(saturday.entries).toHaveLength(2);
    expect(titlesOn(saturday, '2026-08-22')).toEqual(['Daily Prod']);
  });

  it('writes a daily template only on the weekdays it names', () => {
    const start = goals({ templates: [template({ weekdays: [1, 3, 5] })] });
    expect(ensurePeriod(start, 'daily', TODAY, TODAY).entries).toHaveLength(1); // Fri
    expect(ensurePeriod(start, 'daily', '2026-08-22', '2026-08-22')).toBe(start); // Sat
    expect(ensurePeriod(start, 'daily', '2026-08-23', '2026-08-23')).toBe(start); // Sun
    expect(ensurePeriod(start, 'daily', '2026-08-24', '2026-08-24').entries).toHaveLength(1); // Mon
    expect(ensurePeriod(start, 'daily', '2026-08-25', '2026-08-25')).toBe(start); // Tue
  });

  it('writes a template that names no weekdays every day, and ignores weekdays off the daily cadence', () => {
    const everyDay = goals({
      templates: [template({ id: 'a' }), template({ id: 'b', weekdays: [] })],
    });
    expect(ensurePeriod(everyDay, 'daily', '2026-08-23', '2026-08-23').entries).toHaveLength(2); // Sun

    const weekly = goals({ templates: [template({ cadence: 'weekly', weekdays: [1] })] });
    expect(ensurePeriod(weekly, 'weekly', '2026-W34', TODAY).entries).toHaveLength(1); // Fri
  });

  it("seeds the pad's recurring goals onto today's daily and weekly sections", () => {
    let state = ensurePeriod(seedGoals(), 'daily', TODAY, TODAY);
    state = ensurePeriod(state, 'weekly', '2026-W34', TODAY);
    expect(titlesOn(state, TODAY)).toEqual(['Recurring Dailies', 'Daily Prod']);
    expect(titlesOn(state, '2026-W34')).toEqual(['Recurring Dailies', 'Fitness', 'Weekly Prod']);
    expect(state.entries.find((e) => e.title === 'Fitness')?.checkLabels).toHaveLength(7);
  });
});

describe('materializeToday', () => {
  it("writes every active template onto today's section of its own cadence", () => {
    const state = materializeToday(
      goals({
        templates: [
          template({ id: 'd' }),
          template({ id: 'w', cadence: 'weekly', title: 'Fitness' }),
          template({ id: 'a', cadence: 'annual', title: 'Read 12 books' }),
          template({ id: 'off', retiredAt: NOW }),
        ],
      }),
      TODAY,
    );
    expect(state.entries.map((e) => [e.templateId, e.periodKey])).toEqual([
      ['d', '2026-08-21'],
      ['w', '2026-W34'],
      ['a', '2026'],
    ]);
  });

  it('is idempotent and returns the same value once today is written', () => {
    const once = materializeToday(goals({ templates: [template()] }), TODAY);
    expect(materializeToday(once, TODAY)).toBe(once);
    expect(once.entries).toHaveLength(1);
  });

  it("lands an imported pad with today's lines, leaving its past pages as written", () => {
    const yesterday = entry({
      id: 'y',
      templateId: 't1',
      periodKey: '2026-08-20',
      checks: ['done'],
    });
    const state = materializeToday(goals({ templates: [template()], entries: [yesterday] }), TODAY);
    expect(titlesOn(state, TODAY)).toEqual(['Daily Prod']);
    expect(state.entries[0]).toBe(yesterday);
    expect(state.entries).toHaveLength(2);
  });
});

describe('identity across devices', () => {
  it('gives a carried-over line the same id on every device: its first entry and period', () => {
    expect(carriedEntryId('a', TODAY)).toBe('a>2026-08-21');
    expect(carriedEntryId('a>2026-08-21', '2026-08-22')).toBe('a>2026-08-22');
  });

  it('gives a materialized line the same id on every device: its template and period', () => {
    const state = materializeToday(goals({ templates: [template()] }), TODAY);
    expect(state.entries[0].id).toBe(materializedEntryId('t1', TODAY));
    expect(state.entries[0].id).toBe('t1:2026-08-21');
    expect(state.entries[0].updatedAt).toBe(EPOCH);
  });

  it('seeds the same template ids on every device', () => {
    expect(seedGoals().templates.map((t) => t.id)).toEqual([
      'seed:daily:1',
      'seed:daily:2',
      'seed:weekly:1',
      'seed:weekly:2',
      'seed:weekly:3',
    ]);
    expect(seedGoals()).toEqual(seedGoals());
  });

  it('keys a repeating goal written from the form the same way', () => {
    const state = addGoal(
      goals(),
      { cadence: 'daily', periodKey: TODAY, title: 'Deep Work', targetCount: 1, repeats: true },
      TODAY,
      NOW,
    );
    expect(state.entries[0].id).toBe(materializedEntryId(state.templates[0].id, TODAY));
  });

  it('never rewrites a line that was crossed off', () => {
    let state = materializeToday(goals({ templates: [template()] }), TODAY);
    const lineId = state.entries[0].id;
    // A tombstone alone (the template still active, as after a merge) keeps the line off.
    state = { ...state, entries: [], tombstones: { [lineId]: NOW } };
    expect(materializeToday(state, TODAY)).toBe(state);
  });
});

describe('waitingGoals', () => {
  it('lists a daily template with no line yet that skips today, with the next day it repeats on', () => {
    const state = goals({
      templates: [
        template({ id: 'gym', title: 'Gym', weekdays: [1, 3], sortOrder: 2 }),
        template({ id: 'sat', title: 'Long run', weekdays: [6], sortOrder: 1 }),
      ],
    });
    expect(waitingGoals(state, TODAY)).toMatchObject([
      { templateId: 'sat', title: 'Long run', startsOn: '2026-08-22' },
      { templateId: 'gym', title: 'Gym', startsOn: '2026-08-24' },
    ]);
  });

  it("opens each goal's edit form from its template, repeating", () => {
    const state = goals({
      templates: [
        template({
          id: 'gym',
          title: 'Gym',
          targetCount: 2,
          checkLabels: ['Am', 'Pm'],
          weekdays: [1, 3],
        }),
      ],
    });
    expect(waitingGoals(state, TODAY)[0].draft).toEqual({
      title: 'Gym',
      targetCount: 2,
      checkLabels: ['Am', 'Pm'],
      weekdays: [1, 3],
      repeats: true,
    });
  });

  it('leaves out a template that repeats today, one with a line on any page, a retired one, and other cadences', () => {
    const state = goals({
      templates: [
        template({ id: 'today', weekdays: [5] }),
        template({ id: 'everyDay' }),
        template({ id: 'written', weekdays: [1] }),
        template({ id: 'off', weekdays: [1], retiredAt: NOW }),
        template({ id: 'wk', cadence: 'weekly', weekdays: [1] }),
        template({ id: 'yr', cadence: 'annual' }),
      ],
      entries: [entry({ templateId: 'written', periodKey: '2026-08-17' })],
    });
    expect(waitingGoals(state, TODAY)).toEqual([]);
  });

  it('lets a goal added on a day it skips wait, then writes its line on its first day', () => {
    const added = addGoal(
      goals(),
      {
        cadence: 'daily',
        periodKey: TODAY,
        title: 'Gym',
        targetCount: 1,
        repeats: true,
        weekdays: [1, 3],
      },
      TODAY,
      NOW,
    );
    expect(waitingGoals(added, TODAY).map((w) => w.title)).toEqual(['Gym']);

    const monday = materializeToday(added, '2026-08-24');
    expect(waitingGoals(monday, '2026-08-24')).toEqual([]);
    expect(titlesOn(monday, '2026-08-24')).toEqual(['Gym']);
  });
});

describe('waitingGoalLabel', () => {
  it('names the goal and the day it starts', () => {
    expect(waitingGoalLabel({ title: 'Gym', startsOn: '2026-08-24' })).toBe(
      'Gym · starts Mon 8/24',
    );
  });
});
