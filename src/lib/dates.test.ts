import {
  addDays,
  addMonths,
  dayKeyAt,
  dayKeyOf,
  dayStartOf,
  formatDayWithWeekday,
  formatMonth,
  formatPadDate,
  isTodaysMorning,
  monthGrid,
  monthStart,
  parseDayKey,
  shownDay,
  WEEKDAYS,
  weekdayOf,
  weekKeyOf,
  yearKeyOf,
} from './dates';

describe('day keys', () => {
  it('round-trips through Date in local time', () => {
    expect(dayKeyOf(parseDayKey('2026-08-21'))).toBe('2026-08-21');
    expect(dayKeyOf(parseDayKey('2026-01-01'))).toBe('2026-01-01');
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-08-21', 7)).toBe('2026-08-28');
  });
});

describe('the pad day', () => {
  it('is still the day before until 3 a.m.', () => {
    expect(dayKeyAt(new Date(2026, 7, 22, 0, 30))).toBe('2026-08-21');
    expect(dayKeyAt(new Date(2026, 7, 22, 2, 59, 59))).toBe('2026-08-21');
    expect(dayKeyAt(new Date(2026, 7, 22, 3, 0))).toBe('2026-08-22');
    expect(dayKeyAt(new Date(2026, 7, 22, 23, 59))).toBe('2026-08-22');
  });

  it('turns across a month end and a year end', () => {
    expect(dayKeyAt(new Date(2026, 8, 1, 2, 59))).toBe('2026-08-31');
    expect(dayKeyAt(new Date(2026, 8, 1, 3, 0))).toBe('2026-09-01');
    expect(dayKeyAt(new Date(2027, 0, 1, 2, 59))).toBe('2026-12-31');
    expect(dayKeyAt(new Date(2027, 0, 1, 3, 0))).toBe('2027-01-01');
  });

  it('keeps the week and the year of the night before', () => {
    const lateOnNewYearsNight = dayKeyAt(new Date(2029, 0, 1, 1, 0));
    expect(weekKeyOf(lateOnNewYearsNight)).toBe('2028-W52');
    expect(yearKeyOf(lateOnNewYearsNight)).toBe('2028');
    expect(weekKeyOf(dayKeyAt(new Date(2029, 0, 1, 3, 0)))).toBe('2029-W01');
  });

  it('begins at 3 a.m. of its own date', () => {
    expect(dayStartOf('2026-08-22')).toEqual(new Date(2026, 7, 22, 3));
    expect(dayKeyAt(dayStartOf('2026-12-31'))).toBe('2026-12-31');
  });
});

describe('ISO weeks', () => {
  it('computes the week key from a day', () => {
    // The legal-pad date: Fri 8/21/26 falls in ISO week 34.
    expect(weekKeyOf('2026-08-21')).toBe('2026-W34');
    expect(weekKeyOf('2026-01-01')).toBe('2026-W01');
  });

  it('assigns early January to the prior ISO year when applicable', () => {
    // Jan 1 2027 is a Friday, so it belongs to 2026's final week.
    expect(weekKeyOf('2027-01-01')).toBe('2026-W53');
  });

  it('numbers weekdays Monday 1 through Sunday 7', () => {
    expect(weekdayOf('2026-08-17')).toBe(1);
    expect(weekdayOf('2026-08-21')).toBe(5);
    expect(weekdayOf('2026-08-23')).toBe(7);
  });

  it('lists the weekdays Monday first, each under the number weekdayOf gives it', () => {
    const week = Array.from({ length: 7 }, (_, i) => addDays('2026-08-17', i));
    expect(WEEKDAYS.map((weekday) => weekday.day)).toEqual(week.map(weekdayOf));
    expect(WEEKDAYS.map((weekday) => weekday.name)).toEqual(
      week.map((day) => parseDayKey(day).toLocaleDateString('en-US', { weekday: 'long' })),
    );
  });
});

describe('month grids', () => {
  it('finds the month start and steps between months', () => {
    expect(monthStart('2026-08-22')).toBe('2026-08-01');
    expect(addMonths('2026-08-22', 1)).toBe('2026-09-01');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-01');
    expect(addMonths('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('lays out August 2026 with leading and trailing blanks', () => {
    const grid = monthGrid('2026-08-22');
    expect(grid).toHaveLength(6);
    // Aug 1 2026 is a Saturday: five blanks lead the first week.
    expect(grid[0]).toEqual([null, null, null, null, null, '2026-08-01', '2026-08-02']);
    expect(grid[5][0]).toBe('2026-08-31');
    expect(grid[5].slice(1)).toEqual([null, null, null, null, null, null]);
  });

  it('lays out a month that fits exactly in four weeks', () => {
    // Feb 2027 starts on a Monday and has 28 days.
    const grid = monthGrid('2027-02-10');
    expect(grid).toHaveLength(4);
    expect(grid[0][0]).toBe('2027-02-01');
    expect(grid[3][6]).toBe('2027-02-28');
    expect(grid.flat().filter(Boolean)).toHaveLength(28);
  });

  it('formats the month heading', () => {
    expect(formatMonth('2026-08-22')).toBe('August 2026');
  });
});

describe('formatting', () => {
  it('writes the date the way the pad does', () => {
    expect(formatPadDate('2026-08-21')).toBe('Fri 8/21/26');
    expect(formatDayWithWeekday('2026-08-23')).toBe('Sun 8/23');
  });

  it('extracts the year key', () => {
    expect(yearKeyOf('2026-08-21')).toBe('2026');
  });
});

describe('the shown page', () => {
  it('shows today when no page is turned', () => {
    expect(shownDay(null, '2026-08-21')).toBe('2026-08-21');
  });

  it('keeps a turned page on the day it was turned', () => {
    expect(shownDay({ day: '2026-08-20', on: '2026-08-21' }, '2026-08-21')).toBe('2026-08-20');
  });

  it('shows today once the day has turned', () => {
    const turned = { day: '2026-08-20', on: '2026-08-21' };
    expect(shownDay(turned, '2026-08-22')).toBe('2026-08-22');
    expect(shownDay(turned, '2026-09-30')).toBe('2026-09-30');
  });
});

describe('the morning', () => {
  const TODAY = '2026-08-21';

  it("is today's page before noon", () => {
    expect(isTodaysMorning({ day: TODAY, today: TODAY, hour: 2 })).toBe(false);
    expect(isTodaysMorning({ day: TODAY, today: TODAY, hour: 3 })).toBe(true);
    expect(isTodaysMorning({ day: TODAY, today: TODAY, hour: 11 })).toBe(true);
    expect(isTodaysMorning({ day: TODAY, today: TODAY, hour: 12 })).toBe(false);
  });

  it('is never on a past page', () => {
    expect(isTodaysMorning({ day: '2026-08-20', today: TODAY, hour: 8 })).toBe(false);
  });
});
