import { EPOCH, LEGACY } from '@/lib/merge';

import {
  entriesForPeriod,
  materializeToday,
  mergeGoals,
  retireStars,
  seedGoals,
  stampCounts,
  updateGoal,
  upgradeLegacyGoals,
} from '.';
import type { LegacyGoals, StarredGoals } from '../types';
import {
  byId,
  entry,
  goals,
  LATER,
  NOW,
  starredEntry,
  template,
  titlesOn,
  TODAY,
} from './test-fixtures';

describe('stampCounts', () => {
  it("credits each written row's count to that write, and leaves untouched and stamped rows alone", () => {
    const start = goals({
      templates: [
        template({ id: 'written', updatedAt: NOW }),
        template({ id: 'untouched' }),
        template({ id: 'stamped', countAt: NOW, updatedAt: LATER }),
      ],
      entries: [entry({ id: 'written', updatedAt: LATER }), entry({ id: 'untouched' })],
    });

    const stamped = stampCounts(start);
    expect(stamped.templates.map((t) => t.countAt)).toEqual([NOW, undefined, NOW]);
    expect(stamped.entries.map((e) => e.countAt)).toEqual([LATER, undefined]);
    expect(stamped.templates[1]).toBe(start.templates[1]);
    expect(stampCounts(stamped)).toEqual(stamped);
  });

  it('lets a count set before the upgrade stand against a later write that never touched it', () => {
    const LAST_NIGHT = '2026-08-20T20:00:00.000Z';
    const line = (count: number, updatedAt: string) =>
      entry({
        id: 't1:2026-08-20',
        templateId: 't1',
        periodKey: '2026-08-20',
        checks: Array.from({ length: count }, () => 'empty' as const),
        updatedAt,
      });
    const lowered = stampCounts(
      goals({
        templates: [template({ targetCount: 2, updatedAt: LAST_NIGHT })],
        entries: [line(2, LAST_NIGHT)],
      }),
    );
    const stale = stampCounts(
      goals({
        templates: [template({ targetCount: 3, updatedAt: '2026-08-19T09:00:00.000Z' })],
        entries: [line(3, '2026-08-19T09:00:00.000Z')],
      }),
    );

    const renamed = updateGoal(stale, 't1:2026-08-20', { title: 'Deep Work' }, TODAY, NOW);
    const merged = mergeGoals(lowered, renamed);
    expect(merged.templates[0]).toMatchObject({ title: 'Deep Work', targetCount: 2 });
    expect(byId(merged, 't1:2026-08-20')).toMatchObject({ title: 'Deep Work' });
    expect(byId(merged, 't1:2026-08-20')?.checks).toHaveLength(2);
  });
});

describe('upgradeLegacyGoals', () => {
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
        title: 'Deep Work',
        targetCount: 8,
        active: false,
        sortOrder: 2,
      },
      { id: 'r3', cadence: 'weekly', title: 'Fitness', targetCount: 7, active: true, sortOrder: 2 },
      { id: 'r4', cadence: 'daily', title: 'Read', targetCount: 1, active: true, sortOrder: 3 },
    ],
    entries: [
      {
        id: 'x1',
        templateId: 'r1',
        cadence: 'daily',
        periodKey: TODAY,
        title: 'Recurring Dailies',
        checks: ['done'],
        sortOrder: 1,
      },
      {
        id: 'x2',
        templateId: 'r4',
        cadence: 'daily',
        periodKey: TODAY,
        title: 'Read',
        checks: ['empty'],
        sortOrder: 3,
      },
      {
        id: 'x3',
        cadence: 'daily',
        periodKey: TODAY,
        title: 'One-off',
        checks: ['empty'],
        starred: true,
        sortOrder: 4,
      },
    ],
  };

  it('retires the star it drew, keeping the starred line first by its sortOrder', () => {
    const upgraded = upgradeLegacyGoals(legacy);
    expect(upgraded.entries.map((e) => [e.id, e.sortOrder])).toEqual([
      ['seed:daily:1:2026-08-21', 2],
      ['r4:2026-08-21', 3],
      ['x3', 1],
    ]);
    expect(upgraded.entries.some((e) => 'starred' in e)).toBe(false);
  });

  it('gives seed templates and materialized lines the ids every device shares', () => {
    const upgraded = upgradeLegacyGoals(legacy);
    expect(upgraded.templates.map((t) => t.id)).toEqual([
      'seed:daily:1',
      'seed:daily:2',
      'seed:weekly:2',
      'r4',
    ]);
    expect(upgraded.entries.map((e) => [e.id, e.templateId])).toEqual([
      ['seed:daily:1:2026-08-21', 'seed:daily:1'],
      ['r4:2026-08-21', 'r4'],
      ['x3', undefined],
    ]);
  });

  it('stamps everything legacy and marks retirements at the epoch', () => {
    const upgraded = upgradeLegacyGoals(legacy);
    expect(upgraded.templates.every((t) => t.updatedAt === LEGACY)).toBe(true);
    expect(upgraded.entries.every((e) => e.updatedAt === LEGACY)).toBe(true);
    expect(upgraded.templates.map((t) => [t.retiredAt, t.retiredOn])).toEqual([
      [undefined, undefined],
      [EPOCH, '1970-01-01'],
      [undefined, undefined],
      [undefined, undefined],
    ]);
    expect(JSON.stringify(upgraded)).not.toContain('active');
    expect(upgraded.tombstones).toEqual({});
  });

  it('keeps the upgraded pad ahead of a fresh seed, so a new device adopts it', () => {
    const upgraded = upgradeLegacyGoals(legacy);
    const fresh = materializeToday(seedGoals(), TODAY);
    const merged = mergeGoals(fresh, upgraded);
    expect(merged.templates.find((t) => t.id === 'seed:daily:2')).toMatchObject({
      title: 'Deep Work',
      retiredAt: EPOCH,
    });
    expect(titlesOn(merged, TODAY)).toEqual(['One-off', 'Recurring Dailies', 'Read']);
  });

  it('loses every shared line to a write another device made before the upgrade', () => {
    const upgraded = upgradeLegacyGoals(legacy);
    const phone = goals({
      templates: [
        { ...upgraded.templates[0], title: 'Recurring Dailies, renamed', updatedAt: NOW },
      ],
      entries: [{ ...upgraded.entries[0], checks: ['missed'], updatedAt: NOW }],
      tombstones: { 'r4:2026-08-21': NOW },
    });
    const merged = mergeGoals(upgraded, phone);
    expect(merged.templates).toHaveLength(4);
    expect(merged.templates.find((t) => t.id === 'seed:daily:1')).toMatchObject({
      title: 'Recurring Dailies, renamed',
    });
    expect(byId(merged, 'seed:daily:1:2026-08-21')?.checks).toEqual(['missed']);
    expect(byId(merged, 'r4:2026-08-21')).toBeUndefined();
    expect(mergeGoals(phone, upgraded)).toEqual(merged);
  });
});

describe('retireStars', () => {
  it('renumbers each period in its starred-first order and drops the star', () => {
    const starred: StarredGoals = goals({
      entries: [
        starredEntry({ id: 'a', sortOrder: 1 }),
        starredEntry({ id: 'b', sortOrder: 2, starred: true }),
        starredEntry({ id: 'c', sortOrder: 3, starred: false }),
        starredEntry({ id: 'd', periodKey: '2026-08-22', sortOrder: 5 }),
        starredEntry({ id: 'e', periodKey: '2026-08-22', sortOrder: 4, starred: true }),
      ],
    });
    const state = retireStars(starred);
    expect(entriesForPeriod(state.entries, TODAY).map((e) => e.id)).toEqual(['b', 'a', 'c']);
    expect(entriesForPeriod(state.entries, '2026-08-22').map((e) => e.id)).toEqual(['e', 'd']);
    expect(state.entries.map((e) => e.sortOrder)).toEqual([2, 1, 3, 2, 1]);
    expect(state.entries.some((e) => 'starred' in e)).toBe(false);
  });

  it('leaves stamps, templates and tombstones as they were', () => {
    const start: StarredGoals = goals({
      templates: [template()],
      entries: [starredEntry({ starred: true, updatedAt: NOW })],
      tombstones: { gone: NOW },
    });
    const state = retireStars(start);
    expect(state.templates).toBe(start.templates);
    expect(state.tombstones).toBe(start.tombstones);
    expect(state.entries[0]).toEqual({ ...entry(), updatedAt: NOW });
  });
});
