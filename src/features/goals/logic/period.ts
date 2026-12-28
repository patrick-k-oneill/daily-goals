import { addDays, formatDayWithWeekday, weekKeyOf, yearKeyOf, type DayKey } from '@/lib/dates';
import { EPOCH, type Stamp } from '@/lib/merge';

import { CADENCES, type Cadence, type GoalEntry, type GoalTemplate, type Goals } from '../types';
import { emptyChecks, EVERY_WEEKDAY, repeatsOn } from './checks';
import type { GoalDraft } from './edit';
import { isCountedLater, isEarlier, recounted } from './counts';
import { carriedEntryId, materializedEntryId, seedTemplateId, startedFrom } from './ids';

export function periodKeyFor(cadence: Cadence, day: DayKey): string {
  switch (cadence) {
    case 'daily':
      return day;
    case 'weekly':
      return weekKeyOf(day);
    case 'annual':
      return yearKeyOf(day);
  }
}

/** The lines on one period's section, in their stored order. */
export function entriesForPeriod(entries: GoalEntry[], periodKey: string): GoalEntry[] {
  return entries.filter((e) => e.periodKey === periodKey && isOnPage(e)).sort(bySortOrder);
}

export function isOnPage(entry: GoalEntry): boolean {
  return !entry.isSavedForLater && !entry.isPaused;
}

export function isPaused(template: Pick<GoalTemplate, 'pausedAt' | 'unpausedAt'>): boolean {
  const { pausedAt, unpausedAt } = template;
  return pausedAt !== undefined && (unpausedAt === undefined || isEarlier(unpausedAt, pausedAt));
}

/** The recurring goals from the legal pad, as first-run defaults; the same ids on every device. */
export function seedGoals(): Goals {
  const seed = (
    cadence: Cadence,
    title: string,
    targetCount: number,
    sortOrder: number,
    checkLabels?: string[],
  ): GoalTemplate => ({
    id: seedTemplateId(cadence, sortOrder),
    cadence,
    title,
    targetCount,
    checkLabels,
    sortOrder,
    updatedAt: EPOCH,
  });

  return {
    templates: [
      seed('daily', 'Recurring Dailies', 1, 1),
      seed('daily', 'Daily Prod', 8, 2),
      seed('weekly', 'Recurring Dailies', 7, 1),
      seed('weekly', 'Fitness', 7, 2, ['Legs', 'Push', 'Pull', 'Legs', 'Push', 'Pull', 'Core']),
      seed('weekly', 'Weekly Prod', 6, 3),
    ],
    entries: [],
    tombstones: {},
  };
}

/**
 * Materialize active templates onto a period's section — but only the period
 * containing `today`: a past page renders exactly what was written on it, like
 * paper. A daily template is written only on the weekdays it names. A line
 * crossed off stays off. A line already written takes its template's check
 * count when that count was set after the line's own: a device that had not
 * heard wrote it. Idempotent; returns the same `goals` when nothing is missing.
 */
export function ensurePeriod(
  goals: Goals,
  cadence: Cadence,
  periodKey: string,
  today: DayKey,
): Goals {
  if (periodKeyFor(cadence, today) !== periodKey) return goals;

  const instantiated = new Set<string>();
  const written = new Set<string>();
  for (const e of goals.entries) {
    if (e.periodKey !== periodKey) continue;
    written.add(e.id);
    if (e.templateId) instantiated.add(e.templateId);
  }

  const live = new Map<string, GoalTemplate>();
  const additions: GoalEntry[] = [];
  for (const t of goals.templates) {
    if (t.retiredAt || isPaused(t) || t.cadence !== cadence) continue;
    live.set(t.id, t);
    if (instantiated.has(t.id)) continue;
    if (isWrittenFromSource(t, periodKey, written)) continue;
    if (!repeatsOn(t, periodKey)) continue;
    if (materializedEntryId(t.id, periodKey) in goals.tombstones) continue;
    additions.push(materializedEntry(t, periodKey, EPOCH));
  }

  let isRecounted = false;
  const entries = goals.entries.map((e) => {
    const template = e.periodKey === periodKey ? live.get(e.templateId ?? '') : undefined;
    if (!template || !isCountedLater(template, e)) return e;
    isRecounted = true;
    return recounted(e, template.targetCount, template.countAt);
  });
  if (additions.length === 0 && !isRecounted) return goals;
  return { ...goals, entries: [...(isRecounted ? entries : goals.entries), ...additions] };
}

export function materializedEntry(
  template: GoalTemplate,
  periodKey: string,
  updatedAt: Stamp,
): GoalEntry {
  return {
    id: materializedEntryId(template.id, periodKey),
    templateId: template.id,
    cadence: template.cadence,
    periodKey,
    title: template.title,
    checks: emptyChecks(template.targetCount),
    countAt: template.countAt,
    checkLabels: template.checkLabels,
    sortOrder: template.sortOrder,
    updatedAt,
  };
}

/**
 * Today's page, fully written: every active template has its line on the
 * current period of its cadence. The one door onto today — for a rehydrated
 * pad, the turning clock, and an imported pad alike. Idempotent.
 */
export function materializeToday(goals: Goals, today: DayKey): Goals {
  return CADENCES.reduce(
    (state, cadence) => ensurePeriod(state, cadence, periodKeyFor(cadence, today), today),
    goals,
  );
}

/** Whether a line is on the period of its cadence that holds `today`. */
export function isOnCurrentPeriod(
  entry: Pick<GoalEntry, 'cadence' | 'periodKey'>,
  today: DayKey,
): boolean {
  return periodKeyFor(entry.cadence, today) === entry.periodKey;
}

/** Whether a goal added on a period's section can repeat: only from the current period (ADR 0012). */
export function canRepeatOn(cadence: Cadence, periodKey: string, today: DayKey): boolean {
  return isOnCurrentPeriod({ cadence, periodKey }, today);
}

export interface WaitingGoal {
  templateId: string;
  title: string;
  /** The first day after today the template repeats on, where its first line is written. */
  startsOn: DayKey;
  draft: GoalDraft;
}

/**
 * The live daily templates no page holds a line of yet because they skip
 * today, in their places: a goal added on a day it skips, waiting for its first day.
 */
export function waitingGoals(
  goals: Pick<Goals, 'templates' | 'entries'>,
  today: DayKey,
): WaitingGoal[] {
  const written = writtenTemplateIds(goals);
  return goals.templates
    .filter((t) => isWaiting(t, written, today))
    .sort(bySortOrder)
    .map((t) => ({
      templateId: t.id,
      title: t.title,
      startsOn: nextDayOn(t, today),
      draft: {
        title: t.title,
        targetCount: t.targetCount,
        checkLabels: t.checkLabels ?? [],
        weekdays: t.weekdays ?? EVERY_WEEKDAY,
        repeats: true,
      },
    }));
}

/** Whether a template is waiting: live, not paused, daily, skipping today, and with no line on any page yet. */
export function isWaiting(
  template: GoalTemplate,
  writtenTemplateIds: ReadonlySet<string | undefined>,
  today: DayKey,
): boolean {
  return (
    template.cadence === 'daily' &&
    !template.retiredAt &&
    !isPaused(template) &&
    !writtenTemplateIds.has(template.id) &&
    !repeatsOn(template, today)
  );
}

export function writtenTemplateIds(goals: Pick<Goals, 'entries'>): Set<string | undefined> {
  return new Set(goals.entries.map((e) => e.templateId));
}

/** "Gym · starts Mon 8/24" */
export function waitingGoalLabel(goal: Pick<WaitingGoal, 'title' | 'startsOn'>): string {
  return `${goal.title} · starts ${formatDayWithWeekday(goal.startsOn)}`;
}

export function nextDayOn(template: GoalTemplate, today: DayKey): DayKey {
  let day = addDays(today, 1);
  while (!repeatsOn(template, day)) day = addDays(day, 1);
  return day;
}

function isWrittenFromSource(
  template: GoalTemplate,
  periodKey: string,
  written: ReadonlySet<string>,
): boolean {
  const source = startedFrom(template.id);
  if (source === undefined) return false;
  return written.has(source) || written.has(carriedEntryId(source, periodKey));
}

export function bySortOrder(a: { sortOrder: number }, b: { sortOrder: number }): number {
  return a.sortOrder - b.sortOrder;
}
