import { glanceDayLabel, weekGlance, weekGlanceLabel } from '.';
import type { CheckState } from '../types';
import { entry, NOW, TODAY } from './test-fixtures';

const line = (id: string, periodKey: string, ...checks: CheckState[]) =>
  entry({ id, periodKey, checks });

const marks = (glance: ReturnType<typeof weekGlance>) => glance.map((d) => d.mark);

describe('weekGlance', () => {
  const entries = [
    line('mon', '2026-08-17', 'done'),
    line('tue', '2026-08-18', 'done', 'missed'),
    line('wed', '2026-08-19', 'done'),
    line('thu-a', '2026-08-20', 'done'),
    line('thu-b', '2026-08-20', 'empty'),
    line('fri', TODAY, 'empty'),
    entry({ id: 'week', cadence: 'weekly', periodKey: '2026-W34', checks: ['done'] }),
  ];

  it("marks the week's days Monday first: kept, not kept, and the days to come", () => {
    const glance = weekGlance(entries, {}, TODAY, TODAY);
    expect(glance.map((d) => d.day)).toEqual([
      '2026-08-17',
      '2026-08-18',
      '2026-08-19',
      '2026-08-20',
      '2026-08-21',
      '2026-08-22',
      '2026-08-23',
    ]);
    expect(marks(glance)).toEqual(['kept', 'open', 'kept', 'open', 'ahead', 'ahead', 'ahead']);
  });

  it('turns to every day up to today, today too while it is not yet kept', () => {
    const glance = weekGlance(entries, {}, '2026-08-17', TODAY);
    expect(glance.map((d) => d.canTurnTo)).toEqual([true, true, true, true, true, false, false]);
  });

  it('reads the same on every page of the week', () => {
    const onToday = weekGlance(entries, {}, TODAY, TODAY);
    for (const day of ['2026-08-17', '2026-08-19', '2026-08-23']) {
      expect(weekGlance(entries, {}, day, TODAY)).toEqual(onToday);
    }
  });

  it('keeps today once its section is achieved, and not while it is settling', () => {
    const done = [...entries.filter((e) => e.id !== 'fri'), line('fri', TODAY, 'done')];
    expect(weekGlance(done, {}, TODAY, TODAY)[4].mark).toBe('kept');
    expect(weekGlance(done, { [TODAY]: NOW }, TODAY, TODAY)[4].mark).toBe('ahead');
  });

  it('marks a past day with no daily goals as not kept, and a line saved for later as on no page', () => {
    const saved = entry({ id: 'saved', periodKey: '2026-08-17', isSavedForLater: true });
    expect(weekGlance([saved], {}, TODAY, TODAY)[0].mark).toBe('open');
  });

  it('has no days to come on a past week', () => {
    expect(marks(weekGlance(entries, {}, '2026-08-12', TODAY))).not.toContain('ahead');
  });
});

describe('weekGlanceLabel', () => {
  it('counts the kept days of those already over or kept', () => {
    const glance = weekGlance(
      [line('mon', '2026-08-17', 'done'), line('fri', TODAY, 'done')],
      {},
      TODAY,
      TODAY,
    );
    expect(weekGlanceLabel(glance)).toBe('2 of 5 days kept');
  });

  it('reads one day in the singular', () => {
    expect(weekGlanceLabel(weekGlance([], {}, '2026-08-18', '2026-08-18'))).toBe('0 of 1 day kept');
  });

  it('reads no count on a Monday not yet kept', () => {
    expect(weekGlanceLabel(weekGlance([], {}, '2026-08-17', '2026-08-17'))).toBe(
      'No days kept yet this week',
    );
  });
});

describe('glanceDayLabel', () => {
  it('names the day and its mark', () => {
    const [mon, tue, , , fri] = weekGlance([line('mon', '2026-08-17', 'done')], {}, TODAY, TODAY);
    expect(glanceDayLabel(mon)).toBe('Monday, kept');
    expect(glanceDayLabel(tue)).toBe('Tuesday, not kept');
    expect(glanceDayLabel(fri)).toBe('Friday, not yet');
  });
});
