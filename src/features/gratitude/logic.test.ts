import { MARKERS } from '@/components/ui/list-text';
import { dayKeyAt } from '@/lib/dates';

import {
  currentStreak,
  hasEntry,
  isGratitudeLineDue,
  mergeGratitude,
  missedMorning,
  reflectionDateFor,
  saveEntry,
} from './logic';
import type { Gratitude, GratitudeEntry } from './types';

const WRITTEN_AT = '2026-08-22T08:00:00.000Z';
const LATER = '2026-08-22T09:00:00.000Z';

function entry(forDate: string, text = 'grateful'): GratitudeEntry {
  return { forDate, writtenAt: `${forDate}T08:00:00.000Z`, text };
}

function byDate(...dates: string[]): Record<string, GratitudeEntry> {
  return Object.fromEntries(dates.map((d) => [d, entry(d)]));
}

function journal(...dates: string[]): Gratitude {
  return { entries: byDate(...dates), tombstones: {} };
}

describe('reflectionDateFor', () => {
  it('is the day before, across month boundaries', () => {
    expect(reflectionDateFor('2026-08-22')).toBe('2026-08-21');
    expect(reflectionDateFor('2026-09-01')).toBe('2026-08-31');
  });

  it('stays on the night before until the day turns at 3 a.m.', () => {
    expect(reflectionDateFor(dayKeyAt(new Date(2026, 7, 23, 0, 30)))).toBe('2026-08-21');
    expect(reflectionDateFor(dayKeyAt(new Date(2026, 7, 23, 3, 0)))).toBe('2026-08-22');
  });
});

describe('saveEntry', () => {
  it('writes the entry keyed by the day reflected on, stamping when it was written', () => {
    const { entries } = saveEntry(journal(), '2026-08-21', 'Good coffee, a long walk', WRITTEN_AT);
    expect(entries['2026-08-21']).toEqual({
      forDate: '2026-08-21',
      writtenAt: WRITTEN_AT,
      text: 'Good coffee, a long walk',
    });
    expect(hasEntry(entries, '2026-08-21')).toBe(true);
  });

  it('keeps only the latest of sequential saves for the same date', () => {
    let gratitude = saveEntry(journal(), '2026-08-21', 'first draft', WRITTEN_AT);
    gratitude = saveEntry(gratitude, '2026-08-21', 'second draft', WRITTEN_AT);
    expect(gratitude.entries['2026-08-21'].text).toBe('second draft');
  });

  it('tears the page out when the text is emptied, leaving a tombstone and other days alone', () => {
    let gratitude = journal('2026-08-20', '2026-08-21');
    gratitude = saveEntry(gratitude, '2026-08-21', '', WRITTEN_AT);
    expect(gratitude.entries['2026-08-21']).toBeUndefined();
    expect(hasEntry(gratitude.entries, '2026-08-21')).toBe(false);
    expect(gratitude.entries['2026-08-20'].text).toBe('grateful');
    expect(gratitude.tombstones).toEqual({ '2026-08-21': WRITTEN_AT });

    expect(saveEntry(gratitude, '2026-08-21', '', WRITTEN_AT)).toBe(gratitude);
  });

  it('writes a torn-out morning again, spending its tombstone', () => {
    const torn = saveEntry(journal('2026-08-21'), '2026-08-21', '', WRITTEN_AT);
    const rewritten = saveEntry(torn, '2026-08-21', 'after all', LATER);
    expect(rewritten.entries['2026-08-21'].text).toBe('after all');
    expect(rewritten.tombstones).toEqual({});
  });

  it('keeps a whitespace-only draft on the page without counting it as written', () => {
    const { entries } = saveEntry(journal('2026-08-21'), '2026-08-21', ' ', WRITTEN_AT);
    expect(entries['2026-08-21'].text).toBe(' ');
    expect(hasEntry(entries, '2026-08-21')).toBe(false);
  });

  it.each([
    ['a lone bullet', MARKERS[0]],
    ['a bullet over an indented hollow bullet', `${MARKERS[0]}\n${MARKERS[1]}`],
  ])('keeps %s on the page without counting it as written', (_case, text) => {
    const { entries } = saveEntry(journal(), '2026-08-21', text, WRITTEN_AT);
    expect(entries['2026-08-21'].text).toBe(text);
    expect(hasEntry(entries, '2026-08-21')).toBe(false);
  });
});

describe('mergeGratitude', () => {
  it('keeps the mornings each device wrote, and the later writing of one both edited', () => {
    const phone = saveEntry(journal('2026-08-19'), '2026-08-21', 'on the phone', WRITTEN_AT);
    const ipad = saveEntry(journal('2026-08-20'), '2026-08-21', 'on the iPad', LATER);
    const merged = mergeGratitude(phone, ipad);
    expect(Object.keys(merged.entries)).toEqual(['2026-08-19', '2026-08-20', '2026-08-21']);
    expect(merged.entries['2026-08-21'].text).toBe('on the iPad');
    expect(merged).toEqual(mergeGratitude(ipad, phone));
  });

  it('tears a morning out of the other device when it was emptied after its last writing', () => {
    const phone = journal('2026-08-21');
    const ipad = saveEntry(journal('2026-08-21'), '2026-08-21', '', LATER);
    expect(mergeGratitude(phone, ipad).entries).toEqual({});
    expect(mergeGratitude(phone, ipad).tombstones).toEqual({ '2026-08-21': LATER });
  });

  it('keeps a morning rewritten after it was torn out elsewhere', () => {
    const torn = saveEntry(journal('2026-08-21'), '2026-08-21', '', WRITTEN_AT);
    const rewritten = saveEntry(journal(), '2026-08-21', 'after all', LATER);
    const merged = mergeGratitude(torn, rewritten);
    expect(merged.entries['2026-08-21'].text).toBe('after all');
    expect(merged.tombstones).toEqual({});
  });
});

describe('currentStreak', () => {
  it('is zero with no entries', () => {
    expect(currentStreak({}, '2026-08-21')).toBe(0);
  });

  it('counts consecutive days ending at the reflection date', () => {
    expect(currentStreak(byDate('2026-08-19', '2026-08-20', '2026-08-21'), '2026-08-21')).toBe(3);
  });

  it("doesn't break when this morning isn't written yet", () => {
    expect(currentStreak(byDate('2026-08-19', '2026-08-20'), '2026-08-21')).toBe(2);
  });

  it('breaks on a missed day', () => {
    const entries = byDate('2026-08-17', '2026-08-18', '2026-08-20', '2026-08-21');
    expect(currentStreak(entries, '2026-08-21')).toBe(2);
  });

  it.each([
    ['a lone bullet', MARKERS[0]],
    ['a bullet over an indented hollow bullet', `${MARKERS[0]}\n${MARKERS[1]}`],
  ])('breaks on a morning that holds only %s', (_case, text) => {
    const { entries } = saveEntry(
      journal('2026-08-19', '2026-08-21'),
      '2026-08-20',
      text,
      WRITTEN_AT,
    );
    expect(currentStreak(entries, '2026-08-21')).toBe(1);
  });
});

describe('missedMorning', () => {
  const today = '2026-08-23';

  it('is the morning before the current one when only it is missing', () => {
    expect(missedMorning(byDate('2026-08-20'), today)).toBe('2026-08-21');
    expect(missedMorning(byDate('2026-08-20', '2026-08-22'), today)).toBe('2026-08-21');
  });

  it('is undefined when that morning is written', () => {
    expect(missedMorning(byDate('2026-08-20', '2026-08-21'), today)).toBeUndefined();
  });

  it('is undefined when two or more mornings in a row are missing', () => {
    expect(missedMorning(byDate('2026-08-19'), today)).toBeUndefined();
  });

  it('is undefined on a pad with no entries', () => {
    expect(missedMorning({}, today)).toBeUndefined();
  });

  it('counts a morning that holds only a bullet as missing', () => {
    const { entries } = saveEntry(journal('2026-08-20'), '2026-08-21', MARKERS[0], WRITTEN_AT);
    expect(missedMorning(entries, today)).toBe('2026-08-21');
  });
});

describe('isGratitudeLineDue', () => {
  const TODAY = '2026-08-22';
  const MORNING = { day: TODAY, today: TODAY, hour: 8 };

  it("is due on today's page in the morning while the entry is blank", () => {
    expect(isGratitudeLineDue({}, MORNING)).toBe(true);
    expect(
      isGratitudeLineDue({ '2026-08-21': entry('2026-08-21', `${MARKERS[0]} `) }, MORNING),
    ).toBe(true);
  });

  it('is not due once the entry has text', () => {
    expect(isGratitudeLineDue(byDate('2026-08-21'), MORNING)).toBe(false);
  });

  it('is not due from noon on, or on a past page', () => {
    expect(isGratitudeLineDue({}, { ...MORNING, hour: 12 })).toBe(false);
    expect(isGratitudeLineDue({}, { ...MORNING, day: '2026-08-21' })).toBe(false);
  });

  it("counts only the morning's own entry", () => {
    expect(isGratitudeLineDue(byDate('2026-08-20', '2026-08-22'), MORNING)).toBe(true);
  });
});
