import type { StarredGoals } from '@/features/goals/types';
import { EPOCH, LEGACY } from '@/lib/merge';

import {
  describePad,
  padFileName,
  parsePad,
  savedCopyFileName,
  SCHEMA_VERSION,
  serializePad,
} from './logic';
import type { LegacyPadData, PadData } from './types';

const NOW = '2026-08-27T07:30:00.000Z';
const STAMP = '2026-08-26T09:00:00.000Z';

function samplePad(): PadData {
  return {
    goals: {
      templates: [
        {
          id: 't1',
          cadence: 'daily',
          title: 'Daily Prod',
          targetCount: 8,
          weekdays: [1, 2, 3, 4, 5],
          sortOrder: 2,
          updatedAt: STAMP,
        },
        {
          id: 't2',
          cadence: 'weekly',
          title: 'Fitness',
          targetCount: 7,
          checkLabels: ['Legs', 'Push', 'Pull', 'Legs', 'Push', 'Pull', 'Core'],
          sortOrder: 2,
          retiredAt: STAMP,
          updatedAt: STAMP,
        },
      ],
      entries: [
        {
          id: 't1:2026-08-26',
          templateId: 't1',
          cadence: 'daily',
          periodKey: '2026-08-26',
          title: 'Daily Prod',
          checks: ['done', 'done', 'missed', 'empty', 'empty', 'empty', 'empty', 'empty'],
          sortOrder: 2,
          updatedAt: STAMP,
        },
        {
          id: 'e2',
          cadence: 'annual',
          periodKey: '2026',
          title: 'Ship the pad',
          checks: ['empty'],
          sortOrder: 1,
          updatedAt: EPOCH,
        },
      ],
      tombstones: { 't2:2026-W34': STAMP },
    },
    gratitude: {
      entries: {
        '2026-08-25': {
          forDate: '2026-08-25',
          writtenAt: '2026-08-26T07:00:00.000Z',
          text: 'Good coffee, a long walk',
        },
        '2026-08-26': { forDate: '2026-08-26', writtenAt: NOW, text: 'A quiet morning' },
      },
      tombstones: { '2026-08-24': STAMP },
    },
  };
}

/** The sample pad as a file from before counts were stamped reads: each written row's count credited to that write. */
function creditedPad(): PadData {
  const pad = samplePad();
  const credited = <T extends { updatedAt: string }>(row: T): T =>
    row.updatedAt === EPOCH ? row : { ...row, countAt: row.updatedAt };
  return {
    ...pad,
    goals: {
      ...pad.goals,
      templates: pad.goals.templates.map(credited),
      entries: pad.goals.entries.map(credited),
    },
  };
}

/** The pad as a schema 1 file carried it: no stamps, `active` flags, no tombstones. */
function legacyPad(): LegacyPadData {
  return {
    goals: {
      templates: [
        {
          id: 'r1',
          cadence: 'daily',
          title: 'Daily Prod',
          targetCount: 8,
          active: true,
          sortOrder: 2,
        },
        {
          id: 'r2',
          cadence: 'weekly',
          title: 'Fitness',
          targetCount: 7,
          active: false,
          sortOrder: 2,
        },
      ],
      entries: [
        {
          id: 'x1',
          templateId: 'r1',
          cadence: 'daily',
          periodKey: '2026-08-26',
          title: 'Daily Prod',
          checks: ['done'],
          starred: true,
          sortOrder: 2,
        },
      ],
    },
    gratitude: {
      '2026-08-25': {
        forDate: '2026-08-25',
        writtenAt: '2026-08-26T07:00:00.000Z',
        text: 'Good coffee',
      },
    },
  };
}

/** The sample pad's goals as a schema 2 or 3 file carried them: a star on each entry, one of them drawn. */
function starredGoals(): StarredGoals {
  const { goals } = samplePad();
  const [daily, annual] = goals.entries;
  return {
    ...goals,
    entries: [
      { ...daily, starred: false },
      { ...annual, starred: false },
      {
        id: 'e3',
        cadence: 'daily',
        periodKey: '2026-08-26',
        title: 'Call the bank',
        checks: ['empty'],
        starred: true,
        sortOrder: 3,
        updatedAt: STAMP,
      },
    ],
  };
}

/** The sample pad's file with parts of the envelope swapped out. */
function fileWith(overrides: Record<string, unknown>): string {
  return JSON.stringify({ ...JSON.parse(serializePad(samplePad(), NOW)), ...overrides });
}

function legacyFileWith(overrides: Record<string, unknown>): string {
  return JSON.stringify({ schemaVersion: 1, exportedAt: NOW, ...legacyPad(), ...overrides });
}

function reasonOf(text: string): string {
  const parsed = parsePad(text);
  if (parsed.ok) throw new Error('expected the file to be refused');
  return parsed.reason;
}

describe('serializePad', () => {
  it('writes the versioned envelope, stamped with the export time', () => {
    const file = JSON.parse(serializePad(samplePad(), NOW));
    expect(Object.keys(file)).toEqual(['schemaVersion', 'exportedAt', 'goals', 'gratitude']);
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.exportedAt).toBe(NOW);
  });

  it('is readable as a text file', () => {
    expect(serializePad(samplePad(), NOW)).toContain('\n  "schemaVersion": 9,\n');
  });
});

describe('parsePad', () => {
  it('round-trips every template, its weekdays, entry, check, tombstone and gratitude entry', () => {
    const pad = samplePad();
    expect(parsePad(serializePad(pad, NOW))).toEqual({ ok: true, exportedAt: NOW, pad });
  });

  it('round-trips a stopped goal: its retired template and the line it kept', () => {
    const pad = samplePad();
    pad.goals.entries.push({
      id: 't2:2026-W35',
      templateId: 't2',
      cadence: 'weekly',
      periodKey: '2026-W35',
      title: 'Fitness',
      checks: ['done', 'empty', 'empty', 'empty', 'empty', 'empty', 'empty'],
      checkLabels: ['Legs', 'Push', 'Pull', 'Legs', 'Push', 'Pull', 'Core'],
      sortOrder: 2,
      updatedAt: STAMP,
    });
    expect(parsePad(serializePad(pad, NOW))).toEqual({ ok: true, exportedAt: NOW, pad });
  });

  it('round-trips a carried-over line and the declined suggestions', () => {
    const pad = samplePad();
    pad.goals.entries.push({
      id: 'e4',
      cadence: 'daily',
      periodKey: '2026-08-27',
      title: 'Call the bank',
      checks: ['empty'],
      sortOrder: 3,
      carriedFrom: 'e3',
      updatedAt: STAMP,
    });
    pad.goals.declinedSuggestions = ['e5', 'e6'];
    expect(parsePad(serializePad(pad, NOW))).toEqual({ ok: true, exportedAt: NOW, pad });
  });

  it('round-trips a line saved for later and the suggestions put off', () => {
    const pad = samplePad();
    pad.goals.entries.push({
      id: 'e7',
      cadence: 'daily',
      periodKey: '2026-08-27',
      title: 'Call the bank',
      checks: ['empty'],
      sortOrder: 3,
      isSavedForLater: true,
      updatedAt: STAMP,
    });
    pad.goals.putOffSuggestions = { e3: '2026-08-27' };
    expect(parsePad(serializePad(pad, NOW))).toEqual({ ok: true, exportedAt: NOW, pad });
  });

  it('round-trips a paused goal and the line it was paused from', () => {
    const pad = samplePad();
    pad.goals.templates[0] = {
      ...pad.goals.templates[0],
      pausedAt: NOW,
      pausedIn: '2026-08-27',
      unpausedAt: STAMP,
      unpausedIn: '2026-08-26',
    };
    pad.goals.entries.push({
      id: 't1:2026-08-27',
      templateId: 't1',
      cadence: 'daily',
      periodKey: '2026-08-27',
      title: 'Daily Prod',
      checks: ['done', 'empty', 'empty', 'empty', 'empty', 'empty', 'empty', 'empty'],
      sortOrder: 2,
      isPaused: true,
      updatedAt: NOW,
    });
    expect(parsePad(serializePad(pad, NOW))).toEqual({ ok: true, exportedAt: NOW, pad });
  });

  it('reads a schema 8 file, which holds no pauses, as it was written', () => {
    expect(parsePad(fileWith({ schemaVersion: 8 }))).toEqual({
      ok: true,
      exportedAt: NOW,
      pad: samplePad(),
    });
  });

  it('round-trips a line linked to a reminder', () => {
    const pad = samplePad();
    pad.goals.entries.push({
      id: 'r1>2026-08-27',
      cadence: 'daily',
      periodKey: '2026-08-27',
      title: 'Buy stamps',
      checks: ['empty'],
      sortOrder: 3,
      reminderId: 'r1',
      updatedAt: STAMP,
    });
    expect(parsePad(serializePad(pad, NOW))).toEqual({ ok: true, exportedAt: NOW, pad });
  });

  it('reads a schema 6 file, crediting each written row with its count and leaving an untouched one alone', () => {
    const parsed = parsePad(fileWith({ schemaVersion: 6 }));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.pad).toEqual(creditedPad());
    expect(parsed.pad.goals.templates.map((t) => t.countAt)).toEqual([STAMP, STAMP]);
    expect(parsed.pad.goals.entries.map((e) => e.countAt)).toEqual([STAMP, undefined]);
  });

  it('reads a schema 5 file, whose lines are linked to no reminder, the same way', () => {
    expect(parsePad(fileWith({ schemaVersion: 5 }))).toEqual({
      ok: true,
      exportedAt: NOW,
      pad: creditedPad(),
    });
  });

  it('reads a schema 4 file, which holds no suggestions, the same way', () => {
    expect(parsePad(fileWith({ schemaVersion: 4 }))).toEqual({
      ok: true,
      exportedAt: NOW,
      pad: creditedPad(),
    });
  });

  it('reads a schema 3 file, keeping its starred line first by sortOrder and dropping the star', () => {
    const parsed = parsePad(fileWith({ schemaVersion: 3, goals: starredGoals() }));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.pad.goals.entries.map((e) => [e.id, e.sortOrder])).toEqual([
      ['t1:2026-08-26', 2],
      ['e2', 1],
      ['e3', 1],
    ]);
    expect(parsed.pad.goals.entries.some((e) => 'starred' in e)).toBe(false);
    expect(parsed.pad.goals.entries.map((e) => e.updatedAt)).toEqual([STAMP, EPOCH, STAMP]);
    expect(parsed.pad.goals.templates).toEqual(creditedPad().goals.templates);
  });

  it('reads a schema 2 file, whose templates name no weekdays, the same way', () => {
    const goals = starredGoals();
    goals.templates = goals.templates.map(({ weekdays: _weekdays, ...t }) => t);
    const parsed = parsePad(fileWith({ schemaVersion: 2, goals }));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.pad.goals.entries.map((e) => [e.id, e.sortOrder])).toEqual([
      ['t1:2026-08-26', 2],
      ['e2', 1],
      ['e3', 1],
    ]);
    expect(parsed.pad.goals.entries.some((e) => 'starred' in e)).toBe(false);
    expect(parsed.pad.goals.entries.map((e) => e.updatedAt)).toEqual([STAMP, EPOCH, STAMP]);
    expect(parsed.pad.goals.templates).toEqual(
      goals.templates.map((t) => ({ ...t, countAt: STAMP })),
    );
  });

  it('reads a schema 1 file, stamping its items legacy and sharing its ids', () => {
    const parsed = parsePad(legacyFileWith({}));
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(parsed.exportedAt).toBe(NOW);
    expect(parsed.pad.goals.templates.map((t) => [t.id, t.updatedAt, t.retiredAt])).toEqual([
      ['seed:daily:2', LEGACY, undefined],
      ['seed:weekly:2', LEGACY, EPOCH],
    ]);
    expect(parsed.pad.goals.entries[0]).toMatchObject({
      id: 'seed:daily:2:2026-08-26',
      templateId: 'seed:daily:2',
      countAt: LEGACY,
      updatedAt: LEGACY,
    });
    expect('starred' in parsed.pad.goals.entries[0]).toBe(false);
    expect(parsed.pad.goals.tombstones).toEqual({});
    expect(parsed.pad.gratitude).toEqual({ entries: legacyPad().gratitude, tombstones: {} });
  });

  it('reads a file that holds upcoming events, leaving them out of the pad', () => {
    const event = { id: 'ev1', date: '2026-08-30', title: 'Dentist', timeLabel: '4pm' };
    const stamped = { events: [{ ...event, updatedAt: STAMP }], tombstones: { ev0: STAMP } };
    expect(parsePad(fileWith({ schemaVersion: 4, events: stamped }))).toEqual({
      ok: true,
      exportedAt: NOW,
      pad: creditedPad(),
    });

    const legacy = parsePad(legacyFileWith({ events: [event] }));
    if (!legacy.ok) throw new Error(legacy.reason);
    expect(Object.keys(legacy.pad)).toEqual(['goals', 'gratitude']);
  });

  it('refuses text that is not a pad file', () => {
    expect(reasonOf('not json')).toMatch(/isn’t a Daily Goals pad file/);
    expect(reasonOf('[1, 2]')).toMatch(/isn’t a Daily Goals pad file/);
    expect(reasonOf('{"goals": {}}')).toMatch(/isn’t a Daily Goals pad file/);
    expect(reasonOf(fileWith({ schemaVersion: '2' }))).toMatch(/isn’t a Daily Goals pad file/);
    expect(reasonOf(fileWith({ schemaVersion: 0 }))).toMatch(/isn’t a Daily Goals pad file/);
    expect(reasonOf(fileWith({ schemaVersion: 1.5 }))).toMatch(/isn’t a Daily Goals pad file/);
  });

  it('refuses a file from a newer schema version', () => {
    expect(reasonOf(fileWith({ schemaVersion: SCHEMA_VERSION + 1 }))).toMatch(/newer version/);
  });

  it('refuses a damaged export date', () => {
    expect(reasonOf(fileWith({ exportedAt: 'yesterday' }))).toMatch(/export date/);
    expect(reasonOf(fileWith({ exportedAt: undefined }))).toMatch(/export date/);
  });

  it('refuses goals in the wrong shape, naming the part', () => {
    const pad = samplePad();
    const badCheck = { ...pad.goals, entries: [{ ...pad.goals.entries[0], checks: ['ticked'] }] };
    expect(reasonOf(fileWith({ goals: badCheck }))).toMatch(/damaged: its goals/);

    const badCadence = {
      ...pad.goals,
      templates: [{ ...pad.goals.templates[0], cadence: 'monthly' }],
    };
    expect(reasonOf(fileWith({ goals: badCadence }))).toMatch(/damaged: its goals/);

    const unstamped = {
      ...pad.goals,
      entries: [{ ...pad.goals.entries[0], updatedAt: undefined }],
    };
    expect(reasonOf(fileWith({ goals: unstamped }))).toMatch(/damaged: its goals/);

    const badTombstone = { ...pad.goals, tombstones: { x: 'yesterday' } };
    expect(reasonOf(fileWith({ goals: badTombstone }))).toMatch(/damaged: its goals/);

    const badStar = { ...pad.goals, entries: [{ ...pad.goals.entries[0], starred: 'yes' }] };
    expect(reasonOf(fileWith({ schemaVersion: 3, goals: badStar }))).toMatch(/damaged: its goals/);

    const badCarry = { ...pad.goals, entries: [{ ...pad.goals.entries[0], carriedFrom: 7 }] };
    expect(reasonOf(fileWith({ goals: badCarry }))).toMatch(/damaged: its goals/);
    const badDeclined = { ...pad.goals, declinedSuggestions: [7] };
    expect(reasonOf(fileWith({ goals: badDeclined }))).toMatch(/damaged: its goals/);
    const badPutOff = { ...pad.goals, putOffSuggestions: ['e3'] };
    expect(reasonOf(fileWith({ goals: badPutOff }))).toMatch(/damaged: its goals/);
    const badSaved = { ...pad.goals, entries: [{ ...pad.goals.entries[0], isSavedForLater: 1 }] };
    expect(reasonOf(fileWith({ goals: badSaved }))).toMatch(/damaged: its goals/);
    const badLink = { ...pad.goals, entries: [{ ...pad.goals.entries[0], reminderId: 7 }] };
    expect(reasonOf(fileWith({ goals: badLink }))).toMatch(/damaged: its goals/);

    const weekdayOutOfRange = {
      ...pad.goals,
      templates: [{ ...pad.goals.templates[0], weekdays: [0, 1] }],
    };
    expect(reasonOf(fileWith({ goals: weekdayOutOfRange }))).toMatch(/damaged: its goals/);
    const weekdayByName = {
      ...pad.goals,
      templates: [{ ...pad.goals.templates[0], weekdays: ['Mon'] }],
    };
    expect(reasonOf(fileWith({ goals: weekdayByName }))).toMatch(/damaged: its goals/);

    expect(reasonOf(fileWith({ goals: { templates: [], entries: [] } }))).toMatch(
      /damaged: its goals/,
    );
    expect(reasonOf(fileWith({ goals: [] }))).toMatch(/damaged: its goals/);
  });

  it.each([
    ['a template with a damaged stamp', 'templates', { updatedAt: 'soon' }],
    ['a template with a damaged retirement time', 'templates', { retiredAt: 'soon' }],
    [
      'a template with a damaged retirement day',
      'templates',
      { retiredAt: NOW, retiredOn: 'Friday' },
    ],
    ['a template with a damaged count time', 'templates', { countAt: 7 }],
    ['a template with a sort order in words', 'templates', { sortOrder: '1' }],
    ['a template with a check label that is not text', 'templates', { checkLabels: [7] }],
    ['an entry with a period that is not text', 'entries', { periodKey: 20260821 }],
    ['an entry with a damaged count time', 'entries', { countAt: 'soon' }],
    ['an entry with an id that is not text', 'entries', { id: 7 }],
    ['an entry with a template link that is not text', 'entries', { templateId: 7 }],
    ['an entry with an unknown cadence', 'entries', { cadence: 'monthly' }],
    ['an entry with no title', 'entries', { title: undefined }],
    ['an entry with a place in words', 'entries', { sortOrder: '1' }],
    ['an entry with a check label that is not text', 'entries', { checkLabels: [7] }],
    ['a template with an id that is not text', 'templates', { id: 7 }],
    ['a template with no title', 'templates', { title: undefined }],
    ['a template with a count in words', 'templates', { targetCount: '3' }],
  ] as const)('refuses %s', (_case, part, damage) => {
    const goals = samplePad().goals;
    const [first, ...rest] = goals[part];
    const damaged = { ...goals, [part]: [{ ...first, ...damage }, ...rest] };
    expect(reasonOf(fileWith({ goals: damaged }))).toMatch(/damaged: its goals/);
  });

  it('refuses a schema 1 file whose goals are in the wrong shape', () => {
    const goals = legacyPad().goals;
    const stamped = { ...goals, templates: [{ ...goals.templates[0], active: undefined }] };
    expect(reasonOf(legacyFileWith({ goals: stamped }))).toMatch(/damaged: its goals/);
    const badCheck = { ...goals, entries: [{ ...goals.entries[0], checks: ['ticked'] }] };
    expect(reasonOf(legacyFileWith({ goals: badCheck }))).toMatch(/damaged: its goals/);
  });

  it('refuses gratitude entries in the wrong shape or filed under the wrong date', () => {
    const misfiled = {
      entries: { '2026-08-20': samplePad().gratitude.entries['2026-08-25'] },
      tombstones: {},
    };
    expect(reasonOf(fileWith({ gratitude: misfiled }))).toMatch(/damaged: its gratitude entries/);

    const untimed = {
      entries: { '2026-08-25': { forDate: '2026-08-25', text: 'grateful' } },
      tombstones: {},
    };
    expect(reasonOf(fileWith({ gratitude: untimed }))).toMatch(/damaged: its gratitude entries/);

    expect(reasonOf(fileWith({ gratitude: { entries: {} } }))).toMatch(
      /damaged: its gratitude entries/,
    );
    expect(reasonOf(fileWith({ gratitude: [] }))).toMatch(/damaged: its gratitude entries/);
  });
});

describe('savedCopyFileName', () => {
  it('names the copy after the saved part and the day it was saved', () => {
    expect(savedCopyFileName('daily-goals/goals', '2026-08-27')).toBe(
      'daily-goals-goals-2026-08-27.json',
    );
  });
});

describe('padFileName', () => {
  it('names the file after the day it was exported', () => {
    expect(padFileName('2026-08-27')).toBe('daily-goals-2026-08-27.json');
  });
});

describe('describePad', () => {
  it('counts what an import would bring, pluralized', () => {
    expect(describePad(samplePad())).toBe('2 templates, 2 entries and 2 gratitude entries');
    expect(
      describePad({
        goals: { templates: [], entries: [], tombstones: {} },
        gratitude: { entries: {}, tombstones: {} },
      }),
    ).toBe('0 templates, 0 entries and 0 gratitude entries');
    const one = samplePad();
    expect(
      describePad({
        goals: {
          templates: one.goals.templates.slice(0, 1),
          entries: one.goals.entries.slice(0, 1),
          tombstones: {},
        },
        gratitude: {
          entries: { '2026-08-25': one.gratitude.entries['2026-08-25'] },
          tombstones: {},
        },
      }),
    ).toBe('1 template, 1 entry and 1 gratitude entry');
  });
});
