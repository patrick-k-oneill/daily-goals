import type { DayKey } from '@/lib/dates';
import { EPOCH, LEGACY, type Stamp } from '@/lib/merge';

import type { Goals, LegacyGoals, StarredGoalEntry, StarredGoals } from '../types';
import type { Counted } from './counts';
import { materializedEntryId, seedTemplateId } from './ids';
import { bySortOrder, seedGoals } from './period';

const EPOCH_DAY: DayKey = EPOCH.slice(0, 10);

/**
 * The pad as stored before a count carried its own stamp (store v4, pad file
 * 2 to 6, cloud layout 3 and earlier): each count is credited to its row's
 * last write, the latest it can have been set, so it stands against a copy
 * written earlier and yields to a count set since. An untouched row gains
 * nothing.
 */
export function stampCounts(goals: Goals): Goals {
  const stamped = <T extends Counted & { updatedAt: Stamp }>(row: T): T =>
    row.countAt !== undefined || row.updatedAt === EPOCH ? row : { ...row, countAt: row.updatedAt };
  return {
    ...goals,
    templates: goals.templates.map(stamped),
    entries: goals.entries.map(stamped),
  };
}

/**
 * The pad as persisted before stamps, brought into shape: everything stamped
 * legacy, counts included (ahead of a fresh seed, behind any real write), seed
 * templates and materialized lines given the ids every device shares,
 * retirements marked at the epoch, and its stars retired.
 */
export function upgradeLegacyGoals(legacy: LegacyGoals): Goals {
  const seedIds = new Set(seedGoals().templates.map((t) => t.id));
  const templateIds = new Map(
    legacy.templates.map((t) => {
      const seedId = seedTemplateId(t.cadence, t.sortOrder);
      return [t.id, seedIds.has(seedId) ? seedId : t.id];
    }),
  );

  const templates = legacy.templates.map(({ active, ...t }) => ({
    ...t,
    id: templateIds.get(t.id) ?? t.id,
    updatedAt: LEGACY,
    ...(active ? {} : { retiredAt: EPOCH, retiredOn: EPOCH_DAY }),
  }));
  const entries = legacy.entries.map((e) => {
    if (!e.templateId) return { ...e, updatedAt: LEGACY };
    const templateId = templateIds.get(e.templateId) ?? e.templateId;
    return {
      ...e,
      id: materializedEntryId(templateId, e.periodKey),
      templateId,
      updatedAt: LEGACY,
    };
  });
  return stampCounts(retireStars({ templates, entries, tombstones: {} }));
}

/**
 * The pad as persisted while the star ranked a line first in its section:
 * each period's lines renumbered 1… in that order, starred first, so the
 * stored sortOrder alone keeps what was visible. Stamps are untouched.
 */
export function retireStars(goals: StarredGoals): Goals {
  const byPeriod = new Map<string, StarredGoalEntry[]>();
  for (const e of goals.entries) {
    byPeriod.set(e.periodKey, [...(byPeriod.get(e.periodKey) ?? []), e]);
  }
  const sortOrders = new Map<string, number>();
  for (const lines of byPeriod.values()) {
    lines.sort(byStarredOrder).forEach((e, i) => sortOrders.set(e.id, i + 1));
  }
  return {
    ...goals,
    entries: goals.entries.map(({ starred: _starred, ...e }) => ({
      ...e,
      sortOrder: sortOrders.get(e.id) ?? e.sortOrder,
    })),
  };
}

/** How a section read while the star was drawn: starred lines first, then stored order. */
function byStarredOrder(a: StarredGoalEntry, b: StarredGoalEntry): number {
  if (Boolean(a.starred) !== Boolean(b.starred)) return a.starred ? -1 : 1;
  return bySortOrder(a, b);
}
