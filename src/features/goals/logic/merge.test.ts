import { dayKeyOf } from '@/lib/dates';
import { EPOCH } from '@/lib/merge';

import {
  acceptSuggestion,
  addGoal,
  cycleCheck,
  declineSuggestion,
  ensurePeriod,
  materializeToday,
  mergeGoals,
  putOffSuggestion,
  removeGoal,
  saveForLater,
  startedTemplateId,
  startRepeating,
  stopRepeating,
  suggestionSourceId,
  suggestionsFor,
  updateGoal,
  upgradeLegacyGoals,
} from '.';
import type { Goals, LegacyGoals } from '../types';
import { byId, entry, goals, LATER, NOW, template, titlesOn, TODAY } from './test-fixtures';

describe('mergeGoals', () => {
  /** Two devices, each holding today's page freshly written from the same template. */
  function twoDevices(): [Goals, Goals] {
    const written = materializeToday(goals({ templates: [template({ targetCount: 2 })] }), TODAY);
    return [written, structuredClone(written)];
  }

  it('sees one line where both devices materialized the same morning', () => {
    const [phone, ipad] = twoDevices();
    const merged = mergeGoals(phone, ipad);
    expect(merged.entries).toHaveLength(1);
    expect(merged).toEqual(mergeGoals(ipad, phone));
  });

  it('keeps a check tapped on one device when the other only materialized the line', () => {
    const [phone, ipad] = twoDevices();
    const tapped = cycleCheck(phone, 't1:2026-08-21', 0, NOW);
    expect(byId(mergeGoals(tapped, ipad), 't1:2026-08-21')?.checks).toEqual(['done', 'empty']);
    expect(byId(mergeGoals(ipad, tapped), 't1:2026-08-21')?.checks).toEqual(['done', 'empty']);
  });

  it('keeps edits made to different lines on both devices while offline', () => {
    const [phone, ipad] = twoDevices();
    const onPhone = addGoal(
      phone,
      { cadence: 'daily', periodKey: TODAY, title: 'Phone', targetCount: 1, repeats: false },
      TODAY,
      NOW,
    );
    const onIpad = addGoal(
      ipad,
      { cadence: 'daily', periodKey: TODAY, title: 'iPad', targetCount: 1, repeats: false },
      TODAY,
      LATER,
    );
    expect(titlesOn(mergeGoals(onPhone, onIpad), TODAY).sort()).toEqual([
      'Daily Prod',
      'Phone',
      'iPad',
    ]);
  });

  it('lets the later write win when the same line is tapped on both devices', () => {
    const [phone, ipad] = twoDevices();
    const onPhone = cycleCheck(phone, 't1:2026-08-21', 0, NOW);
    const onIpad = cycleCheck(ipad, 't1:2026-08-21', 1, LATER);
    const merged = mergeGoals(onPhone, onIpad);
    expect(byId(merged, 't1:2026-08-21')?.checks).toEqual(['empty', 'done']);
  });

  it('keeps a line crossed off on one device off the other, and retires its template', () => {
    const [phone, ipad] = twoDevices();
    const removed = removeGoal(phone, 't1:2026-08-21', TODAY, NOW);
    const merged = mergeGoals(ipad, removed);
    expect(merged.entries).toHaveLength(0);
    expect(merged.tombstones).toEqual({ 't1:2026-08-21': NOW });
    expect(merged.templates[0].retiredAt).toBe(NOW);
    expect(materializeToday(merged, TODAY)).toBe(merged);
  });

  it('lets a write after a removal revive the line, and a removal after a write remove it', () => {
    const [phone, ipad] = twoDevices();
    const removedFirst = removeGoal(phone, 't1:2026-08-21', TODAY, NOW);
    const tappedLater = cycleCheck(ipad, 't1:2026-08-21', 0, LATER);
    expect(mergeGoals(removedFirst, tappedLater).entries).toHaveLength(1);
    expect(mergeGoals(removedFirst, tappedLater).tombstones).toEqual({});

    const tappedFirst = cycleCheck(ipad, 't1:2026-08-21', 0, NOW);
    const removedLater = removeGoal(phone, 't1:2026-08-21', TODAY, LATER);
    expect(mergeGoals(tappedFirst, removedLater).entries).toHaveLength(0);
  });

  it('drops the line a stale device wrote for a template after it was retired', () => {
    const [phone, ipad] = twoDevices();
    const retired = removeGoal(phone, 't1:2026-08-21', TODAY, NOW);
    // The iPad, not yet having heard, writes tomorrow's page from the retired template.
    const tomorrow = ensurePeriod(ipad, 'daily', '2026-08-22', '2026-08-22');
    expect(byId(tomorrow, 't1:2026-08-22')).toBeDefined();

    const merged = mergeGoals(tomorrow, retired);
    expect(merged.entries).toHaveLength(0);
    expect(merged).toEqual(mergeGoals(retired, tomorrow));
  });

  it('keeps a line written on after its template was retired, and every line from before', () => {
    const [phone, ipad] = twoDevices();
    const yesterday = {
      ...ipad,
      entries: [entry({ id: 't1:2026-08-20', templateId: 't1', periodKey: '2026-08-20' })],
    };
    const retired = removeGoal(phone, 't1:2026-08-21', TODAY, NOW);
    const ghostTapped = cycleCheck(
      ensurePeriod(yesterday, 'daily', '2026-08-22', '2026-08-22'),
      't1:2026-08-22',
      0,
      LATER,
    );
    const merged = mergeGoals(retired, ghostTapped);
    expect(merged.entries.map((e) => e.id)).toEqual(['t1:2026-08-20', 't1:2026-08-22']);
  });

  it('keeps a stopped goal stopped, and its line, against a device that has not heard', () => {
    const [phone, ipad] = twoDevices();
    const stopped = stopRepeating(
      cycleCheck(phone, 't1:2026-08-21', 0, NOW),
      't1:2026-08-21',
      TODAY,
      LATER,
    );
    // The iPad still holds the live template and an untouched line, and writes tomorrow's page from them.
    const stale = ensurePeriod(ipad, 'daily', '2026-08-22', '2026-08-22');
    expect(byId(stale, 't1:2026-08-22')).toBeDefined();

    const merged = mergeGoals(stale, stopped);
    expect(merged.entries.map((e) => e.id)).toEqual(['t1:2026-08-21']);
    expect(byId(merged, 't1:2026-08-21')?.checks).toEqual(['done', 'empty']);
    expect(merged.templates[0].retiredAt).toBe(LATER);
    expect(merged).toEqual(mergeGoals(stopped, stale));
    expect(materializeToday(merged, '2026-08-22')).toBe(merged);
  });

  it('keeps the kept line of a stopped goal when a stale device writes on it afterwards', () => {
    const [phone, ipad] = twoDevices();
    const stopped = stopRepeating(phone, 't1:2026-08-21', TODAY, NOW);
    const tappedLater = cycleCheck(ipad, 't1:2026-08-21', 1, LATER);

    const merged = mergeGoals(stopped, tappedLater);
    expect(byId(merged, 't1:2026-08-21')?.checks).toEqual(['empty', 'done']);
    expect(merged.templates[0].retiredAt).toBe(NOW);
    expect(merged).toEqual(mergeGoals(tappedLater, stopped));
  });

  it('keeps a goal stopped when a stale device edits it after the stop', () => {
    const [phone, ipad] = twoDevices();
    const stopped = stopRepeating(phone, 't1:2026-08-21', TODAY, NOW);
    // The iPad, not yet having heard, renames the goal: its live template is the later write.
    const renamed = updateGoal(ipad, 't1:2026-08-21', { title: 'Deep Work' }, TODAY, LATER);
    expect(renamed.templates[0].retiredAt).toBeUndefined();

    const merged = mergeGoals(stopped, renamed);
    expect(merged.templates[0]).toMatchObject({ title: 'Deep Work', retiredAt: NOW });
    expect(titlesOn(merged, TODAY)).toEqual(['Deep Work']);
    expect(merged).toEqual(mergeGoals(renamed, stopped));
    expect(mergeGoals(merged, renamed)).toEqual(merged);
    expect(materializeToday(merged, '2026-08-22')).toBe(merged);
  });

  it('starts a goal once when two devices turn Repeats on for the same line', () => {
    const pad = goals({ entries: [entry()] });
    const onPhone = startRepeating(pad, 'e1', undefined, NOW);
    const onIpad = startRepeating(structuredClone(pad), 'e1', [1, 3], LATER);

    const merged = mergeGoals(onPhone, onIpad);
    expect(merged.templates).toEqual(onIpad.templates);
    expect(merged).toEqual(mergeGoals(onIpad, onPhone));
    expect(titlesOn(materializeToday(merged, '2026-08-24'), '2026-08-24')).toEqual(['One-off']);
  });

  it('writes a started goal once on its page when a stale device writes on the line later', () => {
    const pad = goals({ entries: [entry()] });
    const started = startRepeating(pad, 'e1', undefined, NOW);
    const tappedLater = cycleCheck(structuredClone(pad), 'e1', 0, LATER);

    const merged = mergeGoals(started, tappedLater);
    expect(byId(merged, 'e1')).toEqual(byId(tappedLater, 'e1'));
    expect(merged).toEqual(mergeGoals(tappedLater, started));
    expect(materializeToday(merged, TODAY)).toBe(merged);
    expect(titlesOn(materializeToday(merged, '2026-08-22'), '2026-08-22')).toEqual(['One-off']);

    const AGAIN = '2026-08-21T11:00:00.000Z';
    const relinked = startRepeating(merged, 'e1', [1, 3], AGAIN);
    expect(relinked.templates).toEqual([
      { ...merged.templates[0], weekdays: [1, 3], updatedAt: AGAIN },
    ]);
    expect(byId(relinked, 'e1')?.templateId).toBe(startedTemplateId('e1', 1));
  });

  it('leaves a started goal stopped when another device starts it before hearing of the stop', () => {
    const pad = goals({ entries: [entry()] });
    const stopped = stopRepeating(startRepeating(pad, 'e1', undefined, NOW), 'e1', TODAY, LATER);
    const startedLater = startRepeating(
      structuredClone(pad),
      'e1',
      undefined,
      '2026-08-21T11:00:00.000Z',
    );

    const merged = mergeGoals(stopped, startedLater);
    expect(merged.templates.map((t) => [t.id, t.retiredAt])).toEqual([
      [startedTemplateId('e1', 1), LATER],
    ]);
    expect(merged).toEqual(mergeGoals(startedLater, stopped));
    expect(materializeToday(merged, '2026-08-22')).toBe(merged);

    const again = startRepeating(merged, 'e1', undefined, '2026-08-21T12:00:00.000Z');
    expect(byId(again, 'e1')?.templateId).toBe(startedTemplateId('e1', 2));
  });

  it('keeps the first retirement when both devices retire the same goal', () => {
    const [phone, ipad] = twoDevices();
    const stoppedFirst = stopRepeating(phone, 't1:2026-08-21', TODAY, NOW);
    const removedLater = removeGoal(ipad, 't1:2026-08-21', '2026-08-22', LATER);
    const first = { retiredAt: NOW, retiredOn: TODAY };
    expect(mergeGoals(stoppedFirst, removedLater).templates[0]).toMatchObject(first);
    expect(mergeGoals(removedLater, stoppedFirst).templates[0]).toMatchObject(first);
  });

  it('keeps the earlier retirement when both devices retire the same goal on the same day', () => {
    const [phone, ipad] = twoDevices();
    const stoppedFirst = stopRepeating(phone, 't1:2026-08-21', TODAY, NOW);
    const removedLater = removeGoal(ipad, 't1:2026-08-21', TODAY, LATER);
    const first = { retiredAt: NOW, retiredOn: TODAY };
    expect(mergeGoals(stoppedFirst, removedLater).templates[0]).toMatchObject(first);
    expect(mergeGoals(removedLater, stoppedFirst).templates[0]).toMatchObject(first);
  });

  it('reads a retirement by the day it was made on, not the day its stamp falls on here', () => {
    const [phone, ipad] = twoDevices();
    const eveningOfThe21stWestOfUtc = '2026-08-22T01:00:00.000Z';
    const retired = removeGoal(phone, 't1:2026-08-21', TODAY, eveningOfThe21stWestOfUtc);
    const tomorrow = ensurePeriod(ipad, 'daily', '2026-08-22', '2026-08-22');

    const merged = mergeGoals(tomorrow, retired);
    expect(merged.entries).toHaveLength(0);
    expect(merged).toEqual(mergeGoals(retired, tomorrow));
  });

  it('keeps the line of the day a goal was retired on when its stamp falls on the day before', () => {
    const [, ipad] = twoDevices();
    const morningOfThe21stEastOfUtc = '2026-08-20T22:00:00.000Z';
    const stopped = goals({
      templates: [
        template({
          retiredAt: morningOfThe21stEastOfUtc,
          retiredOn: TODAY,
          updatedAt: morningOfThe21stEastOfUtc,
        }),
      ],
    });

    const merged = mergeGoals(ipad, stopped);
    expect(merged.entries.map((e) => e.id)).toEqual(['t1:2026-08-21']);
    expect(merged).toEqual(mergeGoals(stopped, ipad));
  });

  it('records the day of a retirement made before days were, the earlier where two copies differ', () => {
    const noon = '2026-08-21T12:00:00.000Z';
    const undated = goals({ templates: [template({ retiredAt: noon, updatedAt: noon })] });
    const onThisDevicesCalendar = dayKeyOf(new Date(noon));
    expect(mergeGoals(undated, undated).templates[0].retiredOn).toBe(onThisDevicesCalendar);

    const readAs = (retiredOn: string) =>
      goals({ templates: [template({ retiredAt: noon, retiredOn, updatedAt: noon })] });
    const merged = mergeGoals(readAs('2026-08-22'), readAs(TODAY));
    expect(merged.templates[0].retiredOn).toBe(TODAY);
    expect(merged).toEqual(mergeGoals(readAs(TODAY), readAs('2026-08-22')));
    const earlierThanAnyZoneReadsNoon = '2026-08-19';
    expect(mergeGoals(undated, readAs(earlierThanAnyZoneReadsNoon)).templates[0].retiredOn).toBe(
      earlierThanAnyZoneReadsNoon,
    );
  });

  it('keeps a suggestion declined on either device declined, in one canonical order', () => {
    const [phone, ipad] = twoDevices();
    const onPhone = declineSuggestion(phone, 'b');
    const onIpad = declineSuggestion(ipad, 'a');

    const merged = mergeGoals(onPhone, onIpad);
    expect(merged.declinedSuggestions).toEqual(['a', 'b']);
    expect(merged).toEqual(mergeGoals(onIpad, onPhone));
    expect(mergeGoals(merged, onPhone)).toEqual(merged);
    expect('declinedSuggestions' in mergeGoals(phone, ipad)).toBe(false);
  });

  it('keeps the latest period a suggestion was put off on, whichever device did it', () => {
    const [phone, ipad] = twoDevices();
    const onPhone = putOffSuggestion(putOffSuggestion(phone, 'a', TODAY), 'b', TODAY);
    const onIpad = putOffSuggestion(ipad, 'a', '2026-08-22');

    const merged = mergeGoals(onPhone, onIpad);
    expect(merged.putOffSuggestions).toEqual({ a: '2026-08-22', b: TODAY });
    expect(merged).toEqual(mergeGoals(onIpad, onPhone));
    expect(mergeGoals(merged, onPhone)).toEqual(merged);
    expect('putOffSuggestions' in mergeGoals(phone, ipad)).toBe(false);
  });

  it('carries a line saved for later to the other device, off its page there too', () => {
    const [phone, ipad] = twoDevices().map((device) => ({
      ...device,
      entries: [...device.entries, entry({ id: 'a', title: 'Saved' })],
    }));
    const merged = mergeGoals(ipad, saveForLater(phone, 'a', {}, TODAY, NOW));
    expect(titlesOn(merged, TODAY)).not.toContain('Saved');
    expect(
      suggestionsFor(merged, 'daily', '2026-08-22', '2026-08-22').map(suggestionSourceId),
    ).toContain('a');
  });

  it('carries a line accepted on one device to the other, where it is no longer offered', () => {
    const [phone, ipad] = twoDevices().map((device) => ({
      ...device,
      entries: [...device.entries, entry({ id: 'a', periodKey: '2026-08-20' })],
    }));
    const [suggestion] = suggestionsFor(phone, 'daily', TODAY, TODAY);
    const merged = mergeGoals(ipad, acceptSuggestion(phone, suggestion, TODAY, NOW));

    expect(titlesOn(merged, TODAY)).toEqual(['Daily Prod', 'One-off']);
    expect(suggestionsFor(merged, 'daily', TODAY, TODAY)).toEqual([]);
  });

  it('sees one line where both devices accepted the same suggestion', () => {
    const [phone, ipad] = twoDevices().map((device) => ({
      ...device,
      entries: [...device.entries, entry({ id: 'a', periodKey: '2026-08-20' })],
    }));
    const [suggestion] = suggestionsFor(phone, 'daily', TODAY, TODAY);
    const onPhone = acceptSuggestion(phone, suggestion, TODAY, NOW);
    const onIpad = acceptSuggestion(ipad, suggestion, TODAY, LATER);

    const merged = mergeGoals(onPhone, onIpad);
    expect(titlesOn(merged, TODAY)).toEqual(['Daily Prod', 'One-off']);
    expect(merged).toEqual(mergeGoals(onIpad, onPhone));
  });

  it('is idempotent and canonical, so a device with nothing new pushes nothing', () => {
    const [phone, ipad] = twoDevices();
    const merged = mergeGoals(cycleCheck(phone, 't1:2026-08-21', 0, NOW), ipad);
    expect(mergeGoals(merged, ipad)).toEqual(merged);
    expect(mergeGoals(ipad, merged)).toEqual(merged);
  });

  it("carries a template's weekdays through a merge, the later schedule winning", () => {
    const [phone, ipad] = twoDevices();
    const onPhone = updateGoal(phone, 't1:2026-08-21', { weekdays: [1, 3, 5] }, TODAY, NOW);
    expect(mergeGoals(onPhone, ipad).templates[0].weekdays).toEqual([1, 3, 5]);
    expect(mergeGoals(ipad, onPhone).templates[0].weekdays).toEqual([1, 3, 5]);

    const onIpad = updateGoal(ipad, 't1:2026-08-21', { weekdays: [2, 4] }, TODAY, LATER);
    expect(mergeGoals(onPhone, onIpad).templates[0].weekdays).toEqual([2, 4]);
  });
});

/**
 * How a line came to show more checks than its goal is set to (#101): a write
 * from a copy that had not heard the count changed won its whole row. The
 * count now merges by its own stamp.
 */
describe('the check count a line ends up with', () => {
  const YESTERDAY = '2026-08-20';
  const TOMORROW = '2026-08-22';
  const LAST_NIGHT = '2026-08-20T20:00:00.000Z';
  const EARLIER = '2026-08-21T08:00:00.000Z';
  const YESTERDAY_LINE = `t1:${YESTERDAY}`;
  const TODAY_LINE = `t1:${TODAY}`;

  /** The pad every device starts from: a recurring three-check goal and yesterday's line of it. */
  const shared = () =>
    goals({
      templates: [
        template({
          id: 't1',
          title: 'Deep Work',
          targetCount: 3,
          updatedAt: '2026-08-19T09:00:00.000Z',
        }),
      ],
      entries: [
        entry({
          id: YESTERDAY_LINE,
          templateId: 't1',
          periodKey: YESTERDAY,
          title: 'Deep Work',
          checks: ['empty', 'empty', 'empty'],
        }),
      ],
    });

  const checkCount = (state: Goals, id: string) => byId(state, id)?.checks.length;
  const targetCount = (state: Goals) => state.templates.find((t) => t.id === 't1')?.targetCount;
  /** A merge as a device's store applies it, from either side. */
  const mergedBothWays = (a: Goals, b: Goals) =>
    [mergeGoals(a, b), mergeGoals(b, a)].map((merged) => materializeToday(merged, TODAY));

  describe('when one device changed the count last night and the other has not heard', () => {
    const lowered = () =>
      updateGoal(shared(), YESTERDAY_LINE, { targetCount: 2 }, YESTERDAY, LAST_NIGHT);
    const stale = () => materializeToday(shared(), TODAY);

    it('keeps the lowered count when both wrote today untouched', () => {
      for (const merged of mergedBothWays(materializeToday(lowered(), TODAY), stale())) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });

    it('keeps the lowered count when the stale device tapped a check on its line', () => {
      const tapped = cycleCheck(stale(), TODAY_LINE, 0, NOW);
      for (const merged of mergedBothWays(materializeToday(lowered(), TODAY), tapped)) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });

    it('keeps the lowered count when only the stale device has written today', () => {
      for (const merged of mergedBothWays(lowered(), stale())) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });

    it('keeps the lowered count when only the stale device wrote today, and tapped it', () => {
      const tapped = cycleCheck(stale(), TODAY_LINE, 0, NOW);
      for (const merged of mergedBothWays(lowered(), tapped)) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });

    it('keeps a raised count when both wrote today untouched', () => {
      const raised = updateGoal(
        shared(),
        YESTERDAY_LINE,
        { targetCount: 4 },
        YESTERDAY,
        LAST_NIGHT,
      );
      for (const merged of mergedBothWays(materializeToday(raised, TODAY), stale())) {
        expect(checkCount(merged, TODAY_LINE)).toBe(4);
      }
    });

    it('keeps the lowered count when the stale device renames its line of today', () => {
      const renamed = updateGoal(stale(), TODAY_LINE, { title: 'Deep work' }, TODAY, NOW);
      for (const merged of mergedBothWays(materializeToday(lowered(), TODAY), renamed)) {
        expect(targetCount(merged)).toBe(2);
        expect(checkCount(materializeToday(merged, TOMORROW), `t1:${TOMORROW}`)).toBe(2);
      }
    });
  });

  describe("when one device lowers the count on today's line", () => {
    const lowered = () =>
      updateGoal(materializeToday(shared(), TODAY), TODAY_LINE, { targetCount: 2 }, TODAY, NOW);
    const other = () => materializeToday(shared(), TODAY);

    it("keeps the lowered count over the other device's untouched line", () => {
      for (const merged of mergedBothWays(lowered(), other())) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });

    it('keeps the lowered count over a check the other device tapped before', () => {
      const tappedBefore = cycleCheck(other(), TODAY_LINE, 0, EARLIER);
      for (const merged of mergedBothWays(lowered(), tappedBefore)) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });

    it('keeps the lowered count over a check the other device tapped after, unheard', () => {
      const tappedAfter = cycleCheck(other(), TODAY_LINE, 0, LATER);
      for (const merged of mergedBothWays(lowered(), tappedAfter)) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });
  });

  describe('when a device upgrades from before stamps holding the old count', () => {
    /** Its template sits at a place no seed holds, so the upgrade keeps the id both devices share. */
    const legacy = (): LegacyGoals => ({
      templates: [
        {
          id: 't1',
          cadence: 'daily',
          title: 'Deep Work',
          targetCount: 3,
          sortOrder: 7,
          active: true,
        },
      ],
      entries: [
        {
          id: 'old-today',
          templateId: 't1',
          cadence: 'daily',
          periodKey: TODAY,
          title: 'Deep Work',
          checks: ['empty', 'empty', 'empty'],
          sortOrder: 1,
        },
      ],
    });
    const lowered = () =>
      materializeToday(
        updateGoal(shared(), YESTERDAY_LINE, { targetCount: 2 }, YESTERDAY, LAST_NIGHT),
        TODAY,
      );

    it("keeps the lowered count on the template against the upgraded device's", () => {
      for (const merged of mergedBothWays(lowered(), upgradeLegacyGoals(legacy()))) {
        expect(targetCount(merged)).toBe(2);
        expect(checkCount(materializeToday(merged, TOMORROW), `t1:${TOMORROW}`)).toBe(2);
      }
    });

    it("keeps the lowered count on today's line against the upgraded device's", () => {
      for (const merged of mergedBothWays(lowered(), upgradeLegacyGoals(legacy()))) {
        expect(checkCount(merged, TODAY_LINE)).toBe(2);
      }
    });
  });
});

describe("a check count's own stamp", () => {
  const TOMORROW = '2026-08-22';
  const TODAY_LINE = `t1:${TODAY}`;
  const written = () =>
    materializeToday(goals({ templates: [template({ targetCount: 3 })] }), TODAY);

  it('is set on the line and its template by an edit that changes the count, and by no other', () => {
    const renamed = updateGoal(written(), TODAY_LINE, { title: 'Deep Work' }, TODAY, NOW);
    expect(byId(renamed, TODAY_LINE)?.countAt).toBeUndefined();
    expect(renamed.templates[0].countAt).toBeUndefined();

    const resized = updateGoal(renamed, TODAY_LINE, { targetCount: 2 }, TODAY, LATER);
    expect(byId(resized, TODAY_LINE)?.countAt).toBe(LATER);
    expect(resized.templates[0]).toMatchObject({ targetCount: 2, countAt: LATER });

    const tapped = cycleCheck(resized, TODAY_LINE, 0, '2026-08-21T11:00:00.000Z');
    expect(byId(tapped, TODAY_LINE)?.countAt).toBe(LATER);
  });

  it('goes with the count onto each line the template writes, and onto a template started from a line', () => {
    const resized = updateGoal(written(), TODAY_LINE, { targetCount: 2 }, TODAY, NOW);
    const tomorrow = materializeToday(resized, TOMORROW);
    expect(byId(tomorrow, `t1:${TOMORROW}`)).toMatchObject({
      checks: ['empty', 'empty'],
      countAt: NOW,
      updatedAt: EPOCH,
    });

    const oneOff = updateGoal(goals({ entries: [entry()] }), 'e1', { targetCount: 4 }, TODAY, NOW);
    const started = startRepeating(oneOff, 'e1', undefined, LATER);
    expect(started.templates[0]).toMatchObject({ targetCount: 4, countAt: NOW });
  });

  it("gives today's line its template's count when that was set after the line's own", () => {
    const stale = written();
    const heard = {
      ...stale,
      templates: [template({ targetCount: 2, countAt: NOW, updatedAt: NOW })],
    };

    const today = materializeToday(heard, TODAY);
    expect(byId(today, TODAY_LINE)).toMatchObject({ checks: ['empty', 'empty'], countAt: NOW });
    expect(materializeToday(today, TODAY)).toBe(today);
  });

  it('leaves a past page as it was written, whatever its template counts now', () => {
    const stale = written();
    const heard = {
      ...stale,
      templates: [template({ targetCount: 2, countAt: NOW, updatedAt: NOW })],
    };

    const tomorrow = materializeToday(heard, TOMORROW);
    expect(byId(tomorrow, TODAY_LINE)?.checks).toHaveLength(3);
  });

  it('keeps the marks and labels of the later write under the count set last', () => {
    const labeled = updateGoal(
      written(),
      TODAY_LINE,
      { checkLabels: ['Legs', 'Push', 'Pull'] },
      TODAY,
      '2026-08-21T08:00:00.000Z',
    );
    const lowered = updateGoal(labeled, TODAY_LINE, { targetCount: 2 }, TODAY, NOW);
    const tapped = cycleCheck(cycleCheck(labeled, TODAY_LINE, 0, LATER), TODAY_LINE, 2, LATER);

    const merged = mergeGoals(lowered, tapped);
    expect(byId(merged, TODAY_LINE)).toMatchObject({
      checks: ['done', 'empty'],
      checkLabels: ['Legs', 'Push'],
      countAt: NOW,
      updatedAt: LATER,
    });
    expect(mergeGoals(tapped, lowered)).toEqual(merged);
    expect(mergeGoals(merged, tapped)).toEqual(merged);
  });

  it("fits a renamed template's labels to the count the other copy set since", () => {
    const renamed = template({
      title: 'Renamed',
      targetCount: 3,
      checkLabels: ['a', 'b', 'c'],
      countAt: '2026-08-21T08:00:00.000Z',
      updatedAt: LATER,
    });
    const lowered = template({
      targetCount: 2,
      checkLabels: ['a', 'b'],
      countAt: NOW,
      updatedAt: NOW,
    });

    for (const merged of [
      mergeGoals(goals({ templates: [renamed] }), goals({ templates: [lowered] })),
      mergeGoals(goals({ templates: [lowered] }), goals({ templates: [renamed] })),
    ]) {
      expect(merged.templates[0]).toMatchObject({
        title: 'Renamed',
        targetCount: 2,
        checkLabels: ['a', 'b'],
      });
    }
  });

  it("leaves the later write's own count where neither copy set one since", () => {
    const [phone, ipad] = [written(), written()];
    const merged = mergeGoals(cycleCheck(phone, TODAY_LINE, 0, NOW), ipad);
    expect(byId(merged, TODAY_LINE)?.checks).toEqual(['done', 'empty', 'empty']);
    expect(byId(merged, TODAY_LINE)?.countAt).toBeUndefined();
  });
});
