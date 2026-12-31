import type { WidgetTap } from '../types';
import { goalStreak, materializeToday, suggestionsFor, writeWidgetTaps } from '.';
import { byId, entry, goals, template, titlesOn } from './test-fixtures';

// Tue 8/25/26 was left unopened; the pad opens again on Wed 8/26.
const MONDAY = '2026-08-24';
const TUESDAY = '2026-08-25';
const WEDNESDAY = '2026-08-26';
const TUESDAY_9AM = Date.parse('2026-08-25T09:00:00.000Z');

const vitamins = template({ id: 'vit', title: 'Vitamins', targetCount: 1, sortOrder: 1 });
const stretch = template({ id: 'str', title: 'Stretch', targetCount: 1, sortOrder: 2 });

function tap(overrides: Partial<WidgetTap> = {}): WidgetTap {
  return {
    entryId: 'vit:2026-08-25',
    day: TUESDAY,
    check: 'done',
    atMs: TUESDAY_9AM,
    ...overrides,
  };
}

describe('writeWidgetTaps', () => {
  it("sets the tapped line's check on today's page, stamped when it was tapped", () => {
    const pad = materializeToday(goals({ templates: [vitamins] }), TUESDAY);

    const next = writeWidgetTaps(pad, [tap()], TUESDAY);

    expect(byId(next, 'vit:2026-08-25')).toMatchObject({
      checks: ['done'],
      updatedAt: '2026-08-25T09:00:00.000Z',
    });
  });

  it('writes the checks of several taps on one line in the order they were tapped', () => {
    const pad = materializeToday(goals({ templates: [vitamins] }), TUESDAY);
    const taps = [tap({ check: 'missed', atMs: TUESDAY_9AM + 2000 }), tap({ atMs: TUESDAY_9AM })];

    expect(byId(writeWidgetTaps(pad, taps, TUESDAY), 'vit:2026-08-25')?.checks).toEqual(['missed']);
  });

  it("writes a day's unopened page whole, as the pad would have that morning, with the tap on it", () => {
    const pad = materializeToday(goals({ templates: [vitamins, stretch] }), WEDNESDAY);

    const next = writeWidgetTaps(pad, [tap()], WEDNESDAY);

    expect(titlesOn(next, TUESDAY)).toEqual(['Vitamins', 'Stretch']);
    expect(byId(next, 'vit:2026-08-25')?.checks).toEqual(['done']);
    expect(byId(next, 'str:2026-08-25')?.checks).toEqual(['empty']);
    expect(goalStreak(next.entries, 'daily', WEDNESDAY, false)).toBe(0);
  });

  it('keeps the unfinished one-off lines of the last page opened on offer as carryovers', () => {
    const pad = materializeToday(
      goals({
        templates: [vitamins],
        entries: [entry({ id: 'bank', periodKey: MONDAY, title: 'Call the bank' })],
      }),
      WEDNESDAY,
    );

    const next = writeWidgetTaps(pad, [tap()], WEDNESDAY);

    expect(suggestionsFor(next, 'daily', WEDNESDAY, WEDNESDAY).map((s) => s.title)).toEqual([
      'Call the bank',
    ]);
  });

  it('writes a tap on a past page that was opened without writing anything else on it', () => {
    const opened = materializeToday(goals({ templates: [vitamins] }), TUESDAY);
    const pad = materializeToday({ ...opened, templates: [vitamins, stretch] }, WEDNESDAY);

    const next = writeWidgetTaps(pad, [tap()], WEDNESDAY);

    expect(titlesOn(next, TUESDAY)).toEqual(['Vitamins']);
    expect(byId(next, 'vit:2026-08-25')).toMatchObject({ checks: ['done'] });
    expect(byId(next, 'vit:2026-08-25')?.writtenByWidget).toBeUndefined();
  });

  it('loses to a later write on the line', () => {
    const pad = goals({
      entries: [
        entry({
          id: 'vit:2026-08-25',
          periodKey: TUESDAY,
          checks: ['missed'],
          updatedAt: '2026-08-25T10:00:00.000Z',
        }),
      ],
    });

    expect(writeWidgetTaps(pad, [tap()], TUESDAY)).toBe(pad);
  });

  it('writes nothing for a line no longer on the page, or a line with several checks', () => {
    const prod = template({ id: 'prod', targetCount: 8 });
    const pad = materializeToday(goals({ templates: [prod] }), WEDNESDAY);
    const taps = [tap({ entryId: 'prod:2026-08-25' }), tap({ entryId: 'gone' })];

    expect(writeWidgetTaps(pad, taps, WEDNESDAY)).toBe(pad);
  });

  it('writes nothing for a day still to come', () => {
    const pad = materializeToday(goals({ templates: [vitamins] }), MONDAY);

    expect(writeWidgetTaps(pad, [tap()], MONDAY)).toBe(pad);
  });
});
