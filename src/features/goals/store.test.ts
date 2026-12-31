import AsyncStorage from '@react-native-async-storage/async-storage';

import { addDays, todayKey } from '@/lib/dates';
import { EPOCH, LEGACY } from '@/lib/merge';
import { isUnreadable } from '@/lib/persisted-store';

import { entriesForPeriod, seedGoals, suggestionsFor } from './logic';
import { useGoalsStore } from './store';
import type { GoalEntry, GoalTemplate, LegacyGoals, StarredGoalEntry } from './types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = '2026-08-21T09:00:00.000Z';

const imported: GoalTemplate = {
  id: 'imp',
  cadence: 'daily',
  title: 'Imported',
  targetCount: 1,
  sortOrder: 7,
  updatedAt: NOW,
};

function titlesOn(periodKey: string) {
  return entriesForPeriod(useGoalsStore.getState().entries, periodKey).map((e) => e.title);
}

async function rehydrateFrom(state: unknown, version: number) {
  await AsyncStorage.setItem('daily-goals/goals', JSON.stringify({ state, version }));
  await useGoalsStore.persist.rehydrate();
}

// The transitions are covered in the logic/ tests; this checks the React binding.
describe('useGoalsStore', () => {
  beforeEach(() => useGoalsStore.setState(seedGoals()));

  it("starts from the seeded pad with today's page already written", () => {
    const { entries } = useGoalsStore.getInitialState();
    const titles = entriesForPeriod(entries, todayKey()).map((e) => e.title);
    expect(titles).toEqual(['Recurring Dailies', 'Daily Prod']);
  });

  it("writes today's page onto a rehydrated pad saved on an earlier day", async () => {
    await rehydrateFrom({ templates: [imported], entries: [], tombstones: {} }, 5);
    expect(titlesOn(todayKey())).toEqual(['Imported']);
    expect(useGoalsStore.getState().templates[0].countAt).toBeUndefined();
  });

  it('keeps the lines of a pad saved before a widget tap could write one', async () => {
    const line: GoalEntry = {
      id: 'line',
      cadence: 'daily',
      periodKey: todayKey(),
      title: 'Saved',
      checks: ['done'],
      sortOrder: 1,
      updatedAt: NOW,
    };
    await rehydrateFrom({ templates: [], entries: [line], tombstones: {} }, 6);
    expect(useGoalsStore.getState().entries).toEqual([line]);
  });

  it('writes a widget tap onto the line it was made on', () => {
    const today = todayKey();
    useGoalsStore.getState().materializeToday(today);
    const [line] = entriesForPeriod(useGoalsStore.getState().entries, today);
    useGoalsStore
      .getState()
      .writeWidgetTaps([{ entryId: line.id, day: today, check: 'done', atMs: Date.now() }]);
    expect(useGoalsStore.getState().entries.find((e) => e.id === line.id)?.checks).toEqual([
      'done',
    ]);
  });

  it('credits the counts of a pad saved before counts were stamped to each row’s last write', async () => {
    await rehydrateFrom({ templates: [imported], entries: [], tombstones: {} }, 4);
    const { templates, entries } = useGoalsStore.getState();
    expect(templates[0].countAt).toBe(NOW);
    expect(entries.map((e) => [e.updatedAt, e.countAt])).toEqual([[EPOCH, NOW]]);
  });

  it('keeps the starred-first order of a pad saved while the star was drawn', async () => {
    const line = (title: string, sortOrder: number, starred: boolean): StarredGoalEntry => ({
      id: title,
      cadence: 'daily',
      periodKey: '2026-08-20',
      title,
      checks: ['empty'],
      starred,
      sortOrder,
      updatedAt: NOW,
    });
    await rehydrateFrom(
      {
        templates: [],
        entries: [line('Read', 1, false), line('Deep Work', 2, true)],
        tombstones: {},
      },
      3,
    );

    expect(titlesOn('2026-08-20')).toEqual(['Deep Work', 'Read']);
    const { entries } = useGoalsStore.getState();
    expect(entries.map((e) => e.sortOrder)).toEqual([2, 1]);
    expect(entries.map((e) => e.updatedAt)).toEqual([NOW, NOW]);
    expect(entries.some((e) => 'starred' in e)).toBe(false);
  });

  it('brings a pad saved before stamps into shape on rehydration', async () => {
    const legacy: LegacyGoals = {
      templates: [
        {
          id: 'r1',
          cadence: 'daily',
          title: 'Recurring Dailies',
          targetCount: 1,
          active: true,
          sortOrder: 1,
        },
        {
          id: 'r2',
          cadence: 'daily',
          title: 'Daily Prod',
          targetCount: 8,
          active: false,
          sortOrder: 2,
        },
      ],
      entries: [
        {
          id: 'x1',
          templateId: 'r1',
          cadence: 'daily',
          periodKey: '2026-08-20',
          title: 'Recurring Dailies',
          checks: ['done'],
          sortOrder: 1,
        },
      ],
    };
    await rehydrateFrom(legacy, 2);

    const { templates, entries, tombstones } = useGoalsStore.getState();
    expect(templates.map((t) => [t.id, t.retiredAt])).toEqual([
      ['seed:daily:1', undefined],
      ['seed:daily:2', EPOCH],
    ]);
    expect(entries.map((e) => e.id)).toEqual([
      'seed:daily:1:2026-08-20',
      `seed:daily:1:${todayKey()}`,
    ]);
    expect(entries[0].updatedAt).toBe(LEGACY);
    expect(entries[1].updatedAt).toBe(EPOCH);
    expect(tombstones).toEqual({});
  });

  it('holds a saved pad in the wrong shape unread, writing nothing over it', async () => {
    const saved = JSON.stringify({
      state: { templates: null, entries: [], tombstones: {} },
      version: 5,
    });
    await AsyncStorage.setItem('daily-goals/goals', saved);
    await useGoalsStore.persist.rehydrate();
    expect(isUnreadable(useGoalsStore)).toBe(true);
    expect(await AsyncStorage.getItem('daily-goals/goals')).toBe(saved);
  });

  it("lands an imported pad with today's page written, never a past one", () => {
    const yesterday = addDays(todayKey(), -1);
    const line: GoalEntry = {
      id: `imp:${yesterday}`,
      templateId: 'imp',
      cadence: 'daily',
      periodKey: yesterday,
      title: 'Imported',
      checks: ['done'],
      sortOrder: 7,
      updatedAt: NOW,
    };
    useGoalsStore
      .getState()
      .replaceGoals({ templates: [imported], entries: [line], tombstones: {} });
    expect(titlesOn(todayKey())).toEqual(['Imported']);
    expect(titlesOn(yesterday)).toEqual(['Imported']);
    expect(useGoalsStore.getState().entries).toHaveLength(2);
  });

  it('drops the declined and put-off suggestions an imported pad does not hold', () => {
    useGoalsStore.getState().declineSuggestions(['e1']);
    useGoalsStore.getState().putOffSuggestion('e2', todayKey());
    expect(useGoalsStore.getState().declinedSuggestions).toEqual(['e1']);
    expect(useGoalsStore.getState().putOffSuggestions).toEqual({ e2: todayKey() });

    useGoalsStore.getState().replaceGoals({ templates: [], entries: [], tombstones: {} });
    expect(useGoalsStore.getState().declinedSuggestions).toBeUndefined();
    expect(useGoalsStore.getState().putOffSuggestions).toBeUndefined();
  });

  it('applies each action as a stamped transition on the persisted state', () => {
    const { addGoal, cycleCheck, removeGoal } = useGoalsStore.getState();
    addGoal({
      cadence: 'daily',
      periodKey: todayKey(),
      title: 'Deep Work',
      targetCount: 1,
      repeats: false,
    });
    const [written] = useGoalsStore.getState().entries;
    expect(written.title).toBe('Deep Work');
    expect(Date.parse(written.updatedAt)).not.toBeNaN();

    cycleCheck(written.id, 0);
    expect(useGoalsStore.getState().entries[0].checks).toEqual(['done']);

    removeGoal(written.id);
    expect(useGoalsStore.getState().entries).toHaveLength(0);
    expect(useGoalsStore.getState().tombstones).toHaveProperty(written.id);
  });

  it("moves a line on today's page, carrying its template along", () => {
    useGoalsStore.getState().materializeToday(todayKey());
    const [first, second] = entriesForPeriod(useGoalsStore.getState().entries, todayKey());
    useGoalsStore.getState().moveEntry(second.id, 0);

    expect(titlesOn(todayKey())).toEqual([second.title, first.title]);
    const place = (templateId?: string) =>
      useGoalsStore.getState().templates.find((t) => t.id === templateId)?.sortOrder ?? NaN;
    expect(place(second.templateId)).toBeLessThan(place(first.templateId));
  });

  it('pauses a goal off the page, and its suggestion unpauses it or retires it', () => {
    const today = todayKey();
    useGoalsStore.getState().materializeToday(today);
    const [line] = entriesForPeriod(useGoalsStore.getState().entries, today);
    useGoalsStore.getState().pauseGoal(line.id, {});
    expect(titlesOn(today)).toEqual(['Daily Prod']);

    const [suggestion] = suggestionsFor(useGoalsStore.getState(), 'daily', today, today);
    useGoalsStore.getState().acceptSuggestion(suggestion, today);
    expect(titlesOn(today)).toEqual(['Recurring Dailies', 'Daily Prod']);

    useGoalsStore.getState().pauseGoal(line.id, {});
    useGoalsStore.getState().retireGoal(line.templateId!);
    expect(suggestionsFor(useGoalsStore.getState(), 'daily', today, today)).toEqual([]);
  });

  it("merges another device's copy and lands with today's page written", () => {
    useGoalsStore.getState().mergeGoals({ templates: [imported], entries: [], tombstones: {} });
    expect(titlesOn(todayKey())).toEqual(['Recurring Dailies', 'Daily Prod', 'Imported']);
  });
});
