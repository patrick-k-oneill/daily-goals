import {
  goalStreak,
  sectionStreakLabel,
  yesterdayAnsweredOn,
  yesterdayLineLabel,
  yesterdaysEmptyChecks,
} from '.';
import type { CheckState } from '../types';
import { entry, TODAY } from './test-fixtures';

describe('goalStreak', () => {
  const day = (periodKey: string, ...checks: CheckState[]) =>
    entry({ id: `d:${periodKey}`, periodKey, checks: checks.length ? checks : ['done'] });
  const week = (periodKey: string, ...checks: CheckState[]) =>
    entry({ id: `w:${periodKey}`, cadence: 'weekly', periodKey, checks });

  it('counts the kept days in a row back from yesterday, today still being written', () => {
    const entries = [
      day('2026-08-17', 'empty'),
      day('2026-08-18'),
      day('2026-08-19'),
      day('2026-08-20'),
      day(TODAY, 'done', 'empty'),
    ];
    expect(goalStreak(entries, 'daily', TODAY, false)).toBe(3);
  });

  it('adds today once its section is achieved', () => {
    const entries = [day('2026-08-19'), day('2026-08-20'), day(TODAY)];
    expect(goalStreak(entries, 'daily', TODAY, false)).toBe(2);
    expect(goalStreak(entries, 'daily', TODAY, true)).toBe(3);
  });

  it('is broken by a check marked missed, and by one line of several left open', () => {
    expect(
      goalStreak([day('2026-08-19'), day('2026-08-20', 'done', 'missed')], 'daily', TODAY, false),
    ).toBe(0);

    const openLine = entry({ id: 'other', periodKey: '2026-08-20', checks: ['empty'] });
    expect(
      goalStreak([day('2026-08-19'), day('2026-08-20'), openLine], 'daily', TODAY, false),
    ).toBe(0);
  });

  it('is broken by a missed or open line stored before a done one on the same day', () => {
    const doneLine = entry({ id: 'done', periodKey: '2026-08-20', checks: ['done'] });
    for (const failing of ['missed', 'empty'] as const) {
      const failingLine = entry({ id: 'failing', periodKey: '2026-08-20', checks: [failing] });
      expect(goalStreak([day('2026-08-19'), failingLine, doneLine], 'daily', TODAY, false)).toBe(0);
    }
  });

  it('is neither broken nor extended by a day with no daily goals', () => {
    const entries = [day('2026-08-14'), day('2026-08-17'), day('2026-08-20')];
    expect(goalStreak(entries, 'daily', TODAY, false)).toBe(3);
  });

  it('keeps a week by its weekly goals alone, whatever its days did', () => {
    const entries = [
      week('2026-W32', 'done', 'done'),
      week('2026-W33', 'done'),
      day('2026-08-12', 'missed'),
      week('2026-W34', 'empty'),
    ];
    expect(goalStreak(entries, 'weekly', TODAY, false)).toBe(2);
    expect(goalStreak(entries, 'daily', TODAY, false)).toBe(0);
  });

  it('runs a daily streak back over New Year by its daily goals alone', () => {
    const entries = [
      day('2025-12-30'),
      day('2025-12-31'),
      week('2025-W52', 'empty'),
      entry({ id: 'year', cadence: 'annual', periodKey: '2026', checks: ['empty'] }),
      day('2026-01-01'),
      day('2026-01-02'),
    ];
    expect(goalStreak(entries, 'daily', '2026-01-03', false)).toBe(4);
  });

  it('runs a weekly streak back over New Year by its weekly goals alone', () => {
    const entries = [
      week('2025-W51', 'done'),
      week('2025-W52', 'done'),
      week('2026-W01', 'done'),
      day('2026-01-01', 'done'),
      day('2026-01-02', 'empty'),
    ];
    expect(goalStreak(entries, 'weekly', '2026-01-05', false)).toBe(3);
  });

  it('reads as it stood on the page shown, counting nothing written later', () => {
    const entries = [day('2026-08-18'), day('2026-08-19'), day('2026-08-20', 'empty'), day(TODAY)];
    expect(goalStreak(entries, 'daily', '2026-08-20', false)).toBe(2);
    expect(goalStreak(entries, 'daily', TODAY, true)).toBe(1);
  });

  it('is zero on a pad with nothing finished', () => {
    expect(goalStreak([], 'daily', TODAY, false)).toBe(0);
    expect(goalStreak([day(TODAY, 'empty')], 'daily', TODAY, false)).toBe(0);
  });
});

describe('sectionStreakLabel', () => {
  it('names the streak in its cadence, from two up, and only for days and weeks', () => {
    expect(sectionStreakLabel('daily', 5)).toBe('5-day streak');
    expect(sectionStreakLabel('weekly', 2)).toBe('2-week streak');
    expect(sectionStreakLabel('daily', 1)).toBeUndefined();
    expect(sectionStreakLabel('weekly', 0)).toBeUndefined();
    expect(sectionStreakLabel('annual', 4)).toBeUndefined();
  });
});

describe('yesterdaysEmptyChecks', () => {
  const YESTERDAY = '2026-08-20';
  const MORNING = { day: TODAY, today: TODAY, hour: 8 };
  const line = (id: string, periodKey: string, ...checks: CheckState[]) =>
    entry({ id, periodKey, checks });

  it("counts yesterday's empty daily checks on today's page in the morning", () => {
    const entries = [
      line('a', YESTERDAY, 'done', 'empty', 'empty'),
      line('b', YESTERDAY, 'empty'),
      line('c', TODAY, 'empty'),
    ];
    expect(yesterdaysEmptyChecks(entries, MORNING, undefined)).toBe(3);
  });

  it('counts a missed mark as answered, and a line saved for later not at all', () => {
    const entries = [
      line('a', YESTERDAY, 'done', 'missed'),
      entry({ id: 'b', periodKey: YESTERDAY, isSavedForLater: true }),
    ];
    expect(yesterdaysEmptyChecks(entries, MORNING, undefined)).toBe(0);
  });

  it('counts nothing when yesterday had no goals', () => {
    expect(yesterdaysEmptyChecks([line('c', TODAY, 'empty')], MORNING, undefined)).toBe(0);
  });

  it('counts nothing on a past page, or from noon on', () => {
    const entries = [line('a', YESTERDAY, 'empty'), line('b', '2026-08-19', 'empty')];
    expect(yesterdaysEmptyChecks(entries, { ...MORNING, day: YESTERDAY }, undefined)).toBe(0);
    expect(yesterdaysEmptyChecks(entries, { ...MORNING, hour: 11 }, undefined)).toBe(1);
    expect(yesterdaysEmptyChecks(entries, { ...MORNING, hour: 12 }, undefined)).toBe(0);
  });

  it('counts nothing in the night before the page turns at 3 a.m.', () => {
    const entries = [line('a', YESTERDAY, 'empty')];
    expect(yesterdaysEmptyChecks(entries, { ...MORNING, hour: 0 }, undefined)).toBe(0);
    expect(yesterdaysEmptyChecks(entries, { ...MORNING, hour: 2 }, undefined)).toBe(0);
    expect(yesterdaysEmptyChecks(entries, { ...MORNING, hour: 3 }, undefined)).toBe(1);
  });

  it("counts nothing once yesterday's page was opened today, and again the next morning", () => {
    const entries = [line('a', YESTERDAY, 'empty'), line('b', TODAY, 'empty')];
    expect(yesterdaysEmptyChecks(entries, MORNING, TODAY)).toBe(0);
    expect(yesterdaysEmptyChecks(entries, MORNING, YESTERDAY)).toBe(1);
    const tomorrow = { day: '2026-08-22', today: '2026-08-22', hour: 8 };
    expect(yesterdaysEmptyChecks(entries, tomorrow, TODAY)).toBe(1);
  });

  it("counts last week's empty weekly checks on a new week's first day, and never annual ones", () => {
    const monday = { day: '2026-08-24', today: '2026-08-24', hour: 8 };
    const tuesday = { day: '2026-08-25', today: '2026-08-25', hour: 8 };
    const entries = [
      line('sun', '2026-08-23', 'empty'),
      entry({ id: 'w34', cadence: 'weekly', periodKey: '2026-W34', checks: ['done', 'empty'] }),
      entry({ id: 'w35', cadence: 'weekly', periodKey: '2026-W35', checks: ['empty'] }),
      entry({ id: 'year', cadence: 'annual', periodKey: '2026', checks: ['empty'] }),
      line('mon', '2026-08-24', 'done'),
    ];
    expect(yesterdaysEmptyChecks(entries, monday, undefined)).toBe(2);
    expect(yesterdaysEmptyChecks(entries, tuesday, undefined)).toBe(0);
  });

  it('never counts an annual check, even on the first day of a year', () => {
    const newYear = { day: '2027-01-01', today: '2027-01-01', hour: 8 };
    const entries = [
      entry({ id: 'year', cadence: 'annual', periodKey: '2026', checks: ['empty'] }),
    ];
    expect(yesterdaysEmptyChecks(entries, newYear, undefined)).toBe(0);
  });
});

describe('yesterdayAnsweredOn', () => {
  it("is today once yesterday's page is shown, and stays as it was on any other page", () => {
    expect(yesterdayAnsweredOn(undefined, '2026-08-20', TODAY)).toBe(TODAY);
    expect(yesterdayAnsweredOn('2026-08-10', '2026-08-19', TODAY)).toBe('2026-08-10');
    expect(yesterdayAnsweredOn('2026-08-10', TODAY, TODAY)).toBe('2026-08-10');
  });
});

describe('yesterdayLineLabel', () => {
  it('counts one check or several', () => {
    expect(yesterdayLineLabel(1)).toBe('1 check still empty yesterday');
    expect(yesterdayLineLabel(2)).toBe('2 checks still empty yesterday');
  });
});
