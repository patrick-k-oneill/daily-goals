import type { PadData } from '@/features/backup/types';
import {
  addGoal,
  cycleCheck,
  declineSuggestion,
  entriesForPeriod,
  materializeToday,
  mergeGoals,
  pauseGoal,
  seedGoals,
  stopRepeating,
  updateGoal,
} from '@/features/goals/logic';
import type { GoalEntry, StarredGoalEntry } from '@/features/goals/types';
import { mergeGratitude, saveEntry } from '@/features/gratitude/logic';
import { weekKeyOf } from '@/lib/dates';
import { EPOCH } from '@/lib/merge';

import {
  changedPaths,
  CLOUD_SCHEMA_VERSION,
  describeSync,
  joinPad,
  NEW_YEAR_OVERLAP_DAYS,
  padSplitter,
  separateCopies,
  splitPad,
} from './logic';
import type { CloudFiles } from './types';

const NOW = '2026-08-21T09:00:00.000Z';
const LATER = '2026-08-21T10:00:00.000Z';
const TODAY = '2026-08-21';

function line(id: string, periodKey: string, updatedAt = EPOCH, sortOrder = 1): GoalEntry {
  return {
    id,
    templateId: 't1',
    cadence: 'daily',
    periodKey,
    title: 'Deep Work',
    checks: ['empty'],
    sortOrder,
    updatedAt,
  };
}

/** Two years of pad, written out of key order so canonical sorting is visible. */
function samplePad(): PadData {
  return {
    goals: {
      templates: [
        {
          id: 't2',
          cadence: 'weekly',
          title: 'Fitness',
          targetCount: 3,
          sortOrder: 2,
          updatedAt: NOW,
        },
        {
          id: 't1',
          cadence: 'daily',
          title: 'Deep Work',
          targetCount: 1,
          weekdays: [1, 3, 5],
          sortOrder: 1,
          updatedAt: NOW,
        },
      ],
      entries: [
        line('t1:2026-01-02', '2026-01-02', NOW, 3),
        line('t1:2025-12-31', '2025-12-31', NOW),
      ],
      tombstones: { 't1:2026-01-01': NOW },
      declinedSuggestions: ['one-off-2', 'one-off-1'],
      putOffSuggestions: { 'one-off-4': '2026-01-02', 'one-off-3': '2026-01-01' },
    },
    gratitude: {
      entries: {
        '2026-01-01': { forDate: '2026-01-01', writtenAt: NOW, text: 'The new year' },
        '2025-12-31': { forDate: '2025-12-31', writtenAt: NOW, text: 'Last night' },
      },
      tombstones: { '2025-12-30': NOW },
    },
  };
}

/** An events file as a layout that held upcoming events wrote it. */
function eventsFile(): string {
  return JSON.stringify({
    schemaVersion: 2,
    events: [{ id: 'ev1', date: '2026-08-30', title: 'Dentist', timeLabel: '4pm', updatedAt: NOW }],
    tombstones: { ev0: NOW },
  });
}

function emptyPad(): PadData {
  return {
    goals: { templates: [], entries: [], tombstones: {} },
    gratitude: { entries: {}, tombstones: {} },
  };
}

function bodyOf(files: CloudFiles, path: string): Record<string, unknown> {
  return JSON.parse(files[path]);
}

describe('splitPad', () => {
  it('files each part where the layout puts it, under the schema version', () => {
    const files = splitPad(samplePad());
    expect(Object.keys(files).sort()).toEqual([
      'goals/entries-2025.json',
      'goals/entries-2026.json',
      'goals/index.json',
      'gratitude/entries-2025.json',
      'gratitude/entries-2026.json',
      'gratitude/index.json',
    ]);
    expect(bodyOf(files, 'goals/index.json')).toEqual({
      schemaVersion: CLOUD_SCHEMA_VERSION,
      templates: [expect.objectContaining({ id: 't1' }), expect.objectContaining({ id: 't2' })],
      tombstones: { 't1:2026-01-01': NOW },
      declinedSuggestions: ['one-off-1', 'one-off-2'],
      putOffSuggestions: { 'one-off-3': '2026-01-01', 'one-off-4': '2026-01-02' },
    });
    expect(bodyOf(files, 'goals/entries-2025.json')).toEqual({
      schemaVersion: CLOUD_SCHEMA_VERSION,
      entries: [expect.objectContaining({ id: 't1:2025-12-31' })],
    });
    expect(bodyOf(files, 'gratitude/entries-2026.json')).toEqual({
      schemaVersion: CLOUD_SCHEMA_VERSION,
      entries: { '2026-01-01': expect.objectContaining({ text: 'The new year' }) },
    });
    expect(bodyOf(files, 'gratitude/index.json')).toEqual({
      schemaVersion: CLOUD_SCHEMA_VERSION,
      tombstones: { '2025-12-30': NOW },
    });
  });

  it('leaves declined and put-off suggestions out of the goals index when there are none', () => {
    const index = bodyOf(splitPad(emptyPad()), 'goals/index.json');
    expect('declinedSuggestions' in index).toBe(false);
    expect('putOffSuggestions' in index).toBe(false);
    const none = { ...emptyPad().goals, declinedSuggestions: [], putOffSuggestions: {} };
    expect(splitPad({ ...emptyPad(), goals: none })).toEqual(splitPad(emptyPad()));
  });

  it('writes the same bytes for the same pad whatever order it was written in', () => {
    const sample = samplePad();
    const pad: PadData = {
      ...sample,
      goals: {
        ...sample.goals,
        entries: [...sample.goals.entries, line('t1:2026-01-05', '2026-01-05', NOW, 2)],
      },
    };
    const reordered: PadData = {
      ...pad,
      goals: {
        ...pad.goals,
        entries: [...pad.goals.entries].reverse(),
        declinedSuggestions: [...(pad.goals.declinedSuggestions ?? [])].reverse(),
      },
    };
    expect(splitPad(reordered)).toEqual(splitPad(pad));
  });
});

describe('padSplitter', () => {
  const withEntries = (pad: PadData, entries: GoalEntry[]): PadData => ({
    ...pad,
    goals: { ...pad.goals, entries },
  });

  it('splits each changed pad as a fresh splitPad does', () => {
    const split = padSplitter();
    const steps: ((pad: PadData) => PadData)[] = [
      (pad) => ({ ...pad, goals: cycleCheck(pad.goals, 't1:2026-01-02', 0, LATER) }),
      (pad) =>
        withEntries(
          pad,
          pad.goals.entries.map((e) =>
            e.id === 't1:2025-12-31' ? { ...e, title: 'Shallow Work', updatedAt: LATER } : e,
          ),
        ),
      (pad) => withEntries(pad, [...pad.goals.entries, line('t1:2026-02-02', '2026-02-02', LATER)]),
      (pad) =>
        withEntries(
          pad,
          pad.goals.entries.filter((e) => e.id !== 't1:2026-02-02'),
        ),
      (pad) => withEntries(pad, [...pad.goals.entries, line('t1:2024-06-01', '2024-06-01', LATER)]),
      (pad) => ({ ...pad, gratitude: saveEntry(pad.gratitude, '2026-01-01', 'Snow', LATER) }),
      (pad) => JSON.parse(JSON.stringify(pad)) as PadData,
    ];

    let pad = samplePad();
    expect(split(pad, TODAY)).toEqual(splitPad(pad));
    for (const step of steps) {
      pad = step(pad);
      expect(split(pad, TODAY)).toEqual(splitPad(pad));
    }
  });

  it('splits each change across New Year as a fresh splitPad does', () => {
    const NEW_YEARS_EVE = '2026-12-31';
    const NEW_YEARS_DAY = '2027-01-01';
    const split = padSplitter();
    const opened = materializeToday(materializeToday(seedGoals(), NEW_YEARS_EVE), NEW_YEARS_DAY);
    const week = opened.entries.find(
      (e) => e.cadence === 'weekly' && e.periodKey === weekKeyOf(NEW_YEARS_DAY),
    );
    const steps: ((pad: PadData) => PadData)[] = [
      (pad) => ({
        ...pad,
        goals: cycleCheck(pad.goals, `seed:daily:1:${NEW_YEARS_EVE}`, 0, LATER),
      }),
      (pad) => ({
        ...pad,
        goals: updateGoal(pad.goals, week?.id ?? '', { title: 'Lift' }, NEW_YEARS_DAY, LATER),
      }),
      (pad) => ({ ...pad, gratitude: saveEntry(pad.gratitude, NEW_YEARS_EVE, 'Fireworks', LATER) }),
    ];

    let pad: PadData = { ...emptyPad(), goals: opened };
    expect(split(pad, NEW_YEARS_DAY)).toEqual(splitPad(pad));
    for (const step of steps) {
      pad = step(pad);
      expect(split(pad, NEW_YEARS_DAY)).toEqual(splitPad(pad));
    }
    expect(pad.goals.entries.find((e) => e.id === week?.id)?.title).toBe('Lift');
  });

  it('rebuilds both years from 18 December to 14 January, and only a changed year outside', () => {
    const lastYear = line('t1:2026-12-20', '2026-12-20', NOW);
    const newYear = line('t1:2027-01-03', '2027-01-03', NOW);
    const rebuiltYears = (today: string): string[] => {
      const pad = withEntries(emptyPad(), [{ ...lastYear }, { ...newYear }]);
      const split = padSplitter();
      split(pad, today);
      pad.goals.entries[0].title = 'Edited in place';
      pad.goals.entries[1] = { ...pad.goals.entries[1], title: 'Edited' };
      const files = split(pad, today);
      const fresh = splitPad(pad);
      return ['2026', '2027'].filter((year) => {
        const path = `goals/entries-${year}.json`;
        return files[path] === fresh[path];
      });
    };

    expect(NEW_YEAR_OVERLAP_DAYS).toBe(14);
    expect(rebuiltYears('2026-12-17')).toEqual(['2027']);
    expect(rebuiltYears('2026-12-18')).toEqual(['2026', '2027']);
    expect(rebuiltYears('2027-01-14')).toEqual(['2026', '2027']);
    expect(rebuiltYears('2027-01-15')).toEqual(['2027']);
  });
});

describe('joinPad', () => {
  it('reads back every part of a split pad, items sorted by key', () => {
    const pad = samplePad();
    const { pad: joined, unreadable } = joinPad(splitPad(pad));
    expect(unreadable).toEqual([]);
    expect(joined.goals.templates.map((t) => [t.id, t.weekdays])).toEqual([
      ['t1', [1, 3, 5]],
      ['t2', undefined],
    ]);
    expect(joined.goals.entries.map((e) => [e.id, e.sortOrder])).toEqual([
      ['t1:2025-12-31', 1],
      ['t1:2026-01-02', 3],
    ]);
    expect(joined.goals.tombstones).toEqual(pad.goals.tombstones);
    expect(Object.keys(joined.gratitude.entries)).toEqual(['2025-12-31', '2026-01-01']);
    expect(joined.gratitude.tombstones).toEqual(pad.gratitude.tombstones);
    expect(joined.goals.declinedSuggestions).toEqual(['one-off-1', 'one-off-2']);
    expect(joined.goals.putOffSuggestions).toEqual(pad.goals.putOffSuggestions);
  });

  it('joins a cloud pad that still holds an events file, reading past it and never writing it', () => {
    const files = splitPad(samplePad());
    const plain = joinPad(files);

    for (const events of [eventsFile(), '{not json', JSON.stringify({ schemaVersion: 99 })]) {
      const withEvents = { ...files, 'events.json': events };
      expect(joinPad(withEvents)).toEqual(plain);
      expect(changedPaths(withEvents, splitPad(plain.pad), plain.unreadable)).toEqual([]);
    }

    const { copies } = separateCopies({ ...files, 'events.json@1': eventsFile() });
    expect(copies.map((copy) => joinPad(copy))).toEqual([{ pad: emptyPad(), unreadable: [] }]);
  });

  it('reads a goals index written before it held pauses', () => {
    const { templates, tombstones } = samplePad().goals;
    const { pad, unreadable } = joinPad({
      'goals/index.json': JSON.stringify({ schemaVersion: 5, templates, tombstones }),
    });
    expect(unreadable).toEqual([]);
    expect(pad.goals.templates.map((t) => t.pausedAt)).toEqual([undefined, undefined]);
  });

  it('reads a goals index written before it held put-off suggestions', () => {
    const { templates, tombstones, declinedSuggestions } = samplePad().goals;
    const { pad, unreadable } = joinPad({
      'goals/index.json': JSON.stringify({
        schemaVersion: 4,
        templates,
        tombstones,
        declinedSuggestions,
      }),
    });
    expect(unreadable).toEqual([]);
    expect(pad.goals.declinedSuggestions).toHaveLength(2);
    expect('putOffSuggestions' in pad.goals).toBe(false);
  });

  it('reads a goals index written before it held declined suggestions', () => {
    const { templates, tombstones } = samplePad().goals;
    const { pad, unreadable } = joinPad({
      'goals/index.json': JSON.stringify({ schemaVersion: 2, templates, tombstones }),
    });
    expect(unreadable).toEqual([]);
    expect(pad.goals.templates).toHaveLength(2);
    expect('declinedSuggestions' in pad.goals).toBe(false);
  });

  it('carries a moved line’s fractional place and a bulleted gratitude text through unchanged', () => {
    const pad = samplePad();
    pad.goals.templates[1] = { ...pad.goals.templates[1], sortOrder: 1.5 };
    pad.goals.entries[0] = { ...pad.goals.entries[0], sortOrder: 2.25 };
    pad.gratitude.entries['2026-01-01'].text =
      '\u26AB\uFE0E Good coffee\n  \u26AA\uFE0E with an old friend\n\u26AB\uFE0E A long walk';

    const files = splitPad(pad);
    const { pad: joined } = joinPad(files);
    expect(joined.goals.templates.find((t) => t.id === 't1')?.sortOrder).toBe(1.5);
    expect(joined.goals.entries.find((e) => e.id === 't1:2026-01-02')?.sortOrder).toBe(2.25);
    expect(joined.gratitude.entries['2026-01-01'].text).toBe(
      pad.gratitude.entries['2026-01-01'].text,
    );
    expect(splitPad(joined)).toEqual(files);
  });

  it('credits each written row of a layout from before counts were stamped with its count', () => {
    const { templates } = samplePad().goals;
    const files: CloudFiles = {
      'goals/index.json': JSON.stringify({ schemaVersion: 3, templates, tombstones: {} }),
      'goals/entries-2026.json': JSON.stringify({
        schemaVersion: 3,
        entries: [line('t1:2026-01-02', '2026-01-02', NOW), line('t1:2026-01-03', '2026-01-03')],
      }),
    };

    const { pad } = joinPad(files);
    expect(pad.goals.templates.map((t) => t.countAt)).toEqual([NOW, NOW]);
    expect(pad.goals.entries.map((e) => e.countAt)).toEqual([NOW, undefined]);

    const current = joinPad(splitPad(samplePad())).pad;
    expect(current.goals.templates.some((t) => 'countAt' in t)).toBe(false);
  });

  it('reads an empty cloud as an empty pad', () => {
    expect(joinPad({})).toEqual({ pad: emptyPad(), unreadable: [] });
  });

  it('reads a pad the starred layout wrote, its starred line first by sortOrder and the star gone', () => {
    const starred = (id: string, sortOrder: number, isStarred: boolean): StarredGoalEntry => ({
      ...line(id, '2026-01-02', NOW, sortOrder),
      starred: isStarred,
    });
    const { templates, tombstones } = samplePad().goals;
    const unscheduled = templates.map(({ weekdays: _weekdays, ...t }) => t);
    const files: CloudFiles = {
      'goals/index.json': JSON.stringify({ schemaVersion: 1, templates: unscheduled, tombstones }),
      'goals/entries-2026.json': JSON.stringify({
        schemaVersion: 1,
        entries: [starred('a', 1, false), starred('b', 2, true), starred('c', 3, false)],
      }),
    };

    const { pad, unreadable } = joinPad(files);
    expect(unreadable).toEqual([]);
    expect(pad.goals.templates).toEqual(unscheduled.map((t) => ({ ...t, countAt: NOW })));
    expect(pad.goals.entries.map((e) => [e.id, e.sortOrder])).toEqual([
      ['a', 2],
      ['b', 1],
      ['c', 3],
    ]);
    expect(pad.goals.entries.some((e) => 'starred' in e)).toBe(false);

    const merged = mergeGoals(emptyPad().goals, pad.goals);
    expect(entriesForPeriod(merged.entries, '2026-01-02').map((e) => e.id)).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  it('skips a damaged file and one from a newer app, naming them, and reads the rest', () => {
    const files = splitPad(samplePad());
    files['goals/entries-2025.json'] = '{not json';
    files['gratitude/index.json'] = JSON.stringify({ schemaVersion: 1, tombstones: { x: 'soon' } });
    files['gratitude/entries-2025.json'] = JSON.stringify({
      schemaVersion: CLOUD_SCHEMA_VERSION + 1,
      entries: {},
    });
    files['notes.json'] = 'something a later app wrote';

    const { pad, unreadable } = joinPad(files);
    expect(unreadable.sort()).toEqual([
      'goals/entries-2025.json',
      'gratitude/entries-2025.json',
      'gratitude/index.json',
    ]);
    expect(pad.goals.entries.map((e) => e.id)).toEqual(['t1:2026-01-02']);
    expect(pad.gratitude.tombstones).toEqual({});
    expect(Object.keys(pad.gratitude.entries)).toEqual(['2026-01-01']);
  });
});

describe('separateCopies', () => {
  it('sets the conflict copies iCloud kept apart from the current files', () => {
    const { current, copies } = separateCopies({
      'gratitude/index.json': 'a',
      'gratitude/index.json@1': 'b',
      'gratitude/index.json@2': 'c',
      'goals/index.json': 'd',
    });
    expect(current).toEqual({ 'gratitude/index.json': 'a', 'goals/index.json': 'd' });
    expect(copies).toEqual([{ 'gratitude/index.json': 'b' }, { 'gratitude/index.json': 'c' }]);
  });
});

describe('changedPaths', () => {
  it('names only the files whose text the cloud lacks, and never an unreadable one', () => {
    const cloud = splitPad(samplePad());
    const next = {
      ...cloud,
      'gratitude/index.json': 'changed',
      'goals/entries-2026.json': 'changed',
    };
    expect(changedPaths(cloud, next, ['gratitude/index.json'])).toEqual([
      'goals/entries-2026.json',
    ]);
    expect(changedPaths(cloud, cloud, [])).toEqual([]);
  });

  it('names everything when the cloud is empty', () => {
    const next = splitPad(samplePad());
    expect(changedPaths({}, next, [])).toEqual(Object.keys(next).sort());
  });
});

describe('two devices through the cloud', () => {
  /** What the engine does with a device's pad: merge the cloud in, push what the cloud lacks. */
  function reconcile(local: PadData, cloud: CloudFiles): { pad: PadData; cloud: CloudFiles } {
    const { pad: remote, unreadable } = joinPad(cloud);
    const pad: PadData = {
      goals: materializeToday(mergeGoals(local.goals, remote.goals), TODAY),
      gratitude: mergeGratitude(local.gratitude, remote.gratitude),
    };
    const next = splitPad(pad);
    const written = { ...cloud };
    for (const path of changedPaths(cloud, next, unreadable)) written[path] = next[path];
    return { pad, cloud: written };
  }

  it('converge on one pad, after which neither has anything to push', () => {
    const fresh = (): PadData => ({ ...emptyPad(), goals: materializeToday(seedGoals(), TODAY) });
    const phone: PadData = {
      ...fresh(),
      goals: cycleCheck(fresh().goals, `seed:daily:1:${TODAY}`, 0, NOW),
    };
    const ipad: PadData = {
      ...fresh(),
      goals: addGoal(
        fresh().goals,
        { cadence: 'daily', periodKey: TODAY, title: 'Call Mom', targetCount: 1, repeats: false },
        TODAY,
        LATER,
      ),
      gratitude: saveEntry({ entries: {}, tombstones: {} }, '2026-08-20', 'Amy', LATER),
    };

    const phoneFirst = reconcile(phone, {});
    const ipadNext = reconcile(ipad, phoneFirst.cloud);
    const phoneAgain = reconcile(phoneFirst.pad, ipadNext.cloud);

    expect(phoneAgain.pad).toEqual(ipadNext.pad);
    expect(phoneAgain.cloud).toEqual(ipadNext.cloud);
    const titles = phoneAgain.pad.goals.entries.map((e) => e.title).sort();
    expect(titles).toEqual([
      'Call Mom',
      'Daily Prod',
      'Fitness',
      'Recurring Dailies',
      'Recurring Dailies',
      'Weekly Prod',
    ]);
    expect(
      phoneAgain.pad.goals.entries.find((e) => e.id === `seed:daily:1:${TODAY}`)?.checks,
    ).toEqual(['done']);
    expect(phoneAgain.pad.gratitude.entries['2026-08-20']?.text).toBe('Amy');
    expect(changedPaths(phoneAgain.cloud, splitPad(ipadNext.pad), [])).toEqual([]);
  });

  it('carry a declined suggestion to the other device through the goals index', () => {
    const fresh = (): PadData => ({ ...emptyPad(), goals: materializeToday(seedGoals(), TODAY) });
    const phone: PadData = { ...fresh(), goals: declineSuggestion(fresh().goals, 'one-off-1') };

    const phoneFirst = reconcile(phone, {});
    const ipadNext = reconcile(fresh(), phoneFirst.cloud);
    const phoneAgain = reconcile(phoneFirst.pad, ipadNext.cloud);

    expect(ipadNext.pad.goals.declinedSuggestions).toEqual(['one-off-1']);
    expect(ipadNext.cloud).toEqual(phoneFirst.cloud);
    expect(phoneAgain.pad).toEqual(ipadNext.pad);
  });

  it('keep a goal stopped on one device stopped after a later edit on the other', () => {
    const fresh = (): PadData => ({ ...emptyPad(), goals: materializeToday(seedGoals(), TODAY) });
    const lineId = `seed:daily:1:${TODAY}`;
    const phone: PadData = { ...fresh(), goals: stopRepeating(fresh().goals, lineId, TODAY, NOW) };
    const ipad: PadData = {
      ...fresh(),
      goals: updateGoal(fresh().goals, lineId, { title: 'Dailies' }, TODAY, LATER),
    };

    const phoneFirst = reconcile(phone, {});
    const ipadNext = reconcile(ipad, phoneFirst.cloud);
    const phoneAgain = reconcile(phoneFirst.pad, ipadNext.cloud);
    const ipadAgain = reconcile(ipadNext.pad, phoneAgain.cloud);

    const template = phoneAgain.pad.goals.templates.find((t) => t.id === 'seed:daily:1');
    expect(template).toMatchObject({ title: 'Dailies', retiredAt: NOW, updatedAt: LATER });
    expect(phoneAgain.pad.goals.entries.find((e) => e.id === lineId)?.title).toBe('Dailies');
    expect(ipadAgain.pad).toEqual(phoneAgain.pad);
    expect(ipadAgain.cloud).toEqual(phoneAgain.cloud);
  });

  it('keep a goal paused on one device paused on the other, its stale next line dropped', () => {
    const TOMORROW = '2026-08-22';
    const fresh = (): PadData => ({ ...emptyPad(), goals: materializeToday(seedGoals(), TODAY) });
    const lineId = `seed:daily:1:${TODAY}`;
    const phone: PadData = { ...fresh(), goals: pauseGoal(fresh().goals, lineId, {}, TODAY, NOW) };
    const ipad: PadData = { ...emptyPad(), goals: materializeToday(fresh().goals, TOMORROW) };

    const phoneFirst = reconcile(phone, {});
    const ipadNext = reconcile(ipad, phoneFirst.cloud);
    const phoneAgain = reconcile(phoneFirst.pad, ipadNext.cloud);

    const tomorrow = entriesForPeriod(ipadNext.pad.goals.entries, TOMORROW).map((e) => e.id);
    expect(tomorrow).toEqual(['seed:daily:2:2026-08-22']);
    expect(entriesForPeriod(ipadNext.pad.goals.entries, TODAY).map((e) => e.id)).toEqual([
      'seed:daily:2:2026-08-21',
    ]);
    const template = ipadNext.pad.goals.templates.find((t) => t.id === 'seed:daily:1');
    expect(template).toMatchObject({ pausedAt: NOW, pausedIn: TODAY });
    expect(phoneAgain.pad).toEqual(ipadNext.pad);
    expect(phoneAgain.cloud).toEqual(ipadNext.cloud);
  });

  it('keep a lowered check count when a device that has not heard taps its line first', () => {
    const YESTERDAY = '2026-08-20';
    const prod = `seed:daily:2:${TODAY}`;
    const yesterday = (): PadData => ({
      ...emptyPad(),
      goals: materializeToday(seedGoals(), YESTERDAY),
    });
    const phone: PadData = {
      ...yesterday(),
      goals: updateGoal(
        yesterday().goals,
        `seed:daily:2:${YESTERDAY}`,
        { targetCount: 7 },
        YESTERDAY,
        '2026-08-20T20:00:00.000Z',
      ),
    };
    const phonePushed = reconcile(phone, {});
    expect(phonePushed.pad.goals.entries.find((e) => e.id === prod)?.checks).toHaveLength(7);

    const ipadOpened = materializeToday(yesterday().goals, TODAY);
    const ipad: PadData = { ...emptyPad(), goals: cycleCheck(ipadOpened, prod, 0, NOW) };
    const ipadSynced = reconcile(ipad, phonePushed.cloud);
    const phoneAgain = reconcile(phonePushed.pad, ipadSynced.cloud);

    expect(phoneAgain.pad.goals.entries.find((e) => e.id === prod)?.checks).toHaveLength(7);
  });
});

describe('describeSync', () => {
  it('says where sync stands in Settings', () => {
    expect(describeSync('starting', null, null)).toEqual({ text: 'Checking iCloud…' });
    expect(describeSync('syncing', null, null)).toEqual({ text: 'Syncing with iCloud…' });
    expect(describeSync('synced', NOW, null)).toEqual({
      text: 'Synced with iCloud at',
      time: expect.stringMatching(/^\d/),
    });
    expect(describeSync('unavailable', null, null).text).toMatch(/^Not synced\./);
    expect(describeSync('error', null, 'the container is missing')).toEqual({
      text: 'Couldn’t sync with iCloud: the container is missing',
    });
  });

  it('keeps saying when the pad last synced while a later run is under way', () => {
    expect(describeSync('syncing', NOW, null)).toEqual(describeSync('synced', NOW, null));
  });

  it('still reports a failure after an earlier sync', () => {
    expect(describeSync('error', NOW, 'offline').text).toBe('Couldn’t sync with iCloud: offline');
  });
});
