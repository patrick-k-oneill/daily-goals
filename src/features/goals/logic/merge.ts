import { dayKeyOf, type DayKey } from '@/lib/dates';
import { EPOCH, mergeKeyed, type KeyOf, type Stamp } from '@/lib/merge';

import type { GoalEntry, GoalTemplate, Goals } from '../types';
import { fitCheckLabels } from './checks';
import { isCountedLater, isEarlier, recounted, type Counted } from './counts';
import { isPaused, periodKeyFor } from './period';

const byId: KeyOf<GoalTemplate | GoalEntry> = { key: (x) => x.id, stamp: (x) => x.updatedAt };

/**
 * Reconcile two copies of the goals, item by item (ADR 0005): templates and
 * entries each by id, the later write winning, crossed-off lines staying off.
 * A check count merges by its own stamp, whichever write is later, so a tap or
 * a rename from a copy that had not heard the count changed keeps its marks
 * and its title and loses only the old count. A template retired on either
 * copy stays retired from its first retirement, the moment and the day it fell
 * on, whichever write is later (ADR 0008). A line a stale device wrote for a
 * template after it was retired is dropped. A pause and an unpause each merge
 * by their own stamps, the later of the two deciding; the line the goal was
 * paused on stays off its page whatever was tapped on it, the line it was
 * unpaused on is back on its page, and an untouched line a stale device wrote
 * for a period the goal was paused through is dropped. A
 * suggestion declined on either device stays declined, and one put off on
 * both waits out the later period.
 */
export function mergeGoals(local: Goals, remote: Goals): Goals {
  const allTemplates = [...local.templates, ...remote.templates];
  const retired = firstRetirements(allTemplates);
  const pauses = latestMarks(allTemplates, pauseOf);
  const unpauses = latestMarks(allTemplates, unpauseOf);
  const templateCopies = [byIdOf(local.templates), byIdOf(remote.templates)];
  const templates = mergeKeyed(
    { items: local.templates, tombstones: {} },
    { items: remote.templates, tombstones: {} },
    byId,
  ).items.map((merged) => {
    const counted = latestCounted(merged, templateCopies);
    const t = counted ? recountedTemplate(merged, counted.targetCount, counted.countAt) : merged;
    const paused = withPauses(t, pauses.get(t.id), unpauses.get(t.id));
    const first = retired.get(t.id);
    if (first?.at === paused.retiredAt && first?.on === paused.retiredOn) return paused;
    return { ...paused, retiredAt: first?.at, retiredOn: first?.on };
  });
  const pausedThrough = new Map(templates.map((t) => [t.id, pausedPeriods(t)]));
  const pausedOn = new Map(templates.filter(isPaused).map((t) => [t.id, pauseOf(t)?.period]));
  const unpausedOn = new Map(
    templates.filter((t) => !isPaused(t)).map((t) => [t.id, unpauseOf(t)?.period]),
  );
  const entryCopies = [byIdOf(local.entries), byIdOf(remote.entries)];
  const entries = mergeKeyed(
    { items: local.entries, tombstones: local.tombstones },
    { items: remote.entries, tombstones: remote.tombstones },
    byId,
  );
  const declinedSuggestions = [
    ...new Set([...(local.declinedSuggestions ?? []), ...(remote.declinedSuggestions ?? [])]),
  ].sort();
  const putOffSuggestions = latestPutOff(local.putOffSuggestions, remote.putOffSuggestions);
  return {
    templates,
    entries: entries.items
      .filter((e) => !isGhost(e, retired) && !isPausedGhost(e, pausedThrough))
      .map((merged) => {
        const counted = latestCounted(merged, entryCopies);
        const e = counted ? recounted(merged, counted.checks.length, counted.countAt) : merged;
        if (!e.templateId) return e;
        if (pausedOn.get(e.templateId) === e.periodKey) return withPausedLine(e, true);
        if (unpausedOn.get(e.templateId) === e.periodKey) return withPausedLine(e, false);
        return e;
      }),
    tombstones: entries.tombstones,
    ...(declinedSuggestions.length > 0 ? { declinedSuggestions } : {}),
    ...(Object.keys(putOffSuggestions).length > 0 ? { putOffSuggestions } : {}),
  };
}

function withPausedLine(entry: GoalEntry, isPausedLine: boolean): GoalEntry {
  if (Boolean(entry.isPaused) === isPausedLine) return entry;
  const { isPaused: _paused, ...line } = entry;
  return isPausedLine ? { ...line, isPaused: true } : line;
}

function latestPutOff(
  local: Goals['putOffSuggestions'] = {},
  remote: Goals['putOffSuggestions'] = {},
): Record<string, string> {
  const latest = { ...local };
  for (const [sourceId, periodKey] of Object.entries(remote)) {
    if (!(latest[sourceId] >= periodKey)) latest[sourceId] = periodKey;
  }
  return latest;
}

/** A template's retirement: the moment, and the day that moment fell on where it was made. */
interface Retirement {
  at: Stamp;
  on: DayKey;
}

/**
 * An untouched materialized line on a period that began after its template
 * was retired: a stale device wrote it before it heard. Every device drops it
 * the same way, so it needs no tombstone. The period is read from the
 * retirement's recorded day, never from this device's time zone.
 */
function isGhost(entry: GoalEntry, retired: Map<string, Retirement>): boolean {
  if (!entry.templateId || entry.updatedAt !== EPOCH) return false;
  const retirement = retired.get(entry.templateId);
  if (retirement === undefined) return false;
  return periodKeyFor(entry.cadence, retirement.on) < entry.periodKey;
}

interface Mark {
  at: Stamp;
  period: string;
}

function pauseOf(template: GoalTemplate): Mark | undefined {
  return markOf(template, template.pausedAt, template.pausedIn);
}

function unpauseOf(template: GoalTemplate): Mark | undefined {
  return markOf(template, template.unpausedAt, template.unpausedIn);
}

function markOf(
  template: GoalTemplate,
  at: Stamp | undefined,
  periodKey: string | undefined,
): Mark | undefined {
  if (at === undefined) return undefined;
  return { at, period: periodKey ?? periodKeyFor(template.cadence, dayKeyOf(new Date(at))) };
}

function latestMarks(
  templates: GoalTemplate[],
  markOfTemplate: (template: GoalTemplate) => Mark | undefined,
): Map<string, Mark> {
  const latest = new Map<string, Mark>();
  for (const template of templates) {
    const made = markOfTemplate(template);
    const known = latest.get(template.id);
    if (
      made &&
      (!known ||
        isEarlier(known.at, made.at) ||
        (known.at === made.at && known.period < made.period))
    ) {
      latest.set(template.id, made);
    }
  }
  return latest;
}

function withPauses(
  template: GoalTemplate,
  pause: Mark | undefined,
  unpause: Mark | undefined,
): GoalTemplate {
  const { pausedAt, pausedIn, unpausedAt, unpausedIn, ...rest } = template;
  if (
    pausedAt === pause?.at &&
    pausedIn === pause?.period &&
    unpausedAt === unpause?.at &&
    unpausedIn === unpause?.period
  ) {
    return template;
  }
  return {
    ...rest,
    ...(pause ? { pausedAt: pause.at, pausedIn: pause.period } : {}),
    ...(unpause ? { unpausedAt: unpause.at, unpausedIn: unpause.period } : {}),
  };
}

interface PausedPeriods {
  after: string;
  before?: string;
}

function pausedPeriods(template: GoalTemplate): PausedPeriods | undefined {
  const pause = pauseOf(template);
  if (!pause) return undefined;
  if (isPaused(template)) return { after: pause.period };
  const unpause = unpauseOf(template);
  return unpause && { after: pause.period, before: unpause.period };
}

function isPausedGhost(
  entry: GoalEntry,
  pausedThrough: Map<string, PausedPeriods | undefined>,
): boolean {
  if (!entry.templateId || entry.updatedAt !== EPOCH) return false;
  const paused = pausedThrough.get(entry.templateId);
  if (paused === undefined) return false;
  return (
    entry.periodKey > paused.after &&
    (paused.before === undefined || entry.periodKey < paused.before)
  );
}

/** How each template was first retired, on any of the copies given. */
function firstRetirements(templates: GoalTemplate[]): Map<string, Retirement> {
  const first = new Map<string, Retirement>();
  for (const template of templates) {
    const retirement = retirementOf(template);
    if (retirement === undefined) continue;
    const known = first.get(template.id);
    first.set(template.id, known ? earlierRetirement(known, retirement) : retirement);
  }
  return first;
}

/**
 * A retirement from before its day was recorded reads it off this device's
 * calendar. Devices in different zones may read different days; the merge
 * settles on the earlier, and the day is stored from then on.
 */
function retirementOf({ retiredAt, retiredOn }: GoalTemplate): Retirement | undefined {
  if (retiredAt === undefined) return undefined;
  return { at: retiredAt, on: retiredOn ?? dayKeyOf(new Date(retiredAt)) };
}

function earlierRetirement(a: Retirement, b: Retirement): Retirement {
  if (a.at !== b.at) return isEarlier(a.at, b.at) ? a : b;
  return a.on <= b.on ? a : b;
}

function byIdOf<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

/** The copy of a merged row whose count was set after the merged row's own, when one was. */
function latestCounted<T extends Counted & { id: string }>(
  merged: T,
  copies: Map<string, T>[],
): T | undefined {
  let latest: T | undefined;
  for (const copy of copies.map((rows) => rows.get(merged.id))) {
    if (copy && isCountedLater(copy, latest ?? merged)) latest = copy;
  }
  return latest;
}

function recountedTemplate(
  template: GoalTemplate,
  targetCount: number,
  countAt: Stamp | undefined,
): GoalTemplate {
  return {
    ...template,
    targetCount,
    countAt,
    checkLabels: fitCheckLabels(template.checkLabels, targetCount),
  };
}
