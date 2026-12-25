import { EPOCH } from '@/lib/merge';

import {
  cycleCheck,
  entriesForPeriod,
  materializedEntryId,
  materializeToday,
  mergeGoals,
  moveEntry,
  removeGoal,
} from '.';
import type { GoalEntry } from '../types';
import { byId, entry, goals, LATER, NOW, template, titlesOn, TODAY } from './test-fixtures';

describe('moveEntry', () => {
  const YESTERDAY = '2026-08-20';
  const TOMORROW = '2026-08-22';

  /** One-off lines on a page, placed 1… in the order given; each line's id is its title. */
  function page(titles: string[], periodKey = TODAY): GoalEntry[] {
    return titles.map((title, i) => entry({ id: title, title, periodKey, sortOrder: i + 1 }));
  }

  /** A template and its line on today's page, each at its own place. */
  function recurring(title: string, linePlace: number, templatePlace = linePlace) {
    const id = title.toLowerCase();
    return {
      template: template({ id, title, targetCount: 1, sortOrder: templatePlace }),
      line: entry({
        id: materializedEntryId(id, TODAY),
        templateId: id,
        title,
        sortOrder: linePlace,
      }),
    };
  }

  it('moves a line up its section', () => {
    const start = goals({ entries: page(['Read', 'Walk', 'Write']) });
    expect(titlesOn(moveEntry(start, 'Write', 0, TODAY, NOW), TODAY)).toEqual([
      'Write',
      'Read',
      'Walk',
    ]);
    expect(titlesOn(moveEntry(start, 'Write', 1, TODAY, NOW), TODAY)).toEqual([
      'Read',
      'Write',
      'Walk',
    ]);
  });

  it('moves a line down its section', () => {
    const start = goals({ entries: page(['Read', 'Walk', 'Write']) });
    expect(titlesOn(moveEntry(start, 'Read', 1, TODAY, NOW), TODAY)).toEqual([
      'Walk',
      'Read',
      'Write',
    ]);
    expect(titlesOn(moveEntry(start, 'Read', 2, TODAY, NOW), TODAY)).toEqual([
      'Walk',
      'Write',
      'Read',
    ]);
  });

  it('writes the moved line alone, at a place between its new neighbors', () => {
    const start = goals({ entries: page(['Read', 'Walk', 'Write', 'Call']) });
    const moved = moveEntry(start, 'Call', 1, TODAY, NOW);
    expect(moved.entries.slice(0, 3)).toEqual(start.entries.slice(0, 3));
    expect(byId(moved, 'Read')).toBe(start.entries[0]);
    expect(byId(moved, 'Call')).toMatchObject({ sortOrder: 1.5, updatedAt: NOW });
  });

  it('keeps finding room as lines are moved into the same gap again and again', () => {
    let state = goals({ entries: page(['Read', 'Walk', 'Write', 'Call']) });
    for (let i = 0; i < 80; i += 1) {
      state = moveEntry(state, i % 2 ? 'Write' : 'Call', 1, TODAY, NOW);
    }
    expect(titlesOn(state, TODAY)).toEqual(['Read', 'Write', 'Call', 'Walk']);
    expect(byId(state, 'Read')?.updatedAt).toBe(EPOCH);
  });

  it('renumbers the section 1… when the neighbors share a place', () => {
    const [read, walk, write] = page(['Read', 'Walk', 'Write']);
    const start = goals({ entries: [read, { ...walk, sortOrder: 1 }, write] });
    const moved = moveEntry(start, 'Write', 1, TODAY, NOW);
    expect(entriesForPeriod(moved.entries, TODAY).map((e) => [e.title, e.sortOrder])).toEqual([
      ['Read', 1],
      ['Write', 2],
      ['Walk', 3],
    ]);
    expect(byId(moved, 'Walk')?.updatedAt).toBe(NOW);
  });

  it('settles a line dropped past either end on that end', () => {
    const start = goals({ entries: page(['Read', 'Walk', 'Write']) });
    expect(titlesOn(moveEntry(start, 'Read', 99, TODAY, NOW), TODAY)).toEqual([
      'Walk',
      'Write',
      'Read',
    ]);
    expect(titlesOn(moveEntry(start, 'Write', -5, TODAY, NOW), TODAY)).toEqual([
      'Write',
      'Read',
      'Walk',
    ]);
  });

  it('writes nothing for a line dropped where it was, or one not on the pad', () => {
    const start = goals({ entries: page(['Read', 'Walk']) });
    expect(moveEntry(start, 'Walk', 1, TODAY, NOW)).toBe(start);
    expect(moveEntry(start, 'Walk', 7, TODAY, NOW)).toBe(start);
    expect(moveEntry(start, 'nope', 0, TODAY, NOW)).toBe(start);
  });

  it('leaves every other period as it was', () => {
    const earlier = page(['Read', 'Walk'], YESTERDAY).map((e) => ({ ...e, id: `y:${e.id}` }));
    const start = goals({ entries: [...earlier, ...page(['Read', 'Walk'])] });
    const moved = moveEntry(start, 'Walk', 0, TODAY, NOW);
    expect(moved.entries.slice(0, 2)).toEqual(earlier);
    expect(titlesOn(moved, YESTERDAY)).toEqual(['Read', 'Walk']);
  });

  it('carries the move forward: the next period materializes the way this one was left', () => {
    const read = recurring('Read', 1);
    const walk = recurring('Walk', 2);
    const write = recurring('Write', 3);
    const start = goals({
      templates: [read.template, walk.template, write.template],
      entries: [read.line, walk.line, write.line],
    });

    const toTop = moveEntry(start, write.line.id, 0, TODAY, NOW);
    expect(titlesOn(materializeToday(toTop, TOMORROW), TOMORROW)).toEqual([
      'Write',
      'Read',
      'Walk',
    ]);
    const toMiddle = moveEntry(start, read.line.id, 1, TODAY, NOW);
    expect(titlesOn(materializeToday(toMiddle, TOMORROW), TOMORROW)).toEqual([
      'Walk',
      'Read',
      'Write',
    ]);
    expect(toMiddle.templates.slice(1)).toEqual(start.templates.slice(1));
    expect(toMiddle.templates[0]).toMatchObject({ sortOrder: 2.5, updatedAt: NOW });
  });

  it("places the template among the recurring lines' templates, past any one-off between them", () => {
    const read = recurring('Read', 1);
    const walk = recurring('Walk', 3);
    const call = entry({ id: 'Call', title: 'Call', sortOrder: 2 });
    const start = goals({
      templates: [read.template, walk.template],
      entries: [read.line, call, walk.line],
    });

    const moved = moveEntry(start, read.line.id, 2, TODAY, NOW);
    expect(titlesOn(moved, TODAY)).toEqual(['Call', 'Walk', 'Read']);
    expect(titlesOn(materializeToday(moved, TOMORROW), TOMORROW)).toEqual(['Walk', 'Read']);
  });

  it('writes no template when the recurring lines keep their order among themselves', () => {
    const read = recurring('Read', 1);
    const walk = recurring('Walk', 3);
    const call = entry({ id: 'Call', title: 'Call', sortOrder: 2 });
    const start = goals({
      templates: [read.template, walk.template],
      entries: [read.line, call, walk.line],
    });

    expect(moveEntry(start, 'Call', 0, TODAY, NOW).templates).toBe(start.templates);
    expect(moveEntry(start, walk.line.id, 1, TODAY, NOW).templates).toBe(start.templates);
  });

  it("renumbers the page's templates when their places no longer follow the page", () => {
    // A page whose order differs from its templates', as a retired star left it.
    const write = recurring('Write', 1, 3);
    const read = recurring('Read', 2, 1);
    const walk = recurring('Walk', 3, 2);
    const start = goals({
      templates: [read.template, walk.template, write.template],
      entries: [write.line, read.line, walk.line],
    });

    const moved = moveEntry(start, walk.line.id, 1, TODAY, NOW);
    expect(titlesOn(moved, TODAY)).toEqual(['Write', 'Walk', 'Read']);
    expect(titlesOn(materializeToday(moved, TOMORROW), TOMORROW)).toEqual([
      'Write',
      'Walk',
      'Read',
    ]);
  });

  it("carries a week's order into the next week", () => {
    const fitness = template({ id: 'fitness', cadence: 'weekly', title: 'Fitness', sortOrder: 1 });
    const prod = template({ id: 'prod', cadence: 'weekly', title: 'Weekly Prod', sortOrder: 2 });
    const start = materializeToday(goals({ templates: [fitness, prod] }), TODAY);

    const moved = moveEntry(start, 'prod:2026-W34', 0, TODAY, NOW);
    const nextWeek = materializeToday(moved, '2026-08-24');
    expect(titlesOn(nextWeek, '2026-W35')).toEqual(['Weekly Prod', 'Fitness']);
  });

  it("keeps a past page's order to itself", () => {
    const read = recurring('Read', 1);
    const walk = recurring('Walk', 2);
    const start = goals({
      templates: [read.template, walk.template],
      entries: [read.line, walk.line],
    });

    const moved = moveEntry(start, walk.line.id, 0, TOMORROW, NOW);
    expect(titlesOn(moved, TODAY)).toEqual(['Walk', 'Read']);
    expect(moved.templates).toBe(start.templates);
  });

  it('never writes a retired template, nor places another against it', () => {
    const read = recurring('Read', 1);
    const walk = recurring('Walk', 2);
    const write = recurring('Write', 3);
    const retired = { ...walk.template, retiredAt: NOW, updatedAt: NOW };
    const start = goals({
      templates: [read.template, retired, write.template],
      entries: [read.line, walk.line, write.line],
    });

    expect(moveEntry(start, walk.line.id, 0, TODAY, LATER).templates).toBe(start.templates);
    const moved = moveEntry(start, write.line.id, 0, TODAY, LATER);
    expect(moved.templates[1]).toBe(retired);
    expect(titlesOn(materializeToday(moved, TOMORROW), TOMORROW)).toEqual(['Write', 'Read']);
  });

  it('reaches another device through a merge, keeping what that device wrote on the lines it passed', () => {
    const phone = goals({ entries: page(['Read', 'Walk', 'Write']) });
    const ipad = cycleCheck(structuredClone(phone), 'Read', 0, NOW);

    const moved = moveEntry(phone, 'Write', 0, TODAY, LATER);
    const merged = mergeGoals(moved, ipad);
    expect(titlesOn(merged, TODAY)).toEqual(['Write', 'Read', 'Walk']);
    expect(byId(merged, 'Read')?.checks).toEqual(['done']);
    expect(mergeGoals(ipad, moved)).toEqual(merged);
  });

  it('leaves a retirement it has not heard of standing: the lines it passed stay untouched', () => {
    const read = template({ id: 'read', title: 'Read', targetCount: 1, sortOrder: 1 });
    const walk = template({ id: 'walk', title: 'Walk', targetCount: 1, sortOrder: 2 });
    const phone = materializeToday(goals({ templates: [read, walk] }), TODAY);
    const retired = removeGoal(phone, 'read:2026-08-21', TODAY, NOW);
    // The iPad, not yet having heard, writes tomorrow's page and moves Walk above Read's line.
    const ipad = materializeToday(structuredClone(phone), TOMORROW);
    const moved = moveEntry(ipad, 'walk:2026-08-22', 0, TOMORROW, '2026-08-22T09:00:00.000Z');

    const merged = mergeGoals(moved, retired);
    expect(titlesOn(merged, TOMORROW)).toEqual(['Walk']);
    expect(merged.templates.find((t) => t.id === 'read')?.retiredAt).toBe(NOW);
    expect(mergeGoals(retired, moved)).toEqual(merged);
  });
});
