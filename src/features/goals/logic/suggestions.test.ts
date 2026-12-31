import {
  acceptSuggestion,
  acceptSuggestions,
  addableTogether,
  canSaveForLater,
  cycleCheck,
  DECLINE_UNDO_MS,
  declinesDue,
  declineSuggestion,
  entriesForPeriod,
  goalStreak,
  heldSourceIds,
  holdDecline,
  isSectionComplete,
  materializeToday,
  msUntilNextDecline,
  putOffSuggestion,
  reminderDueDay,
  removeGoal,
  saveForLater,
  suggestionNote,
  suggestionSourceId,
  suggestionsFor,
  undoDecline,
  writeDeclines,
} from '.';
import type {
  GoalEntry,
  Goals,
  CarryoverSuggestion,
  Reminder,
  ReminderSuggestion,
  Suggestion,
} from '../types';
import { byId, entry, goals, LATER, NOW, template, titlesOn, TODAY } from './test-fixtures';

describe('suggestions', () => {
  const YESTERDAY = '2026-08-20';
  const TOMORROW = '2026-08-22';

  /** A one-off line on yesterday's page, its one check still empty. */
  function left(overrides: Partial<GoalEntry> = {}): GoalEntry {
    return entry({ periodKey: YESTERDAY, ...overrides });
  }

  function carryover(overrides: Partial<CarryoverSuggestion> = {}): CarryoverSuggestion {
    return {
      kind: 'carryover',
      sourceEntryId: 'e1',
      sourcePeriodKey: YESTERDAY,
      cadence: 'daily',
      title: 'One-off',
      targetCount: 1,
      checkLabels: undefined,
      ...overrides,
    };
  }

  function sourcesFor(state: Goals, day = TODAY) {
    return suggestionsFor(state, 'daily', day, day).map(suggestionSourceId);
  }

  describe('suggestionsFor', () => {
    it("offers yesterday's unfinished one-off lines for today, in their stored order", () => {
      const state = goals({
        entries: [
          left({
            id: 'b',
            title: 'Call the bank',
            checks: ['done', 'missed'],
            checkLabels: ['AM', 'PM'],
            sortOrder: 2,
          }),
          left({ id: 'a', title: 'Mow the lawn', sortOrder: 1 }),
        ],
      });
      expect(suggestionsFor(state, 'daily', TODAY, TODAY)).toEqual([
        carryover({ sourceEntryId: 'a', title: 'Mow the lawn' }),
        carryover({
          sourceEntryId: 'b',
          title: 'Call the bank',
          targetCount: 2,
          checkLabels: ['AM', 'PM'],
        }),
      ]);
    });

    it('never offers a recurring line or a line with every check done', () => {
      const state = goals({
        templates: [template()],
        entries: [
          left({ id: 't1:2026-08-20', templateId: 't1', title: 'Daily Prod' }),
          left({ id: 'done', title: 'Finished', checks: ['done', 'done'] }),
          left({ id: 'missed', title: 'Skipped', checks: ['missed'] }),
        ],
      });
      expect(sourcesFor(state)).toEqual(['missed']);
    });

    it('offers nothing on a past page', () => {
      const state = goals({ entries: [left({ id: 'old', periodKey: '2026-08-19' }), left()] });
      expect(suggestionsFor(state, 'daily', YESTERDAY, TODAY)).toEqual([]);
      expect(suggestionsFor(state, 'daily', '2026-08-22', TODAY)).toEqual([]);
    });

    it('reaches back to the most recent earlier page with any line, and no further', () => {
      const friday = goals({ entries: [left({ periodKey: '2026-08-14' })] });
      expect(suggestionsFor(friday, 'daily', TODAY, TODAY)).toEqual([
        carryover({ sourcePeriodKey: '2026-08-14' }),
      ]);

      const openedSince = goals({
        entries: [
          ...friday.entries,
          left({ id: 'later', title: 'Finished', periodKey: '2026-08-19', checks: ['done'] }),
        ],
      });
      expect(sourcesFor(openedSince)).toEqual([]);
      expect(sourcesFor(goals())).toEqual([]);
    });

    it('reaches past a day whose only line was saved for later', () => {
      const state = goals({
        entries: [
          left({ id: 'a', title: 'Mow the lawn', periodKey: '2026-08-19' }),
          left({ id: 'saved', title: 'Call the bank', isSavedForLater: true }),
        ],
      });
      expect(sourcesFor(state)).toEqual(['saved', 'a']);
    });

    it('offers the latest unfinished copy once an earlier carried copy is crossed off', () => {
      const state = goals({
        entries: [
          left({ id: 'a', periodKey: '2026-08-18' }),
          left({ id: 'a>2026-08-19', periodKey: '2026-08-19', carriedFrom: 'a' }),
          left({ id: 'a>2026-08-20', carriedFrom: 'a>2026-08-19' }),
        ],
      });
      const crossedOff = removeGoal(state, 'a>2026-08-19', TODAY, NOW);
      expect(sourcesFor(crossedOff)).toEqual(['a>2026-08-20']);
    });

    it("drops a line whose title is already written on today's page, whatever its case", () => {
      const state = goals({
        entries: [
          left({ id: 'a', title: 'Call the bank' }),
          left({ id: 'b', title: 'Mow the lawn' }),
          entry({ id: 'today', title: ' call the Bank ' }),
        ],
      });
      expect(sourcesFor(state)).toEqual(['b']);
    });

    it('carries each cadence over from its own earlier period', () => {
      const state = goals({
        entries: [
          left({ id: 'd' }),
          left({ id: 'w', cadence: 'weekly', periodKey: '2026-W33' }),
          left({ id: 'y', cadence: 'annual', periodKey: '2025' }),
        ],
      });
      expect(sourcesFor(state)).toEqual(['d']);
      expect(suggestionsFor(state, 'weekly', '2026-W34', TODAY)).toEqual([
        carryover({ sourceEntryId: 'w', sourcePeriodKey: '2026-W33', cadence: 'weekly' }),
      ]);
      expect(suggestionsFor(state, 'annual', '2026', TODAY)).toEqual([
        carryover({ sourceEntryId: 'y', sourcePeriodKey: '2025', cadence: 'annual' }),
      ]);
    });

    it("offers last year's unfinished annual goals on New Year's Day, whatever New Year's Eve left", () => {
      const state = goals({
        entries: [
          left({ id: 'y', cadence: 'annual', periodKey: '2025' }),
          left({ id: 'd', periodKey: '2025-12-31' }),
        ],
      });
      expect(suggestionsFor(state, 'annual', '2026', '2026-01-01')).toEqual([
        carryover({ sourceEntryId: 'y', sourcePeriodKey: '2025', cadence: 'annual' }),
      ]);
    });

    it("offers last week's unfinished weekly goals in a year's first week, whatever its days and year hold", () => {
      const state = goals({
        entries: [
          left({ id: 'w', cadence: 'weekly', periodKey: '2025-W52' }),
          left({ id: 'd', periodKey: '2025-12-30' }),
          left({ id: 'y', cadence: 'annual', periodKey: '2026' }),
        ],
      });
      expect(suggestionsFor(state, 'weekly', '2026-W01', '2026-01-02')).toEqual([
        carryover({ sourceEntryId: 'w', sourcePeriodKey: '2025-W52', cadence: 'weekly' }),
      ]);
    });
  });

  describe('suggestionNote', () => {
    it('names the period a suggestion comes from, the one just before today by its everyday name', () => {
      expect(suggestionNote(carryover(), TODAY)).toBe('from yesterday');
      expect(suggestionNote(carryover({ sourcePeriodKey: '2026-08-14' }), TODAY)).toBe(
        'from Fri 8/14',
      );

      const weekly = (sourcePeriodKey: string) => carryover({ cadence: 'weekly', sourcePeriodKey });
      expect(suggestionNote(weekly('2026-W33'), TODAY)).toBe('from last week');
      expect(suggestionNote(weekly('2026-W31'), TODAY)).toBe('from an earlier week');
      // Mon 1/4/27 is in ISO week 2027-W01; the week before it is 2026-W53.
      expect(suggestionNote(weekly('2026-W53'), '2027-01-04')).toBe('from last week');

      const annual = (sourcePeriodKey: string) => carryover({ cadence: 'annual', sourcePeriodKey });
      expect(suggestionNote(annual('2025'), TODAY)).toBe('from last year');
      expect(suggestionNote(annual('2023'), TODAY)).toBe('from 2023');
    });
  });

  describe('acceptSuggestion', () => {
    /** Today's page with its recurring line written, and an unfinished labelled one-off yesterday. */
    function withUnfinished(): Goals {
      const source = left({
        id: 'a',
        title: 'Call the bank',
        checks: ['done', 'missed'],
        checkLabels: ['AM', 'PM'],
        updatedAt: '2026-08-20T09:00:00.000Z',
      });
      return materializeToday(goals({ templates: [template()], entries: [source] }), TODAY);
    }

    it("writes a fresh one-off line at the bottom of today's page, its checks empty", () => {
      const start = withUnfinished();
      const [suggestion] = suggestionsFor(start, 'daily', TODAY, TODAY);
      const state = acceptSuggestion(start, suggestion, TODAY, NOW);

      const [recurring, carried] = entriesForPeriod(state.entries, TODAY);
      expect(recurring.id).toBe('t1:2026-08-21');
      expect(carried).toEqual({
        id: 'a>2026-08-21',
        cadence: 'daily',
        periodKey: TODAY,
        title: 'Call the bank',
        checks: ['empty', 'empty'],
        checkLabels: ['AM', 'PM'],
        carriedFrom: 'a',
        sortOrder: 2,
        updatedAt: NOW,
      });
      expect(state.templates).toBe(start.templates);
    });

    it("leaves yesterday's line as written and stops offering it", () => {
      const start = withUnfinished();
      const [suggestion] = suggestionsFor(start, 'daily', TODAY, TODAY);
      const state = acceptSuggestion(start, suggestion, TODAY, NOW);

      expect(byId(state, 'a')).toBe(byId(start, 'a'));
      expect(sourcesFor(state)).toEqual([]);
      expect(acceptSuggestion(state, suggestion, TODAY, LATER)).toBe(state);
    });

    it('offers the carried line again on the next page while it stays unfinished', () => {
      const start = withUnfinished();
      const [suggestion] = suggestionsFor(start, 'daily', TODAY, TODAY);
      const state = acceptSuggestion(start, suggestion, TODAY, NOW);

      const tomorrow = materializeToday(state, '2026-08-22');
      const [again] = suggestionsFor(tomorrow, 'daily', '2026-08-22', '2026-08-22');
      expect(again).toEqual(
        carryover({
          sourceEntryId: 'a>2026-08-21',
          sourcePeriodKey: TODAY,
          title: 'Call the bank',
          targetCount: 2,
          checkLabels: ['AM', 'PM'],
        }),
      );

      // Carried over a second time, the line keeps the first entry's id as its root.
      const carriedTwice = acceptSuggestion(tomorrow, again, '2026-08-22', LATER);
      expect(byId(carriedTwice, 'a>2026-08-22')).toMatchObject({ carriedFrom: 'a>2026-08-21' });
    });

    it('keeps a carried line that was crossed off from being offered or written again', () => {
      const start = withUnfinished();
      const [suggestion] = suggestionsFor(start, 'daily', TODAY, TODAY);
      const crossedOff = removeGoal(
        acceptSuggestion(start, suggestion, TODAY, NOW),
        'a>2026-08-21',
        TODAY,
        LATER,
      );
      expect(sourcesFor(crossedOff)).toEqual([]);
      expect(acceptSuggestion(crossedOff, suggestion, TODAY, LATER)).toBe(crossedOff);
    });
  });

  describe('acceptSuggestions', () => {
    const reminder: Reminder = {
      id: 'r1',
      title: 'Renew passport',
      completed: false,
      dueDay: TODAY,
    };
    const start = materializeToday(
      goals({
        templates: [template()],
        entries: [left({ id: 'a', title: 'Call the bank' }), left({ id: 'b', title: 'Post' })],
      }),
      TODAY,
    );

    it('gives the same pad as accepting each suggestion in turn', () => {
      const suggestions = suggestionsFor(start, 'daily', TODAY, TODAY, [reminder]);
      const oneByOne = suggestions.reduce(
        (state, suggestion) => acceptSuggestion(state, suggestion, TODAY, NOW),
        start,
      );
      expect(acceptSuggestions(start, suggestions, TODAY, NOW)).toEqual(oneByOne);
    });

    it('writes every line at the bottom of the section, in the order they were offered', () => {
      const suggestions = suggestionsFor(start, 'daily', TODAY, TODAY, [reminder]);
      const state = acceptSuggestions(start, suggestions, TODAY, NOW);
      expect(titlesOn(state, TODAY)).toEqual([
        'Daily Prod',
        'Call the bank',
        'Post',
        'Renew passport',
      ]);
      expect(suggestionsFor(state, 'daily', TODAY, TODAY, [reminder])).toEqual([]);
    });
  });

  describe('addableTogether', () => {
    const suggestions = suggestionsFor(
      materializeToday(
        goals({
          entries: [
            left({ id: 'a', title: 'Take pills' }),
            left({ id: 'b', title: 'take pills ' }),
            left({ id: 'c', title: 'Post' }),
          ],
        }),
        TODAY,
      ),
      'daily',
      TODAY,
      TODAY,
    );

    it('takes one of each title, so adding all writes what adding one by one would', () => {
      expect(addableTogether(suggestions, {}).map(suggestionSourceId)).toEqual(['a', 'c']);
    });

    it('leaves out a paused goal and a decline still held for undo', () => {
      const paused: Suggestion = {
        kind: 'paused',
        templateId: 't1',
        cadence: 'daily',
        title: 'Stretch',
        targetCount: 1,
      };
      const held = holdDecline({}, suggestions[0], NOW);
      expect(addableTogether([...suggestions, paused], held).map(suggestionSourceId)).toEqual([
        'b',
        'c',
      ]);
    });
  });

  describe('declineSuggestion', () => {
    it('stops offering the line and leaves it as written', () => {
      const start = goals({ entries: [left({ id: 'a' }), left({ id: 'b', title: 'Other' })] });
      const state = declineSuggestion(start, 'a');
      expect(state.declinedSuggestions).toEqual(['a']);
      expect(state.entries).toBe(start.entries);
      expect(sourcesFor(state)).toEqual(['b']);
    });

    it('keeps the declined ids sorted and ignores a repeat', () => {
      const state = declineSuggestion(declineSuggestion(goals(), 'b'), 'a');
      expect(state.declinedSuggestions).toEqual(['a', 'b']);
      expect(declineSuggestion(state, 'b')).toBe(state);
    });

    it('stays declined through a later write elsewhere on the pad', () => {
      const declined = declineSuggestion(goals({ entries: [left({ id: 'a' }), entry()] }), 'a');
      expect(removeGoal(declined, 'e1', TODAY, NOW).declinedSuggestions).toEqual(['a']);
      expect(cycleCheck(declined, 'e1', 0, NOW).declinedSuggestions).toEqual(['a']);
    });
  });

  describe('a decline held for undo', () => {
    const at = (ms: number) => new Date(Date.parse(NOW) + ms).toISOString();
    const of = (sourceEntryId: string) => carryover({ sourceEntryId });

    it('waits the undo time before it is due, and writes nothing until then', () => {
      const held = holdDecline({}, of('a'), NOW);
      expect(declinesDue(held, at(DECLINE_UNDO_MS - 1))).toEqual([]);
      expect(msUntilNextDecline(held, at(1000))).toBe(DECLINE_UNDO_MS - 1000);
      expect(declinesDue(held, at(DECLINE_UNDO_MS))).toEqual(['a']);
      expect(msUntilNextDecline(held, at(DECLINE_UNDO_MS + 5))).toBe(0);
    });

    it('keeps two held declines apart, each on its own time', () => {
      const held = holdDecline(holdDecline({}, of('a'), NOW), of('b'), at(3000));
      expect(declinesDue(held, at(DECLINE_UNDO_MS))).toEqual(['a']);
      expect(msUntilNextDecline(undoDecline(held, 'a'), at(DECLINE_UNDO_MS))).toBe(3000);
      expect(declinesDue(held, at(DECLINE_UNDO_MS + 3000))).toEqual(['a', 'b']);
    });

    it('is gone once undone, and nothing waits', () => {
      const held = holdDecline({}, of('a'), NOW);
      expect(undoDecline(held, 'a')).toEqual({});
      expect(msUntilNextDecline(undoDecline(held, 'a'), NOW)).toBeUndefined();
      expect(undoDecline(held, 'b')).toBe(held);
    });

    it('writes several declines at once, as declining each would', () => {
      const start = goals({ declinedSuggestions: ['b'] });
      const state = writeDeclines(start, ['c', 'a', 'b']);
      expect(state).toEqual(declineSuggestion(declineSuggestion(start, 'c'), 'a'));
      expect(writeDeclines(start, [])).toBe(start);
    });
  });

  describe('putOffSuggestion', () => {
    const NEXT_MONDAY = '2026-08-24';

    it('hides the suggestion for the period and offers it again on every later one', () => {
      const start = goals({
        entries: [left({ id: 'a' }), entry({ id: 'today', title: 'Written today' })],
      });
      const state = putOffSuggestion(start, 'a', TODAY);

      expect(state.entries).toBe(start.entries);
      expect(sourcesFor(state)).toEqual([]);
      expect(suggestionsFor(state, 'daily', TOMORROW, TOMORROW)).toContainEqual(
        carryover({ sourceEntryId: 'a' }),
      );
      expect(sourcesFor(state, NEXT_MONDAY)).toContain('a');
    });

    it('can be put off again, and never moves back to an earlier period', () => {
      const once = putOffSuggestion(goals({ entries: [left({ id: 'a' })] }), 'a', TODAY);
      const twice = putOffSuggestion(once, 'a', TOMORROW);
      expect(sourcesFor(twice, TOMORROW)).toEqual([]);
      expect(sourcesFor(twice, '2026-08-23')).toEqual(['a']);
      expect(putOffSuggestion(twice, 'a', TODAY)).toBe(twice);
    });

    it('reads the line where it is written, so one finished or crossed off since is not offered', () => {
      const start = goals({ entries: [left({ id: 'a' }), entry({ id: 'today', title: 'Other' })] });
      const state = putOffSuggestion(start, 'a', TODAY);
      expect(sourcesFor(cycleCheck(state, 'a', 0, NOW), TOMORROW)).toEqual(['today']);
      expect(sourcesFor(removeGoal(state, 'a', TODAY, NOW), TOMORROW)).toEqual(['today']);
    });

    it('is done with once it is accepted, even when the new line is crossed off', () => {
      const start = goals({ entries: [left({ id: 'a' }), entry({ id: 'today', title: 'Other' })] });
      const state = putOffSuggestion(start, 'a', TODAY);
      const again = carryover({ sourceEntryId: 'a' });
      const accepted = acceptSuggestion(state, again, TOMORROW, LATER);
      expect(byId(accepted, 'a>2026-08-22')).toMatchObject({ carriedFrom: 'a' });
      expect(sourcesFor(accepted, TOMORROW)).toEqual(['today']);

      const crossedOff = removeGoal(accepted, 'a>2026-08-22', TOMORROW, LATER);
      expect(sourcesFor(crossedOff, '2026-08-23')).toEqual(['today']);
    });

    it('stays gone once declined', () => {
      const state = putOffSuggestion(goals({ entries: [left({ id: 'a' })] }), 'a', TODAY);
      expect(sourcesFor(declineSuggestion(state, 'a'), TOMORROW)).toEqual([]);
    });

    it('offers the latest page first, then what was put off from earlier ones', () => {
      const start = goals({
        entries: [
          left({ id: 'old', title: 'Old', periodKey: '2026-08-18' }),
          left({ id: 'b', title: 'B', sortOrder: 2 }),
          left({ id: 'a', title: 'A', sortOrder: 1 }),
        ],
      });
      expect(sourcesFor(putOffSuggestion(start, 'old', '2026-08-19'))).toEqual(['a', 'b', 'old']);
    });

    it('puts a weekly suggestion off to the next week', () => {
      const state = putOffSuggestion(
        goals({ entries: [left({ id: 'w', cadence: 'weekly', periodKey: '2026-W33' })] }),
        'w',
        '2026-W34',
      );
      expect(suggestionsFor(state, 'weekly', '2026-W34', TODAY)).toEqual([]);
      expect(
        suggestionsFor(state, 'weekly', '2026-W35', NEXT_MONDAY).map(suggestionSourceId),
      ).toEqual(['w']);
    });
  });

  describe('saveForLater', () => {
    it("takes a one-off line off today's page and offers it again tomorrow", () => {
      const start = goals({
        entries: [entry({ id: 'a' }), entry({ id: 'b', title: 'Stays', checks: ['done'] })],
      });
      const state = saveForLater(start, 'a', {}, TODAY, NOW);

      expect(titlesOn(state, TODAY)).toEqual(['Stays']);
      expect(isSectionComplete(state.entries, TODAY)).toBe(true);
      expect(sourcesFor(state)).toEqual([]);
      expect(suggestionsFor(state, 'daily', TOMORROW, TOMORROW)).toEqual([
        carryover({ sourceEntryId: 'a', sourcePeriodKey: TODAY }),
      ]);
    });

    it('keeps the edits made to the line and waits however many pages it takes', () => {
      const saved = saveForLater(
        goals({ entries: [entry({ id: 'a' })] }),
        'a',
        { title: 'Renamed', targetCount: 2, checkLabels: ['AM', 'PM'] },
        TODAY,
        NOW,
      );
      const since = {
        ...saved,
        entries: [...saved.entries, entry({ id: 'x', periodKey: TOMORROW })],
      };
      const [first, second] = suggestionsFor(since, 'daily', '2026-08-25', '2026-08-25');
      expect(suggestionSourceId(first)).toBe('x');
      expect(second).toEqual(
        carryover({
          sourceEntryId: 'a',
          sourcePeriodKey: TODAY,
          title: 'Renamed',
          targetCount: 2,
          checkLabels: ['AM', 'PM'],
        }),
      );
    });

    it('can be accepted, saved again and accepted again as one chain', () => {
      const start = goals({ entries: [left({ id: 'a' })] });
      const [suggestion] = suggestionsFor(start, 'daily', TODAY, TODAY);
      const accepted = acceptSuggestion(start, suggestion, TODAY, NOW);
      const saved = saveForLater(accepted, 'a>2026-08-21', {}, TODAY, LATER);
      expect(sourcesFor(saved)).toEqual([]);

      const [again, ...rest] = suggestionsFor(saved, 'daily', TOMORROW, TOMORROW);
      expect(rest).toEqual([]);
      expect(suggestionSourceId(again)).toBe('a>2026-08-21');
      const acceptedAgain = acceptSuggestion(saved, again, TOMORROW, LATER);
      expect(titlesOn(acceptedAgain, TOMORROW)).toEqual(['One-off']);
      expect(sourcesFor(acceptedAgain, '2026-08-23')).toEqual(['a>2026-08-22']);
    });

    it('is only for a line on the current period that does not repeat', () => {
      const state = goals({
        templates: [template()],
        entries: [
          left({ id: 'past' }),
          entry({ id: 't1:2026-08-21', templateId: 't1' }),
          entry({ id: 'today' }),
        ],
      });
      const canSave = (id: string) => {
        const line = byId(state, id);
        return line !== undefined && canSaveForLater(state, line, TODAY);
      };
      expect(canSave('today')).toBe(true);
      expect(canSave('past')).toBe(false);
      expect(canSave('t1:2026-08-21')).toBe(false);
      expect(saveForLater(state, 'past', {}, TODAY, NOW)).toBe(state);
      expect(saveForLater(state, 't1:2026-08-21', {}, TODAY, NOW)).toBe(state);
    });

    it('comes back only on a section of its own cadence', () => {
      const state = goals({
        entries: [
          entry({ id: 'year', cadence: 'annual', periodKey: '2026', isSavedForLater: true }),
          entry({
            id: 'week',
            cadence: 'weekly',
            periodKey: '2025-W50',
            title: 'Weekly one-off',
            isSavedForLater: true,
          }),
        ],
      });
      const offered = (cadence: 'daily' | 'weekly' | 'annual', periodKey: string) =>
        suggestionsFor(state, cadence, periodKey, TODAY).map(suggestionSourceId);

      expect(offered('daily', TODAY)).toEqual([]);
      expect(offered('weekly', '2026-W34')).toEqual(['week']);
      expect(offered('annual', '2026')).toEqual([]);
    });

    it('still comes back once the goal that wrote it is stopped', () => {
      const state = goals({
        templates: [template({ id: 't', retiredAt: NOW, retiredOn: YESTERDAY })],
        entries: [left({ id: 't:2026-08-20', templateId: 't', isSavedForLater: true })],
      });
      expect(sourcesFor(state)).toEqual(['t:2026-08-20']);
    });

    it('leaves the streak to the lines still on the page', () => {
      const yesterdays = [left({ id: 'kept', checks: ['done'] }), left({ id: 'saved' })];
      const state = goals({ entries: yesterdays });
      expect(goalStreak(state.entries, 'daily', TODAY, false)).toBe(0);
      const saved = saveForLater(state, 'saved', {}, YESTERDAY, NOW);
      expect(goalStreak(saved.entries, 'daily', TODAY, false)).toBe(1);
    });
  });

  describe('due reminders as a source', () => {
    function reminder(overrides: Partial<Reminder> = {}): Reminder {
      return { id: 'r1', title: 'Buy stamps', completed: false, dueDay: TODAY, ...overrides };
    }

    function fromReminders(overrides: Partial<ReminderSuggestion> = {}): ReminderSuggestion {
      return {
        kind: 'reminder',
        sourceReminderId: 'r1',
        cadence: 'daily',
        title: 'Buy stamps',
        targetCount: 1,
        ...overrides,
      };
    }

    function offered(state: Goals, reminders: Reminder[], day = TODAY) {
      return suggestionsFor(state, 'daily', day, day, reminders);
    }

    it('offers reminders due today or earlier, the longest due first, and none due later or undated', () => {
      const list = [
        reminder({ id: 'r1', title: 'Due today' }),
        reminder({ id: 'r2', title: 'Due tomorrow', dueDay: '2026-08-22' }),
        reminder({ id: 'r3', title: 'Overdue', dueDay: '2026-08-19' }),
        reminder({ id: 'r4', title: 'No date', dueDay: undefined }),
        reminder({ id: 'r5', title: 'Long overdue', dueDay: '2025-12-31' }),
      ];
      expect(offered(goals(), list).map(suggestionSourceId)).toEqual(['r5', 'r3', 'r1']);
    });

    it('puts a reminder off for the day, and still offers it the next while it is due', () => {
      const state = putOffSuggestion(goals(), 'r1', TODAY);
      expect(offered(state, [reminder()])).toEqual([]);
      expect(offered(state, [reminder()], '2026-08-22')).toEqual([fromReminders()]);
      expect(offered(state, [reminder({ completed: true })], '2026-08-22')).toEqual([]);
    });

    it('does not offer a reminder in place of the carryover of the same title just put off', () => {
      const start = goals({ entries: [left({ id: 'a', title: 'Buy stamps' })] });
      expect(offered(putOffSuggestion(start, 'a', TODAY), [reminder()])).toEqual([]);
    });

    it('offers a linked line saved for later once, as the saved line', () => {
      const [suggestion] = offered(goals(), [reminder()]);
      const accepted = acceptSuggestion(goals(), suggestion, TODAY, NOW);
      const saved = saveForLater(
        accepted,
        'r1>2026-08-21',
        { title: 'Post letters' },
        TODAY,
        LATER,
      );
      expect(offered(saved, [reminder()])).toEqual([]);
      expect(offered(saved, [reminder()], '2026-08-22').map(suggestionSourceId)).toEqual([
        'r1>2026-08-21',
      ]);
    });

    it("offers the unfinished due reminders on today's daily section, after the carryovers", () => {
      const state = goals({ entries: [left()] });
      const list = [reminder(), reminder({ id: 'r2', title: ' Renew passport ' })];
      expect(offered(state, list)).toEqual([
        carryover(),
        fromReminders(),
        fromReminders({ sourceReminderId: 'r2', title: 'Renew passport' }),
      ]);
      expect(suggestionNote(fromReminders(), TODAY)).toBe('from Reminders');
      expect(offered(goals(), list).map(suggestionSourceId)).toEqual(['r1', 'r2']);
    });

    it('never offers a finished or untitled reminder, or one whose title is on the page', () => {
      const state = goals({ entries: [entry({ title: 'buy Stamps' })] });
      const list = [
        reminder(),
        reminder({ id: 'r2', title: 'Finished', completed: true }),
        reminder({ id: 'r3', title: '  ' }),
        reminder({ id: 'r4', title: 'Renew passport' }),
      ];
      expect(offered(state, list).map(suggestionSourceId)).toEqual(['r4']);
    });

    it('offers reminders on no other section and no other page', () => {
      const list = [reminder()];
      expect(suggestionsFor(goals(), 'weekly', '2026-W34', TODAY, list)).toEqual([]);
      expect(suggestionsFor(goals(), 'annual', '2026', TODAY, list)).toEqual([]);
      expect(suggestionsFor(goals(), 'daily', YESTERDAY, TODAY, list)).toEqual([]);
    });

    it('writes an accepted reminder as a linked one-off line and stops offering it', () => {
      const start = materializeToday(goals({ templates: [template()] }), TODAY);
      const [suggestion] = offered(start, [reminder()]);
      const state = acceptSuggestion(start, suggestion, TODAY, NOW);

      expect(entriesForPeriod(state.entries, TODAY)[1]).toEqual({
        id: 'r1>2026-08-21',
        cadence: 'daily',
        periodKey: TODAY,
        title: 'Buy stamps',
        checks: ['empty'],
        reminderId: 'r1',
        sortOrder: 2,
        updatedAt: NOW,
      });
      expect(offered(state, [reminder()])).toEqual([]);
      expect(acceptSuggestion(state, suggestion, TODAY, LATER)).toBe(state);
    });

    it('stops offering a reminder for good once any line is linked to it, finished or not', () => {
      const [suggestion] = offered(goals(), [reminder()]);
      const linked = acceptSuggestion(goals(), suggestion, TODAY, NOW);
      const finished = cycleCheck(linked, 'r1>2026-08-21', 0, LATER);
      // The reminder is still unfinished in Reminders the next morning; the pad already has it.
      expect(sourcesFor(finished, '2026-08-22')).toEqual([]);
      expect(offered(finished, [reminder()], '2026-08-22')).toEqual([]);
    });

    it('offers a line linked yesterday and left unfinished once, as a carryover that stays linked', () => {
      const [suggestion] = offered(goals(), [reminder()]);
      const linked = acceptSuggestion(goals(), suggestion, TODAY, NOW);

      const [again, ...rest] = offered(linked, [reminder()], '2026-08-22');
      expect(rest).toEqual([]);
      expect(again).toEqual(
        carryover({
          sourceEntryId: 'r1>2026-08-21',
          sourcePeriodKey: TODAY,
          title: 'Buy stamps',
          reminderId: 'r1',
        }),
      );

      const carried = acceptSuggestion(linked, again, '2026-08-22', LATER);
      expect(byId(carried, 'r1>2026-08-22')).toMatchObject({
        carriedFrom: 'r1>2026-08-21',
        reminderId: 'r1',
        checks: ['empty'],
      });
      expect(offered(carried, [reminder()], '2026-08-22')).toEqual([]);
    });

    it('offers a goal both sources hold under one title once, as the carryover', () => {
      const state = goals({ entries: [left({ id: 'a', title: 'Buy Stamps' })] });
      expect(offered(state, [reminder()])).toEqual([
        carryover({ sourceEntryId: 'a', title: 'Buy Stamps', dueReminderId: 'r1' }),
      ]);
    });

    it('links the line carried from a goal both sources hold, so the reminder is not offered after', () => {
      const start = goals({ entries: [left({ id: 'a', title: 'Buy stamps' })] });
      const [suggestion] = offered(start, [reminder()]);
      const state = acceptSuggestion(start, suggestion, TODAY, NOW);
      expect(byId(state, 'a>2026-08-21')?.reminderId).toBe('r1');

      const done = cycleCheck(state, 'a>2026-08-21', 0, LATER);
      expect(offered(done, [reminder()], '2026-08-22')).toEqual([]);
    });

    it('keeps the reminder off the page the line carried from both was crossed off', () => {
      const start = goals({ entries: [left({ id: 'a', title: 'buy stamps' })] });
      const [suggestion] = suggestionsFor(start, 'daily', TODAY, TODAY, [reminder()]);
      const accepted = acceptSuggestion(start, suggestion, TODAY, NOW);
      const [line] = entriesForPeriod(accepted.entries, TODAY);
      const removed = removeGoal(accepted, line.id, TODAY, LATER);
      expect(suggestionsFor(removed, 'daily', TODAY, TODAY, [reminder()])).toEqual([]);
      expect(suggestionsFor(removed, 'daily', TOMORROW, TOMORROW, [reminder()])).toEqual([
        fromReminders(),
      ]);
    });

    it('declines the reminder with the carryover of its title, and undoing declines neither', () => {
      const start = goals({ entries: [left({ id: 'a', title: 'Buy stamps' })] });
      const [suggestion] = offered(start, [reminder()]);
      const held = holdDecline({}, suggestion, NOW);
      const due = declinesDue(held, new Date(Date.parse(NOW) + DECLINE_UNDO_MS).toISOString());

      const declined = writeDeclines(start, heldSourceIds(held, due));
      expect(declined.declinedSuggestions).toEqual(['a', 'r1']);
      expect(offered(declined, [reminder()])).toEqual([]);

      const undone = undoDecline(held, suggestionSourceId(suggestion));
      expect(heldSourceIds(undone, Object.keys(undone))).toEqual([]);
    });

    it('keeps the reminder a carryover is already linked to, and declines only the carryover', () => {
      const state = goals({ entries: [left({ id: 'a', title: 'Buy stamps', reminderId: 'r0' })] });
      const suggestions = offered(state, [reminder()]);
      expect(suggestions).toEqual([
        carryover({ sourceEntryId: 'a', title: 'Buy stamps', reminderId: 'r0' }),
      ]);
      const [suggestion] = suggestions;
      expect(heldSourceIds(holdDecline({}, suggestion, NOW), ['a'])).toEqual(['a']);
    });

    it('never offers a declined reminder again', () => {
      const state = declineSuggestion(goals(), 'r1');
      expect(state.declinedSuggestions).toEqual(['r1']);
      expect(offered(state, [reminder(), reminder({ id: 'r2', title: 'Other' })])).toEqual([
        fromReminders({ sourceReminderId: 'r2', title: 'Other' }),
      ]);
    });

    it('keeps a reminder off the page it was crossed off, and offers it again the next day', () => {
      const [suggestion] = offered(goals(), [reminder()]);
      const crossedOff = removeGoal(
        acceptSuggestion(goals(), suggestion, TODAY, NOW),
        'r1>2026-08-21',
        TODAY,
        LATER,
      );
      expect(offered(crossedOff, [reminder()])).toEqual([]);
      expect(acceptSuggestion(crossedOff, suggestion, TODAY, LATER)).toBe(crossedOff);
      expect(offered(crossedOff, [reminder()], '2026-08-22')).toEqual([fromReminders()]);
    });
  });
});

describe('reminderDueDay', () => {
  it('puts a reminder due before 3 a.m. on the pad day still being lived', () => {
    expect(reminderDueDay(new Date(2026, 7, 23, 1, 0))).toBe('2026-08-22');
    expect(reminderDueDay(new Date(2026, 8, 1, 2, 59))).toBe('2026-08-31');
    expect(reminderDueDay(new Date(2026, 7, 23, 3, 0))).toBe('2026-08-23');
  });

  it('keeps a reminder due on a date with no time on that date', () => {
    expect(reminderDueDay(new Date(2026, 7, 23))).toBe('2026-08-23');
    expect(reminderDueDay(new Date(2027, 0, 1))).toBe('2027-01-01');
  });
});
