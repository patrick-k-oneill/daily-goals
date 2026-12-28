import {
  canPause,
  cycleCheck,
  goalStreak,
  isPaused,
  isRecurring,
  managesGoal,
  materializeToday,
  mergeGoals,
  pauseGoal,
  putOffSuggestion,
  removeGoal,
  retireGoal,
  stopRepeating,
  suggestedAgainWhen,
  suggestionNote,
  suggestionSourceId,
  suggestionsFor,
  unpauseGoal,
  updateGoal,
  waitingGoals,
  yesterdaysEmptyChecks,
} from '.';
import type { Goals, GoalTemplate, PausedSuggestion, Reminder } from '../types';
import { byId, entry, goals, LATER, NOW, template, titlesOn, TODAY } from './test-fixtures';

describe('pausing a goal', () => {
  const YESTERDAY = '2026-08-20';
  const TOMORROW = '2026-08-22';
  const lineId = `t1:${TODAY}`;
  const labels = ['AM', 'PM'];

  function pad(overrides: Partial<GoalTemplate> = {}): Goals {
    return materializeToday(
      goals({ templates: [template({ targetCount: 2, checkLabels: labels, ...overrides })] }),
      TODAY,
    );
  }

  function paused(start = pad()): Goals {
    return pauseGoal(start, lineId, {}, TODAY, NOW);
  }

  function pausedSuggestion(overrides: Partial<PausedSuggestion> = {}): PausedSuggestion {
    return {
      kind: 'paused',
      templateId: 't1',
      cadence: 'daily',
      title: 'Daily Prod',
      targetCount: 2,
      checkLabels: labels,
      ...overrides,
    };
  }

  describe('pauseGoal', () => {
    it("takes this period's line off the page, keeping it, and no later period writes one", () => {
      const state = paused(cycleCheck(pad(), lineId, 0, NOW));
      expect(titlesOn(state, TODAY)).toEqual([]);
      expect(byId(state, lineId)).toMatchObject({ isPaused: true, checks: ['done', 'empty'] });
      expect(titlesOn(materializeToday(state, TOMORROW), TOMORROW)).toEqual([]);
      expect(state.templates[0]).toMatchObject({ pausedAt: NOW, pausedIn: TODAY });
      expect(state.templates[0].retiredAt).toBeUndefined();
    });

    it('saves what the form changed along with the pause', () => {
      const state = pauseGoal(pad(), lineId, { title: 'Prod', weekdays: [1, 5] }, TODAY, NOW);
      expect(state.templates[0]).toMatchObject({ title: 'Prod', weekdays: [1, 5], pausedAt: NOW });
      expect(byId(state, lineId)).toMatchObject({ title: 'Prod', isPaused: true });
    });

    it('keeps the lines already written on past pages', () => {
      const start = materializeToday(pad(), YESTERDAY);
      const state = paused(materializeToday(start, TODAY));
      expect(titlesOn(state, YESTERDAY)).toEqual(['Daily Prod']);
    });

    it('is offered only on the line that stands for a goal still repeating', () => {
      const start = materializeToday(pad(), YESTERDAY);
      const past = byId(start, `t1:${YESTERDAY}`)!;
      const today = byId(start, lineId)!;
      expect(canPause(start, today, TODAY)).toBe(true);
      expect(canPause(start, past, TODAY)).toBe(false);
      expect(canPause(start, entry({ id: 'one-off' }), TODAY)).toBe(false);
      expect(canPause(stopRepeating(start, lineId, TODAY, NOW), today, TODAY)).toBe(false);
      expect(pauseGoal(start, past.id, {}, TODAY, NOW)).toBe(start);
    });

    it('leaves the latest line of a goal paused on a day it skips managing nothing', () => {
      const start = goals({
        templates: [template({ weekdays: [4] })],
        entries: [entry({ id: `t1:${YESTERDAY}`, templateId: 't1', periodKey: YESTERDAY })],
      });
      const state = pauseGoal(start, `t1:${YESTERDAY}`, {}, TODAY, NOW);
      expect(titlesOn(state, YESTERDAY)).toEqual(['One-off']);
      expect(isPaused(state.templates[0])).toBe(true);
      expect(managesGoal(state, state.entries[0], TODAY)).toBe(false);
      expect(isRecurring(state, state.entries[0])).toBe(true);
    });
  });

  describe('as a suggestion', () => {
    it('is offered on its own section every period, marked paused', () => {
      const state = paused();
      expect(suggestionsFor(state, 'daily', TODAY, TODAY)).toEqual([pausedSuggestion()]);
      expect(suggestionsFor(state, 'daily', TOMORROW, TOMORROW)).toEqual([pausedSuggestion()]);
      expect(suggestionsFor(state, 'weekly', '2026-W34', TODAY)).toEqual([]);
      expect(suggestionNote(pausedSuggestion(), TODAY)).toBe('paused');
      expect(suggestionSourceId(pausedSuggestion())).toBe('t1');
    });

    it('is offered only on the days a daily goal repeats on', () => {
      const state = paused(pad({ weekdays: [5] }));
      expect(suggestionsFor(state, 'daily', TOMORROW, TOMORROW)).toEqual([]);
      expect(suggestionsFor(state, 'daily', '2026-08-28', '2026-08-28')).toHaveLength(1);
    });

    it('comes after the carryovers and before the due reminders', () => {
      const state: Goals = {
        ...paused(),
        entries: [...paused().entries, entry({ id: 'left', periodKey: YESTERDAY })],
      };
      const reminder: Reminder = { id: 'r1', title: 'Buy stamps', completed: false, dueDay: TODAY };
      const sources = suggestionsFor(state, 'daily', TODAY, TODAY, [reminder]);
      expect(sources.map(suggestionSourceId)).toEqual(['left', 't1', 'r1']);
    });

    it('is offered while another goal with its title is on the page', () => {
      const twin = template({ id: 't2', targetCount: 2 });
      const start = pad();
      const state = paused(
        materializeToday({ ...start, templates: [...start.templates, twin] }, TODAY),
      );
      expect(titlesOn(state, TODAY)).toEqual(['Daily Prod']);
      expect(suggestionsFor(state, 'daily', TODAY, TODAY)).toEqual([pausedSuggestion()]);
    });

    it('is hidden by Later until the next period', () => {
      const state = putOffSuggestion(paused(), 't1', TODAY);
      expect(suggestionsFor(state, 'daily', TODAY, TODAY)).toEqual([]);
      expect(suggestionsFor(state, 'daily', TOMORROW, TOMORROW)).toEqual([pausedSuggestion()]);
    });

    it('put off, says the next day it is offered on', () => {
      const every = paused();
      expect(suggestedAgainWhen(every, pausedSuggestion(), 'daily', TODAY)).toBe('tomorrow');
      const mondaysAndFridays = paused(pad({ weekdays: [1, 5] }));
      expect(suggestedAgainWhen(mondaysAndFridays, pausedSuggestion(), 'daily', TODAY)).toBe(
        'on Mon 8/24',
      );
      const weekly = pausedSuggestion({ cadence: 'weekly' });
      expect(suggestedAgainWhen(every, weekly, 'weekly', TODAY)).toBe('next week');
    });

    it('never waits for a first day while it is paused, its only line removed', () => {
      const start = materializeToday(
        goals({ templates: [template({ weekdays: [4] })] }),
        YESTERDAY,
      );
      const pastLine = `t1:${YESTERDAY}`;
      const state = removeGoal(pauseGoal(start, pastLine, {}, TODAY, NOW), pastLine, TODAY, LATER);
      expect(state.entries).toEqual([]);
      expect(waitingGoals(state, TODAY)).toEqual([]);
      expect(isPaused(state.templates[0])).toBe(true);
    });

    it('is never offered as a carryover of its paused line', () => {
      const state = paused();
      const sources = suggestionsFor(state, 'daily', TOMORROW, TOMORROW).map((s) => s.kind);
      expect(sources).toEqual(['paused']);
    });
  });

  describe('unpauseGoal', () => {
    it('on the period it was paused brings its line back as it was, checks and all', () => {
      const state = unpauseGoal(paused(cycleCheck(pad(), lineId, 0, NOW)), 't1', TODAY, LATER);
      expect(titlesOn(state, TODAY)).toEqual(['Daily Prod']);
      expect(byId(state, lineId)).toMatchObject({ checks: ['done', 'empty'], updatedAt: LATER });
      expect(byId(state, lineId)?.isPaused).toBeUndefined();
      expect(isPaused(state.templates[0])).toBe(false);
      expect(suggestionsFor(state, 'daily', TODAY, TODAY)).toEqual([]);
    });

    it('on a later period writes its line with its title, checks, labels and place', () => {
      const start = paused(pad({ sortOrder: 3 }));
      const state = unpauseGoal(start, 't1', TOMORROW, LATER);
      expect(byId(state, `t1:${TOMORROW}`)).toMatchObject({
        templateId: 't1',
        title: 'Daily Prod',
        checks: ['empty', 'empty'],
        checkLabels: labels,
        sortOrder: 3,
        updatedAt: LATER,
      });
      expect(state.templates[0]).toMatchObject({ unpausedAt: LATER, unpausedIn: TOMORROW });
      expect(titlesOn(state, TODAY)).toEqual([]);
      expect(titlesOn(materializeToday(state, '2026-08-23'), '2026-08-23')).toEqual(['Daily Prod']);
    });

    it('keeps the weekdays it repeats on', () => {
      const start = paused(pad({ weekdays: [5, 6] }));
      const state = unpauseGoal(start, 't1', TOMORROW, LATER);
      expect(titlesOn(materializeToday(state, '2026-08-23'), '2026-08-23')).toEqual([]);
      expect(titlesOn(materializeToday(state, '2026-08-28'), '2026-08-28')).toEqual(['Daily Prod']);
    });

    it('does nothing to a goal that is not paused', () => {
      const start = pad();
      expect(unpauseGoal(start, 't1', TODAY, LATER)).toBe(start);
    });

    it('can be paused again, the later of the two deciding', () => {
      const unpaused = unpauseGoal(paused(), 't1', TODAY, LATER);
      const again = pauseGoal(unpaused, lineId, {}, TODAY, '2026-08-21T11:00:00.000Z');
      expect(titlesOn(again, TODAY)).toEqual([]);
      expect(isPaused(again.templates[0])).toBe(true);
    });
  });

  describe('retireGoal', () => {
    it('ends the goal for good, keeping every line already written', () => {
      const start = paused(materializeToday(pad(), YESTERDAY));
      const state = retireGoal(start, 't1', TOMORROW, LATER);
      expect(state.templates[0]).toMatchObject({ retiredAt: LATER, retiredOn: TOMORROW });
      expect(suggestionsFor(state, 'daily', TOMORROW, TOMORROW)).toEqual([]);
      expect(titlesOn(state, YESTERDAY)).toEqual(['Daily Prod']);
      expect(state.entries).toBe(start.entries);
      expect(unpauseGoal(state, 't1', TOMORROW, LATER)).toBe(state);
    });
  });

  it('neither breaks nor extends a streak on the periods it is paused', () => {
    const done = (periodKey: string) =>
      entry({ id: `d:${periodKey}`, periodKey, checks: ['done'] });
    const pausedLine = entry({
      id: 'p',
      templateId: 't1',
      periodKey: '2026-08-19',
      isPaused: true,
    });
    const entries = [done('2026-08-18'), pausedLine, done(YESTERDAY)];
    expect(goalStreak(entries, 'daily', TODAY, false)).toBe(2);
    expect(
      yesterdaysEmptyChecks(
        [{ ...pausedLine, periodKey: YESTERDAY }],
        {
          day: TODAY,
          today: TODAY,
          hour: 8,
        },
        undefined,
      ),
    ).toBe(0);
  });

  describe('merged with another copy', () => {
    const stale = () => materializeToday(pad(), TOMORROW);

    it('stays paused after a later edit from a copy that had not heard', () => {
      const renamed = updateGoal(pad(), lineId, { title: 'Prod' }, TODAY, LATER);
      const merged = mergeGoals(paused(), renamed);
      expect(merged.templates[0]).toMatchObject({ title: 'Prod', pausedAt: NOW });
      expect(isPaused(merged.templates[0])).toBe(true);
      expect(mergeGoals(renamed, paused())).toEqual(merged);
    });

    it('takes the later of a pause and an unpause', () => {
      const unpaused = unpauseGoal(paused(), 't1', TODAY, LATER);
      const pausedAgain = pauseGoal(unpaused, lineId, {}, TODAY, '2026-08-21T11:00:00.000Z');
      expect(isPaused(mergeGoals(paused(), unpaused).templates[0])).toBe(false);
      expect(isPaused(mergeGoals(unpaused, paused()).templates[0])).toBe(false);
      expect(isPaused(mergeGoals(unpaused, pausedAgain).templates[0])).toBe(true);
      expect(titlesOn(mergeGoals(paused(), unpaused), TODAY)).toEqual(['Daily Prod']);
    });

    it('keeps its line off the page when a copy that had not heard taps it later', () => {
      const tapped = cycleCheck(pad(), lineId, 0, LATER);
      const merged = mergeGoals(paused(), tapped);
      expect(titlesOn(merged, TODAY)).toEqual([]);
      expect(byId(merged, lineId)).toMatchObject({ isPaused: true, checks: ['done', 'empty'] });
      expect(mergeGoals(tapped, paused())).toEqual(merged);
      expect(mergeGoals(merged, tapped)).toEqual(merged);

      const unpaused = unpauseGoal(merged, 't1', TODAY, '2026-08-21T11:00:00.000Z');
      expect(titlesOn(mergeGoals(unpaused, tapped), TODAY)).toEqual(['Daily Prod']);
    });

    it('brings its line back when the unpause reaches a copy that tapped it later', () => {
      const evenLater = '2026-08-21T11:00:00.000Z';
      for (const cadence of ['daily', 'annual'] as const) {
        const start = pad({ cadence });
        const [{ id, periodKey }] = start.entries;
        const pausedPad = pauseGoal(start, id, {}, TODAY, NOW);
        const unpaused = unpauseGoal(pausedPad, 't1', periodKey, LATER);
        const tapped = mergeGoals(cycleCheck(start, id, 0, evenLater), pausedPad);
        expect(titlesOn(tapped, periodKey)).toEqual([]);

        const merged = mergeGoals(tapped, unpaused);
        expect(titlesOn(merged, periodKey)).toEqual(['Daily Prod']);
        expect(byId(merged, id)?.checks).toEqual(['done', 'empty']);
        expect(mergeGoals(unpaused, tapped)).toEqual(merged);
        expect(mergeGoals(merged, tapped)).toEqual(merged);
      }
    });

    it('drops the untouched lines a copy that had not heard wrote while it was paused', () => {
      const merged = mergeGoals(materializeToday(paused(), TOMORROW), stale());
      expect(titlesOn(merged, TODAY)).toEqual([]);
      expect(byId(merged, `t1:${TOMORROW}`)).toBeUndefined();

      const unpaused = unpauseGoal(merged, 't1', '2026-08-23', LATER);
      expect(byId(mergeGoals(unpaused, stale()), `t1:${TOMORROW}`)).toBeUndefined();
    });

    it('keeps a line a copy that had not heard wrote on', () => {
      const tapped = cycleCheck(stale(), `t1:${TOMORROW}`, 0, LATER);
      const merged = mergeGoals(materializeToday(paused(), TOMORROW), tapped);
      expect(byId(merged, `t1:${TOMORROW}`)?.checks).toEqual(['done', 'empty']);
    });
  });
});
