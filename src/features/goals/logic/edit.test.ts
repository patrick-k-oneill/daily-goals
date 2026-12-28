import {
  addGoal,
  carriedEntryId,
  clampChecks,
  cycleCheck,
  ensurePeriod,
  entriesForPeriod,
  EVERY_WEEKDAY,
  hasCheckLabels,
  isRecurring,
  lineEditForm,
  managesGoal,
  materializedEntryId,
  materializeToday,
  MAX_CHECK_LABEL_LENGTH,
  MAX_CHECKS,
  mergeGoals,
  removeGoal,
  removeWaitingGoal,
  startedTemplateId,
  startRepeating,
  stopRepeating,
  toggleWeekday,
  updateGoal,
  updateWaitingGoal,
  waitingGoals,
} from '.';
import type { GoalEntry, Goals } from '../types';
import { byId, entry, goals, LATER, NOW, template, titlesOn, TODAY } from './test-fixtures';

describe('addGoal', () => {
  const input = { cadence: 'daily' as const, periodKey: TODAY, title: 'Deep Work', targetCount: 2 };

  it('writes a one-off line at the bottom of the section with trimmed title and empty checks', () => {
    const state = addGoal(
      goals({ entries: [entry({ sortOrder: 3 })] }),
      { ...input, title: '  Deep Work  ', repeats: false },
      TODAY,
      NOW,
    );
    expect(titlesOn(state, TODAY)).toEqual(['One-off', 'Deep Work']);
    expect(state.entries[1]).toMatchObject({
      title: 'Deep Work',
      checks: ['empty', 'empty'],
      templateId: undefined,
      sortOrder: 4,
    });
    expect(state.templates).toHaveLength(0);
  });

  it('writes nothing for a blank title', () => {
    const start = goals();
    expect(addGoal(start, { ...input, title: '   ', repeats: false }, TODAY, NOW)).toBe(start);
  });

  it('with repeats, creates a template that materializes on the next period', () => {
    const today = addGoal(goals(), { ...input, repeats: true }, TODAY, NOW);
    expect(today.templates).toHaveLength(1);
    expect(today.entries[0].templateId).toBe(today.templates[0].id);
    expect(ensurePeriod(today, 'daily', TODAY, TODAY)).toBe(today);

    const tomorrow = ensurePeriod(today, 'daily', '2026-08-22', '2026-08-22');
    expect(titlesOn(tomorrow, '2026-08-22')).toEqual(['Deep Work']);
    expect(tomorrow.entries[1].checks).toHaveLength(2);
  });

  it('with weekdays, writes the line today only on a named day, then on each named day after', () => {
    const scheduled = { ...input, repeats: true, weekdays: [5, 3, 1, 3] };
    const friday = addGoal(goals(), scheduled, TODAY, NOW);
    expect(friday.templates[0].weekdays).toEqual([1, 3, 5]);
    expect(titlesOn(friday, TODAY)).toEqual(['Deep Work']);

    const nextWeek = ['2026-08-22', '2026-08-23', '2026-08-24', '2026-08-25', '2026-08-26'];
    const written = nextWeek.reduce((state, day) => ensurePeriod(state, 'daily', day, day), friday);
    expect(nextWeek.filter((day) => titlesOn(written, day).length > 0)).toEqual([
      '2026-08-24', // Mon
      '2026-08-26', // Wed
    ]);

    const saturday = addGoal(goals(), { ...scheduled, periodKey: '2026-08-22' }, '2026-08-22', NOW);
    expect(saturday.templates).toHaveLength(1);
    expect(saturday.entries).toHaveLength(0);
  });

  it('on a past page, writes a one-off line however Repeats is set', () => {
    for (const [cadence, periodKey] of [
      ['daily', '2026-08-20'],
      ['weekly', '2026-W33'],
      ['annual', '2025'],
    ] as const) {
      const state = addGoal(goals(), { ...input, cadence, periodKey, repeats: true }, TODAY, NOW);
      expect(state.templates).toEqual([]);
      expect(state.entries).toHaveLength(1);
      expect(state.entries[0]).toMatchObject({ periodKey, templateId: undefined });
      expect(materializeToday(state, TODAY).entries).toHaveLength(1);
    }
  });

  it('on a past page a goal skips, still writes the line there and no template', () => {
    const sunday = addGoal(
      goals(),
      { ...input, periodKey: '2026-08-16', repeats: true, weekdays: [1, 2, 3, 4, 5] },
      TODAY,
      NOW,
    );
    expect(sunday.templates).toEqual([]);
    expect(titlesOn(sunday, '2026-08-16')).toEqual(['Deep Work']);
    expect(waitingGoals(sunday, TODAY)).toEqual([]);
  });

  it('stores no weekdays when every day or none is named, nor off the daily cadence', () => {
    const everyDay = addGoal(
      goals(),
      { ...input, repeats: true, weekdays: [...EVERY_WEEKDAY] },
      TODAY,
      NOW,
    );
    expect(everyDay.templates[0].weekdays).toBeUndefined();
    expect(JSON.stringify(everyDay)).not.toContain('weekdays');

    const none = addGoal(goals(), { ...input, repeats: true, weekdays: [0, 8, 2.5] }, TODAY, NOW);
    expect(none.templates[0].weekdays).toBeUndefined();
    expect(titlesOn(none, TODAY)).toEqual(['Deep Work']);

    const weekly = addGoal(
      goals(),
      { ...input, cadence: 'weekly', periodKey: '2026-W34', repeats: true, weekdays: [1] },
      TODAY,
      NOW,
    );
    expect(weekly.templates[0].weekdays).toBeUndefined();
    expect(weekly.entries).toHaveLength(1);
  });

  it('gives a repeating goal added beside a waiting one a sort order of its own', () => {
    const waiting = addGoal(
      goals(),
      { ...input, title: 'Read', repeats: true, weekdays: [1] },
      TODAY,
      NOW,
    );
    const state = addGoal(waiting, { ...input, repeats: true }, TODAY, NOW);

    expect(state.templates.map((t) => t.sortOrder)).toEqual([1, 2]);
    const monday = ensurePeriod(state, 'daily', '2026-08-24', '2026-08-24');
    expect(titlesOn(monday, '2026-08-24')).toEqual(['Read', 'Deep Work']);
  });

  it('keeps the check count between one and the maximum', () => {
    expect(
      addGoal(goals(), { ...input, targetCount: 0, repeats: false }, TODAY, NOW).entries[0].checks,
    ).toHaveLength(1);
    expect(
      addGoal(goals(), { ...input, targetCount: 99, repeats: true }, TODAY, NOW).templates[0]
        .targetCount,
    ).toBe(MAX_CHECKS);
  });

  it('writes one trimmed, capped label per check onto the line and its template', () => {
    const state = addGoal(
      goals(),
      {
        ...input,
        targetCount: 3,
        checkLabels: [' Legs ', 'Push-ups', 'Pull', 'Extra'],
        repeats: true,
      },
      TODAY,
      NOW,
    );
    expect(state.entries[0].checkLabels).toEqual(['Legs', 'Push-u', 'Pull']);
    expect(state.templates[0].checkLabels).toEqual(['Legs', 'Push-u', 'Pull']);
    expect('Push-u').toHaveLength(MAX_CHECK_LABEL_LENGTH);
  });

  it('leaves unlabeled boxes blank and stores nothing when every label is blank', () => {
    const partial = addGoal(
      goals(),
      {
        ...input,
        targetCount: 3,
        checkLabels: ['Legs'],
        repeats: false,
      },
      TODAY,
      NOW,
    );
    expect(partial.entries[0].checkLabels).toEqual(['Legs', '', '']);

    const blank = addGoal(
      goals(),
      { ...input, checkLabels: ['', '  '], repeats: true },
      TODAY,
      NOW,
    );
    expect(blank.entries[0].checkLabels).toBeUndefined();
    expect(blank.templates[0].checkLabels).toBeUndefined();
    expect(JSON.stringify(blank)).not.toContain('checkLabels');
  });

  it('drops labels from a one-check line', () => {
    const state = addGoal(
      goals(),
      {
        ...input,
        targetCount: 1,
        checkLabels: ['Legs'],
        repeats: false,
      },
      TODAY,
      NOW,
    );
    expect(state.entries[0].checkLabels).toBeUndefined();
  });
});

describe('check marks', () => {
  it('cycles one check empty → done → missed → empty, leaving the others alone', () => {
    let state = goals({ entries: [entry({ checks: ['empty', 'empty'] })] });
    state = cycleCheck(state, 'e1', 1, NOW);
    expect(state.entries[0].checks).toEqual(['empty', 'done']);
    state = cycleCheck(state, 'e1', 1, NOW);
    expect(state.entries[0].checks).toEqual(['empty', 'missed']);
    state = cycleCheck(state, 'e1', 1, NOW);
    expect(state.entries[0].checks).toEqual(['empty', 'empty']);
  });

  it('ignores unknown entries', () => {
    const start = goals({ entries: [entry()] });
    expect(cycleCheck(start, 'missing', 0, NOW)).toBe(start);
  });
});

describe('updateGoal', () => {
  const recurring = () =>
    goals({
      templates: [template({ id: 't1', title: 'Daily Prod', targetCount: 3 })],
      entries: [
        entry({
          id: 'e1',
          templateId: 't1',
          title: 'Daily Prod',
          checks: ['done', 'missed', 'empty'],
        }),
      ],
    });

  it('renames the line and its template together', () => {
    const state = updateGoal(recurring(), 'e1', { title: 'Deep Work' }, TODAY, NOW);
    expect(state.entries[0].title).toBe('Deep Work');
    expect(state.templates[0].title).toBe('Deep Work');
  });

  it('resizes checks preserving marks and carries the new count to future pages', () => {
    const grown = updateGoal(recurring(), 'e1', { targetCount: 5 }, TODAY, NOW);
    expect(grown.entries[0].checks).toEqual(['done', 'missed', 'empty', 'empty', 'empty']);
    expect(grown.templates[0].targetCount).toBe(5);

    const shrunk = updateGoal(recurring(), 'e1', { targetCount: 2 }, TODAY, NOW);
    expect(shrunk.entries[0].checks).toEqual(['done', 'missed']);

    const tomorrow = ensurePeriod(grown, 'daily', '2026-08-22', '2026-08-22');
    expect(tomorrow.entries[1].checks).toHaveLength(5);
  });

  it('leaves templates untouched for one-off lines and keeps the old title when blanked', () => {
    const start = goals({ templates: [template()], entries: [entry({ title: 'Keep me' })] });
    const renamed = updateGoal(start, 'e1', { title: 'Renamed' }, TODAY, NOW);
    expect(renamed.entries[0].title).toBe('Renamed');
    expect(renamed.templates).toBe(start.templates);

    expect(updateGoal(start, 'e1', { title: '   ' }, TODAY, NOW).entries[0].title).toBe('Keep me');
    expect(updateGoal(start, 'missing', { title: 'X' }, TODAY, NOW)).toBe(start);
  });

  it('labels the checks of the line and its template, so the next page inherits them', () => {
    const yesterday = entry({
      id: 'y',
      templateId: 't1',
      periodKey: '2026-08-20',
      checks: ['done'],
    });
    const start = recurring();
    start.entries.push(yesterday);

    const labeled = updateGoal(
      start,
      'e1',
      { checkLabels: [' Legs', 'Push', 'Pull '] },
      TODAY,
      NOW,
    );
    expect(labeled.entries[0].checkLabels).toEqual(['Legs', 'Push', 'Pull']);
    expect(labeled.entries[0].checks).toEqual(['done', 'missed', 'empty']);
    expect(labeled.templates[0].checkLabels).toEqual(['Legs', 'Push', 'Pull']);
    expect(labeled.entries[1]).toBe(yesterday);

    const tomorrow = ensurePeriod(labeled, 'daily', '2026-08-22', '2026-08-22');
    expect(tomorrow.entries[2].checkLabels).toEqual(['Legs', 'Push', 'Pull']);
  });

  it('fits labels to a new count: shrink trims, grow leaves new boxes blank, one check drops them', () => {
    const labeled = updateGoal(
      recurring(),
      'e1',
      { checkLabels: ['Legs', 'Push', 'Pull'] },
      TODAY,
      NOW,
    );

    const shrunk = updateGoal(labeled, 'e1', { targetCount: 2 }, TODAY, NOW);
    expect(shrunk.entries[0].checkLabels).toEqual(['Legs', 'Push']);
    expect(shrunk.templates[0].checkLabels).toEqual(['Legs', 'Push']);

    const grown = updateGoal(labeled, 'e1', { targetCount: 5 }, TODAY, NOW);
    expect(grown.entries[0].checkLabels).toEqual(['Legs', 'Push', 'Pull', '', '']);
    expect(grown.entries[0].checks).toEqual(['done', 'missed', 'empty', 'empty', 'empty']);

    const single = updateGoal(labeled, 'e1', { targetCount: 1 }, TODAY, NOW);
    expect(single.entries[0].checkLabels).toBeUndefined();
    expect(single.templates[0].checkLabels).toBeUndefined();
  });

  it('stores all-blank labels as none, and keeps the labels when the patch omits them', () => {
    const labeled = updateGoal(
      recurring(),
      'e1',
      { checkLabels: ['Legs', 'Push', 'Pull'] },
      TODAY,
      NOW,
    );
    expect(updateGoal(labeled, 'e1', { title: 'Lift' }, TODAY, NOW).entries[0].checkLabels).toEqual(
      ['Legs', 'Push', 'Pull'],
    );

    const cleared = updateGoal(labeled, 'e1', { checkLabels: ['', ' ', ''] }, TODAY, NOW);
    expect(cleared.entries[0].checkLabels).toBeUndefined();
    expect(cleared.templates[0].checkLabels).toBeUndefined();
    expect(JSON.stringify(cleared)).not.toContain('checkLabels');
  });

  it('reschedules the template for future pages, leaving every line already written in place', () => {
    const yesterday = entry({
      id: 'y',
      templateId: 't1',
      periodKey: '2026-08-20',
      checks: ['done'],
    });
    const start = recurring();
    start.entries.push(yesterday);

    const weekend = updateGoal(start, 'e1', { weekdays: [6, 7] }, TODAY, NOW);
    expect(weekend.templates[0].weekdays).toEqual([6, 7]);
    expect(weekend.entries[0]).toMatchObject({
      id: 'e1',
      periodKey: TODAY,
      checks: ['done', 'missed', 'empty'],
    });
    expect(weekend.entries[1]).toBe(yesterday);

    expect(ensurePeriod(weekend, 'daily', '2026-08-22', '2026-08-22').entries).toHaveLength(3); // Sat
    expect(ensurePeriod(weekend, 'daily', '2026-08-24', '2026-08-24')).toBe(weekend); // Mon

    expect(updateGoal(weekend, 'e1', { title: 'Lift' }, TODAY, NOW).templates[0].weekdays).toEqual([
      6, 7,
    ]);
    const everyDay = updateGoal(weekend, 'e1', { weekdays: [...EVERY_WEEKDAY] }, TODAY, NOW);
    expect(everyDay.templates[0].weekdays).toBeUndefined();
  });
  describe('on a past page', () => {
    /** Today's line and yesterday's, both written from the template. */
    const withYesterday = () => {
      const start = recurring();
      start.entries.push(
        entry({
          id: 'y',
          templateId: 't1',
          periodKey: '2026-08-20',
          title: 'Daily Prod',
          checks: ['done', 'done', 'empty'],
        }),
      );
      return start;
    };

    it("changes that line alone: the template and today's line stay as they were", () => {
      const start = withYesterday();
      const edited = updateGoal(
        start,
        'y',
        { title: 'Deep Work', targetCount: 4, checkLabels: ['A', 'B', 'C', 'D'], weekdays: [6, 7] },
        TODAY,
        NOW,
      );

      expect(byId(edited, 'y')).toMatchObject({
        title: 'Deep Work',
        checks: ['done', 'done', 'empty', 'empty'],
        checkLabels: ['A', 'B', 'C', 'D'],
        countAt: NOW,
        updatedAt: NOW,
      });
      expect(edited.templates).toBe(start.templates);
      expect(byId(edited, 'e1')).toBe(start.entries[0]);
      expect(materializeToday(edited, TODAY)).toBe(edited);
    });

    it('neither stops a goal nor starts one, whatever the edit asks', () => {
      const start = withYesterday();
      expect(updateGoal(start, 'y', { repeats: false }, TODAY, NOW).templates).toBe(
        start.templates,
      );

      const oneOff = goals({ entries: [entry({ id: 'old', periodKey: '2026-08-20' })] });
      expect(updateGoal(oneOff, 'old', { repeats: true }, TODAY, NOW).templates).toEqual([]);
    });
  });

  describe('on the line that stands for its goal', () => {
    it('stops the goal in the same save when the edit turns Repeats off', () => {
      const saved = updateGoal(recurring(), 'e1', { title: 'Lift', repeats: false }, TODAY, NOW);
      expect(saved.entries[0]).toMatchObject({ title: 'Lift', templateId: 't1', updatedAt: NOW });
      expect(saved.templates[0]).toMatchObject({
        title: 'Lift',
        retiredAt: NOW,
        retiredOn: TODAY,
      });
    });

    it('starts a one-off repeating in the same save, on the weekdays chosen', () => {
      const start = goals({ entries: [entry({ title: 'Run' })] });
      const saved = updateGoal(
        start,
        'e1',
        { targetCount: 2, weekdays: [1, 3, 5], repeats: true },
        TODAY,
        NOW,
      );

      expect(saved.templates).toHaveLength(1);
      expect(saved.templates[0]).toMatchObject({
        title: 'Run',
        targetCount: 2,
        weekdays: [1, 3, 5],
      });
      expect(saved.entries[0].templateId).toBe(saved.templates[0].id);
    });

    it('leaves the goal as it is when the edit says what already holds, or nothing', () => {
      const start = recurring();
      expect(updateGoal(start, 'e1', { repeats: true }, TODAY, NOW).templates[0]).toBe(
        start.templates[0],
      );
      expect(
        updateGoal(start, 'e1', { title: 'Lift' }, TODAY, NOW).templates[0].retiredAt,
      ).toBeUndefined();
    });

    it('lets the latest line of a goal stand in for it on a day the goal skips', () => {
      const SATURDAY = '2026-08-22';
      const weekdays = [1, 2, 3, 4, 5];
      const line = (periodKey: string) =>
        entry({ id: `t1:${periodKey}`, templateId: 't1', periodKey, title: 'Daily Prod' });
      const start = goals({
        templates: [template({ title: 'Daily Prod', targetCount: 1, weekdays })],
        entries: [line('2026-08-20'), line('2026-08-21')],
      });

      const renamed = updateGoal(start, 't1:2026-08-21', { title: 'Deep Work' }, SATURDAY, NOW);
      expect(renamed.templates[0]).toMatchObject({ title: 'Deep Work', weekdays });

      const stopped = updateGoal(start, 't1:2026-08-21', { repeats: false }, SATURDAY, NOW);
      expect(stopped.templates[0]).toMatchObject({ retiredAt: NOW, retiredOn: SATURDAY });

      const earlier = updateGoal(start, 't1:2026-08-20', { title: 'Deep Work' }, SATURDAY, NOW);
      expect(earlier.templates).toBe(start.templates);
    });

    it('writes no stale title or count from the line back onto a template changed elsewhere', () => {
      const ticked = cycleCheck(recurring(), 'e1', 2, LATER);
      const elsewhere = goals({
        templates: [
          template({ id: 't1', title: 'Deep Work', targetCount: 4, countAt: NOW, updatedAt: NOW }),
        ],
        entries: recurring().entries,
      });
      const merged = mergeGoals(ticked, elsewhere);
      expect(byId(merged, 'e1')).toMatchObject({
        title: 'Daily Prod',
        checks: ['done', 'missed', 'done'],
      });

      const recounted = updateGoal(merged, 'e1', { targetCount: 5 }, TODAY, LATER);
      expect(recounted.templates[0]).toMatchObject({ title: 'Deep Work', targetCount: 5 });

      const renamed = updateGoal(merged, 'e1', { title: 'Lift' }, TODAY, LATER);
      expect(renamed.templates[0]).toMatchObject({ title: 'Lift', targetCount: 4 });
    });

    it('writes no stale labels from the line back onto a template relabeled elsewhere', () => {
      const start = goals({
        templates: [template({ targetCount: 2, checkLabels: ['Legs', 'Push'] })],
        entries: [
          entry({
            id: 't1:2026-08-21',
            templateId: 't1',
            title: 'Daily Prod',
            checks: ['done', 'empty'],
            checkLabels: ['Old', 'Lbl'],
          }),
        ],
      });

      const renamed = updateGoal(
        start,
        't1:2026-08-21',
        { title: 'Lift', targetCount: 2, checkLabels: ['Old', 'Lbl'] },
        TODAY,
        LATER,
      );
      expect(renamed.templates[0]).toMatchObject({ title: 'Lift', checkLabels: ['Legs', 'Push'] });

      const relabeled = updateGoal(
        start,
        't1:2026-08-21',
        { title: 'Daily Prod', targetCount: 2, checkLabels: ['Squat', 'Bench'] },
        TODAY,
        LATER,
      );
      expect(relabeled.templates[0].checkLabels).toEqual(['Squat', 'Bench']);
    });

    it('leaves a retired template alone when the line kept from a stopped goal is edited', () => {
      const stopped = stopRepeating(recurring(), 'e1', TODAY, NOW);
      const edited = updateGoal(stopped, 'e1', { title: 'Renamed', targetCount: 5 }, TODAY, LATER);
      expect(edited.entries[0]).toMatchObject({ title: 'Renamed', updatedAt: LATER });
      expect(edited.entries[0].checks).toHaveLength(5);
      expect(edited.templates).toBe(stopped.templates);
    });
  });
});

describe('managesGoal', () => {
  const YESTERDAY = '2026-08-20';
  const line = (periodKey: string, overrides: Partial<GoalEntry> = {}) =>
    entry({ id: `t1:${periodKey}`, templateId: 't1', periodKey, ...overrides });

  it('holds for any line on the current period of its cadence, recurring or not', () => {
    const start = goals({
      templates: [template()],
      entries: [
        line(TODAY),
        entry({ id: 'one-off' }),
        entry({ id: 'week', cadence: 'weekly', periodKey: '2026-W34' }),
      ],
    });
    expect(start.entries.map((e) => managesGoal(start, e, TODAY))).toEqual([true, true, true]);
    expect(managesGoal(start, start.entries[2], '2026-08-24')).toBe(false);
  });

  it('holds for no past line while the goal has a line on the current period', () => {
    const start = goals({ templates: [template()], entries: [line(YESTERDAY), line(TODAY)] });
    expect(managesGoal(start, start.entries[0], TODAY)).toBe(false);
  });

  it('holds for the latest line of a recurring goal with no line on the current period, and no earlier one', () => {
    const start = goals({
      templates: [template()],
      entries: [line('2026-08-19'), line(YESTERDAY)],
    });
    expect(start.entries.map((e) => managesGoal(start, e, TODAY))).toEqual([false, true]);
  });

  it('never holds for a past one-off line, nor for a past line kept from a stopped goal', () => {
    const start = goals({
      templates: [template({ retiredAt: NOW, retiredOn: YESTERDAY })],
      entries: [line(YESTERDAY), entry({ id: 'one-off', periodKey: YESTERDAY })],
    });
    expect(start.entries.map((e) => managesGoal(start, e, TODAY))).toEqual([false, false]);
    expect(start.entries.map((e) => isRecurring(start, e))).toEqual([false, false]);
  });
});

describe('lineEditForm', () => {
  const YESTERDAY = '2026-08-20';
  const weekdays = [1, 3, 5];
  const line = (periodKey: string, overrides: Partial<GoalEntry> = {}) =>
    entry({ id: `t1:${periodKey}`, templateId: 't1', periodKey, ...overrides });

  it("opens today's line of a repeating goal with Repeats on and its template's weekdays, stopping the goal on Remove", () => {
    const start = goals({
      templates: [template({ weekdays })],
      entries: [
        line(TODAY, { title: 'Daily Prod', checks: ['done', 'empty'], checkLabels: ['A', 'B'] }),
      ],
    });
    expect(lineEditForm(start, start.entries[0], TODAY)).toEqual({
      draft: {
        title: 'Daily Prod',
        targetCount: 2,
        checkLabels: ['A', 'B'],
        weekdays,
        repeats: true,
      },
      canRepeat: true,
      stopsGoal: true,
      canSaveForLater: false,
    });
  });

  it("offers no Repeats on a past page's line of that goal, and removing it leaves the goal repeating", () => {
    const start = goals({
      templates: [template({ weekdays })],
      entries: [line(YESTERDAY), line(TODAY)],
    });
    expect(lineEditForm(start, start.entries[0], TODAY)).toMatchObject({
      canRepeat: false,
      stopsGoal: false,
      canSaveForLater: false,
    });
  });

  it('stops the goal from the latest line of a goal on a day it skips', () => {
    const start = goals({
      templates: [template({ weekdays: [4] })],
      entries: [line(YESTERDAY)],
    });
    expect(lineEditForm(start, start.entries[0], TODAY)).toMatchObject({
      draft: { repeats: true, weekdays: [4] },
      canRepeat: true,
      stopsGoal: true,
    });
  });

  it("offers Save For Later on today's one-off, with every weekday and Repeats off", () => {
    const start = goals({ entries: [entry()] });
    expect(lineEditForm(start, start.entries[0], TODAY)).toEqual({
      draft: {
        title: 'One-off',
        targetCount: 1,
        checkLabels: [],
        weekdays: EVERY_WEEKDAY,
        repeats: false,
      },
      canRepeat: true,
      stopsGoal: false,
      canSaveForLater: true,
    });
  });

  it('opens the line kept from a stopped goal with Repeats off, and removing it stops nothing', () => {
    const start = stopRepeating(
      goals({ templates: [template({ weekdays })], entries: [line(TODAY)] }),
      `t1:${TODAY}`,
      TODAY,
      NOW,
    );
    expect(lineEditForm(start, start.entries[0], TODAY)).toMatchObject({
      draft: { repeats: false },
      canRepeat: true,
      stopsGoal: false,
    });
  });

  it('labels Remove by what removing the line does', () => {
    const start = goals({
      templates: [template({ weekdays })],
      entries: [line(YESTERDAY), line(TODAY), entry({ id: 'one-off' })],
    });
    for (const e of start.entries) {
      const removed = removeGoal(start, e.id, TODAY, NOW);
      const isStopped = removed.templates[0].retiredAt !== undefined;
      expect(lineEditForm(start, e, TODAY).stopsGoal).toBe(isStopped);
    }
  });
});

describe('clampChecks', () => {
  it('keeps a count between one check and the most a line holds', () => {
    expect([-2, 0, 1, 5, MAX_CHECKS, MAX_CHECKS + 3].map(clampChecks)).toEqual([
      1,
      1,
      1,
      5,
      MAX_CHECKS,
      MAX_CHECKS,
    ]);
  });
});

describe('hasCheckLabels', () => {
  it('is true only when some box carries a label', () => {
    expect(hasCheckLabels(undefined)).toBe(false);
    expect(hasCheckLabels([])).toBe(false);
    expect(hasCheckLabels(['', '  '])).toBe(false);
    expect(hasCheckLabels(['', 'Pull'])).toBe(true);
  });
});

describe('toggleWeekday', () => {
  it('turns a day off or on, but never the last day left', () => {
    expect(toggleWeekday([1, 3, 5], 3)).toEqual([1, 5]);
    expect(toggleWeekday([1, 5], 3)).toEqual([1, 5, 3]);
    const onlyDay = [3];
    expect(toggleWeekday(onlyDay, 3)).toBe(onlyDay);
  });
});

describe('removeGoal', () => {
  it('crosses a one-off line off the page, leaving a tombstone', () => {
    const start = goals({ entries: [entry({ id: 'a' }), entry({ id: 'b' })] });
    const state = removeGoal(start, 'a', TODAY, NOW);
    expect(state.entries.map((e) => e.id)).toEqual(['b']);
    expect(state.tombstones).toEqual({ a: NOW });
  });

  it("takes a past page's line off alone: the goal keeps repeating", () => {
    const yesterday = entry({ id: 't1:2026-08-20', templateId: 't1', periodKey: '2026-08-20' });
    const start = materializeToday(goals({ templates: [template()], entries: [yesterday] }), TODAY);

    const state = removeGoal(start, 't1:2026-08-20', TODAY, NOW);
    expect(byId(state, 't1:2026-08-20')).toBeUndefined();
    expect(state.tombstones).toEqual({ 't1:2026-08-20': NOW });
    expect(state.templates).toBe(start.templates);
    expect(materializeToday(state, '2026-08-22').entries.map((e) => e.id)).toEqual([
      't1:2026-08-21',
      't1:2026-08-22',
    ]);
  });

  it('retires a goal from its latest line on a day the goal skips', () => {
    const friday = entry({ id: 't1:2026-08-21', templateId: 't1' });
    const start = goals({
      templates: [template({ weekdays: [1, 2, 3, 4, 5] })],
      entries: [friday],
    });

    const state = removeGoal(start, 't1:2026-08-21', '2026-08-22', NOW);
    expect(state.templates[0]).toMatchObject({ retiredAt: NOW, retiredOn: '2026-08-22' });
  });

  it('retires a recurring goal so it returns to neither this page nor the next', () => {
    let state = ensurePeriod(goals({ templates: [template()] }), 'daily', TODAY, TODAY);
    state = removeGoal(state, state.entries[0].id, TODAY, NOW);
    expect(state.entries).toHaveLength(0);
    expect(state.templates[0]).toMatchObject({ retiredAt: NOW, retiredOn: TODAY, updatedAt: NOW });

    expect(ensurePeriod(state, 'daily', TODAY, TODAY)).toBe(state);
    expect(ensurePeriod(state, 'daily', '2026-08-22', '2026-08-22')).toBe(state);
  });

  it('ignores unknown entries', () => {
    const start = goals({ entries: [entry()] });
    expect(removeGoal(start, 'missing', TODAY, NOW)).toBe(start);
  });
});

describe('stopRepeating', () => {
  /** Yesterday's and today's lines of one recurring goal, today's with a check done. */
  function recurringGoal(): Goals {
    const yesterday = entry({
      id: 't1:2026-08-20',
      templateId: 't1',
      periodKey: '2026-08-20',
      title: 'Daily Prod',
      checks: ['done', 'missed'],
      updatedAt: '2026-08-20T09:00:00.000Z',
    });
    const written = materializeToday(
      goals({ templates: [template({ targetCount: 2 })], entries: [yesterday] }),
      TODAY,
    );
    return cycleCheck(written, 't1:2026-08-21', 0, NOW);
  }

  it('retires the template and keeps the line where it was written, with its checks', () => {
    const start = recurringGoal();
    const state = stopRepeating(start, 't1:2026-08-21', TODAY, LATER);

    expect(state.templates[0]).toMatchObject({
      retiredAt: LATER,
      retiredOn: TODAY,
      updatedAt: LATER,
    });
    expect(byId(state, 't1:2026-08-21')).toEqual({
      ...byId(start, 't1:2026-08-21'),
      updatedAt: LATER,
    });
    expect(byId(state, 't1:2026-08-21')).toMatchObject({
      templateId: 't1',
      checks: ['done', 'empty'],
    });
  });

  it('writes the goal on no later page and leaves past pages as they were', () => {
    const start = recurringGoal();
    const state = stopRepeating(start, 't1:2026-08-21', TODAY, LATER);

    expect(materializeToday(state, TODAY)).toBe(state);
    expect(materializeToday(state, '2026-08-22')).toBe(state);
    expect(byId(state, 't1:2026-08-20')).toBe(byId(start, 't1:2026-08-20'));
  });

  it('stops only the goal the line belongs to', () => {
    const start = materializeToday(
      goals({ templates: [template(), template({ id: 't2', title: 'Read', sortOrder: 2 })] }),
      TODAY,
    );
    const state = stopRepeating(start, 't1:2026-08-21', TODAY, NOW);
    expect(state.templates.map((t) => t.retiredAt)).toEqual([NOW, undefined]);
    expect(titlesOn(materializeToday(state, '2026-08-22'), '2026-08-22')).toEqual(['Read']);
  });

  it('ignores a one-off line, an unknown entry and a goal already stopped', () => {
    const start = goals({ templates: [template()], entries: [entry()] });
    expect(stopRepeating(start, 'e1', TODAY, NOW)).toBe(start);
    expect(stopRepeating(start, 'missing', TODAY, NOW)).toBe(start);

    const stopped = stopRepeating(recurringGoal(), 't1:2026-08-21', TODAY, NOW);
    expect(stopRepeating(stopped, 't1:2026-08-21', TODAY, LATER)).toBe(stopped);
  });

  it('keeps the moment of the stop when the kept line is crossed off later', () => {
    const stopped = stopRepeating(recurringGoal(), 't1:2026-08-21', TODAY, NOW);
    const removed = removeGoal(stopped, 't1:2026-08-21', TODAY, LATER);
    expect(byId(removed, 't1:2026-08-21')).toBeUndefined();
    expect(removed.templates[0]).toBe(stopped.templates[0]);
  });
});

describe('startRepeating', () => {
  const STARTED = startedTemplateId('e1', 1);

  it('makes a one-off line the first line of a new template, with its checks kept', () => {
    const line = entry({ checks: ['empty', 'empty'], checkLabels: ['AM', 'PM'], sortOrder: 3 });
    const start = cycleCheck(goals({ entries: [line] }), 'e1', 0, NOW);
    const state = startRepeating(start, 'e1', [5, 1, 3], LATER);

    expect(state.templates).toEqual([
      {
        id: STARTED,
        cadence: 'daily',
        title: 'One-off',
        targetCount: 2,
        checkLabels: ['AM', 'PM'],
        weekdays: [1, 3, 5],
        sortOrder: 3,
        updatedAt: LATER,
      },
    ]);
    expect(byId(state, 'e1')).toEqual({
      ...byId(start, 'e1'),
      templateId: STARTED,
      updatedAt: LATER,
    });
    expect(byId(state, 'e1')?.checks).toEqual(['done', 'empty']);
  });

  it('writes the goal on the next page and not a second time on its own', () => {
    const state = startRepeating(goals({ entries: [entry()] }), 'e1', undefined, NOW);

    expect(materializeToday(state, TODAY)).toBe(state);
    const tomorrow = materializeToday(state, '2026-08-22');
    expect(entriesForPeriod(tomorrow.entries, '2026-08-22')).toMatchObject([
      { id: materializedEntryId(STARTED, '2026-08-22'), templateId: STARTED, title: 'One-off' },
    ]);
  });

  it('writes no second line where the line was already carried over', () => {
    const yesterday = entry({ periodKey: '2026-08-20', title: 'Pay rent' });
    const carried = entry({
      id: carriedEntryId('e1', TODAY),
      title: 'Pay rent',
      carriedFrom: 'e1',
    });
    const start = goals({ entries: [yesterday, carried] });
    const state = startRepeating(start, 'e1', undefined, NOW);

    expect(materializeToday(state, TODAY)).toBe(state);
    expect(titlesOn(materializeToday(state, '2026-08-22'), '2026-08-22')).toEqual(['Pay rent']);
  });

  it('keeps a weekday schedule off a weekly goal', () => {
    const weekly = entry({ cadence: 'weekly', periodKey: '2026-W34' });
    const state = startRepeating(goals({ entries: [weekly] }), 'e1', [1, 3], NOW);
    expect(state.templates[0].weekdays).toBeUndefined();
  });

  it('starts a stopped goal as a new template and leaves the old one retired', () => {
    const written = materializeToday(goals({ templates: [template()] }), TODAY);
    const stopped = stopRepeating(written, 't1:2026-08-21', TODAY, NOW);
    const state = startRepeating(stopped, 't1:2026-08-21', undefined, LATER);
    const restarted = startedTemplateId('t1:2026-08-21', 1);

    expect(state.templates.map((t) => [t.id, t.retiredAt])).toEqual([
      ['t1', NOW],
      [restarted, undefined],
    ]);
    expect(byId(state, 't1:2026-08-21')?.templateId).toBe(restarted);
    const tomorrow = materializeToday(state, '2026-08-22');
    expect(entriesForPeriod(tomorrow.entries, '2026-08-22').map((e) => e.templateId)).toEqual([
      restarted,
    ]);
  });

  it('gives each start after a stop a template of its own', () => {
    const once = startRepeating(goals({ entries: [entry()] }), 'e1', undefined, NOW);
    const again = startRepeating(stopRepeating(once, 'e1', TODAY, LATER), 'e1', undefined, LATER);

    expect(again.templates.map((t) => [t.id, t.retiredAt])).toEqual([
      [STARTED, LATER],
      [startedTemplateId('e1', 2), undefined],
    ]);
    expect(byId(again, 'e1')?.templateId).toBe(startedTemplateId('e1', 2));
  });

  it('gives each restart of a line written by a started goal a template of its own', () => {
    const SATURDAY = '2026-08-22';
    const once = startRepeating(goals({ entries: [entry()] }), 'e1', undefined, NOW);
    const written = materializeToday(once, SATURDAY);
    const line = materializedEntryId(STARTED, SATURDAY);
    const restart = (state: Goals, now: string) =>
      startRepeating(stopRepeating(state, line, SATURDAY, now), line, undefined, now);
    const state = restart(restart(written, NOW), LATER);

    const ids = state.templates.map((t) => t.id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(ids.length);
    expect(byId(state, line)?.templateId).toBe(startedTemplateId(line, 2));
    expect(titlesOn(materializeToday(state, SATURDAY), SATURDAY)).toEqual(['One-off']);
  });

  it('rewrites a live started goal in place when its line lost the link, leaving others alone', () => {
    const live = template({ id: STARTED, title: 'Stale', sortOrder: 4 });
    const other = template({ id: 'read', title: 'Read', sortOrder: 2 });
    const start = goals({ templates: [live, other], entries: [entry()] });
    const state = startRepeating(start, 'e1', undefined, LATER);

    expect(state.templates.map((t) => t.id)).toEqual([STARTED, 'read']);
    expect(state.templates[0]).toMatchObject({ title: 'One-off', sortOrder: 4, updatedAt: LATER });
    expect(state.templates[1]).toBe(other);
    expect(byId(state, 'e1')?.templateId).toBe(STARTED);
  });

  it('ignores a line that already repeats and an unknown entry', () => {
    const start = materializeToday(goals({ templates: [template()] }), TODAY);
    expect(startRepeating(start, 't1:2026-08-21', undefined, NOW)).toBe(start);
    expect(startRepeating(start, 'missing', undefined, NOW)).toBe(start);
  });
});

describe('a waiting goal', () => {
  /** A Monday goal added on Friday: a template with no line on any page. */
  const gym = template({ id: 'gym', title: 'Gym', targetCount: 1, weekdays: [1] });
  const waiting = goals({ templates: [gym] });

  it('renames, recounts and relabels the template, stamping it', () => {
    const state = updateWaitingGoal(
      waiting,
      'gym',
      { title: '  Lift  ', targetCount: 3, checkLabels: ['Legs', 'Push', 'Pull'] },
      TODAY,
      NOW,
    );
    expect(state.templates[0]).toMatchObject({
      title: 'Lift',
      targetCount: 3,
      countAt: NOW,
      checkLabels: ['Legs', 'Push', 'Pull'],
      weekdays: [1],
      updatedAt: NOW,
    });
    expect(state.entries).toEqual([]);
    expect(waitingGoals(state, TODAY).map((w) => w.title)).toEqual(['Lift']);
  });

  it('keeps the title for a blank one and the count unstamped when it is unchanged', () => {
    const state = updateWaitingGoal(waiting, 'gym', { title: ' ', weekdays: [2] }, TODAY, NOW);
    expect(state.templates[0]).toMatchObject({ title: 'Gym', weekdays: [2], updatedAt: NOW });
    expect(state.templates[0].countAt).toBeUndefined();
  });

  it('stamps the count only when the count changes', () => {
    const start = goals({ templates: [{ ...gym, countAt: NOW, updatedAt: NOW }] });

    const recounted = updateWaitingGoal(start, 'gym', { targetCount: 2 }, TODAY, LATER);
    expect(recounted.templates[0]).toMatchObject({ countAt: LATER, updatedAt: LATER });

    const rescheduled = updateWaitingGoal(start, 'gym', { weekdays: [2] }, TODAY, LATER);
    expect(rescheduled.templates[0]).toMatchObject({ countAt: NOW, updatedAt: LATER });
  });

  it('leaves an edit that changes nothing unstamped', () => {
    const patch = { title: 'Gym', targetCount: 1, checkLabels: [], weekdays: [1], repeats: true };
    expect(updateWaitingGoal(waiting, 'gym', patch, TODAY, NOW)).toBe(waiting);
  });

  it("writes today's line once its weekdays name today", () => {
    const state = materializeToday(
      updateWaitingGoal(waiting, 'gym', { weekdays: [1, 5] }, TODAY, NOW),
      TODAY,
    );
    expect(titlesOn(state, TODAY)).toEqual(['Gym']);
    expect(waitingGoals(state, TODAY)).toEqual([]);
  });

  it.each([
    [
      'turning Repeats off',
      (g: Goals) => updateWaitingGoal(g, 'gym', { repeats: false }, TODAY, NOW),
    ],
    ['removing it', (g: Goals) => removeWaitingGoal(g, 'gym', TODAY, NOW)],
  ])('retires the template on %s, so no later day writes it', (_, stop) => {
    const state = stop(waiting);
    expect(state.templates[0]).toMatchObject({ retiredAt: NOW, retiredOn: TODAY, updatedAt: NOW });
    expect(waitingGoals(state, TODAY)).toEqual([]);

    const nextWeek = ['2026-08-24', '2026-08-25', '2026-08-31'];
    const later = nextWeek.reduce((s, day) => materializeToday(s, day), state);
    expect(later.entries).toEqual([]);
  });

  it.each([
    [
      'an edit',
      (g: Goals) => updateWaitingGoal(g, 'gym', { title: 'Lift', targetCount: 3 }, TODAY, NOW),
    ],
    [
      'turning Repeats off',
      (g: Goals) => updateWaitingGoal(g, 'gym', { repeats: false }, TODAY, NOW),
    ],
    ['removing it', (g: Goals) => removeWaitingGoal(g, 'gym', TODAY, NOW)],
  ])("leaves the pad's other goals alone on %s", (_, write) => {
    const read = template({ id: 'read', title: 'Read', sortOrder: 2 });
    const state = write(goals({ templates: [gym, read] }));

    expect(state.templates.map((t) => t.id)).toEqual(['gym', 'read']);
    expect(state.templates[0]).not.toBe(gym);
    expect(state.templates[1]).toBe(read);
  });

  it('changes nothing for a template with a line, a retired one, or an unknown one', () => {
    const written = goals({
      templates: [gym],
      entries: [entry({ id: 'gym:2026-08-17', templateId: 'gym', periodKey: '2026-08-17' })],
    });
    const retired = goals({ templates: [{ ...gym, retiredAt: NOW, retiredOn: TODAY }] });
    for (const start of [written, retired, waiting]) {
      const id = start === waiting ? 'missing' : 'gym';
      expect(updateWaitingGoal(start, id, { title: 'Lift', repeats: false }, TODAY, LATER)).toBe(
        start,
      );
      expect(removeWaitingGoal(start, id, TODAY, LATER)).toBe(start);
    }
  });
});

describe('stamps', () => {
  it('stamps every write with the moment it happens', () => {
    const start = goals({
      templates: [template()],
      entries: [entry({ id: 'e1', templateId: 't1', title: 'Daily Prod', checks: ['empty'] })],
    });
    expect(byId(cycleCheck(start, 'e1', 0, NOW), 'e1')?.updatedAt).toBe(NOW);

    const edited = updateGoal(start, 'e1', { title: 'Deep Work' }, TODAY, NOW);
    expect(byId(edited, 'e1')?.updatedAt).toBe(NOW);
    expect(edited.templates[0].updatedAt).toBe(NOW);

    const added = addGoal(
      start,
      { cadence: 'daily', periodKey: TODAY, title: 'New', targetCount: 1, repeats: true },
      TODAY,
      NOW,
    );
    expect(added.entries[1].updatedAt).toBe(NOW);
    expect(added.templates[1].updatedAt).toBe(NOW);
  });
});
