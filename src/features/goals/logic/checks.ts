import { WEEKDAYS, weekdayOf } from '@/lib/dates';

import type { Cadence, CheckState, GoalTemplate } from '../types';

/** A goal line holds between one and this many checks. */
export const MAX_CHECKS = 10;
/** A check label is a short word over its box, at most this many characters. */
export const MAX_CHECK_LABEL_LENGTH = 6;
/** The ISO weekdays a daily template can name, Monday first. */
export const EVERY_WEEKDAY: readonly number[] = WEEKDAYS.map((weekday) => weekday.day);

/** Whether any box on a line carries a label. */
export function hasCheckLabels(checkLabels: string[] | undefined): boolean {
  return checkLabels?.some((label) => label.trim().length > 0) ?? false;
}

/** A check count brought within what a line can hold: one to `MAX_CHECKS`. */
export function clampChecks(targetCount: number): number {
  return Math.min(MAX_CHECKS, Math.max(1, targetCount));
}

export function emptyChecks(targetCount: number): CheckState[] {
  return Array.from({ length: clampChecks(targetCount) }, () => 'empty' as CheckState);
}

export function resizeChecks(checks: CheckState[], targetCount: number): CheckState[] {
  if (targetCount <= checks.length) return checks.slice(0, targetCount);
  return [...checks, ...emptyChecks(targetCount - checks.length)];
}

/**
 * Labels are positional, one per check: trimmed and capped, trailing ones
 * dropped by a shrink, new boxes left blank by a grow. A one-check line has
 * none, and a line with nothing written over any box stores none.
 */
export function fitCheckLabels(
  labels: string[] | undefined,
  targetCount: number,
): string[] | undefined {
  if (!labels || targetCount < 2) return undefined;
  const fitted = Array.from({ length: targetCount }, (_, i) =>
    (labels[i] ?? '').trim().slice(0, MAX_CHECK_LABEL_LENGTH),
  );
  return fitted.some(Boolean) ? fitted : undefined;
}

/**
 * A daily template's weekdays, sorted and deduplicated, with anything outside
 * Mon–Sun dropped. Naming every day, or none, is the default and stores
 * nothing; so does any cadence other than daily.
 */
export function fitWeekdays(
  cadence: Cadence,
  weekdays: readonly number[] | undefined,
): number[] | undefined {
  if (cadence !== 'daily' || !weekdays) return undefined;
  const fitted = EVERY_WEEKDAY.filter((day) => weekdays.includes(day));
  return fitted.length === 0 || fitted.length === EVERY_WEEKDAY.length ? undefined : fitted;
}

/** A weekday turned on or off; the last day left stays on, so a repeating daily goal names one. */
export function toggleWeekday(weekdays: readonly number[], day: number): readonly number[] {
  if (!weekdays.includes(day)) return [...weekdays, day];
  return weekdays.length === 1 ? weekdays : weekdays.filter((d) => d !== day);
}

/** Whether a template writes a line on this period: a daily one only on the weekdays it names. */
export function repeatsOn(template: GoalTemplate, periodKey: string): boolean {
  if (template.cadence !== 'daily' || !template.weekdays?.length) return true;
  return template.weekdays.includes(weekdayOf(periodKey));
}

export function cycleState(state: CheckState): CheckState {
  switch (state) {
    case 'empty':
      return 'done';
    case 'done':
      return 'missed';
    case 'missed':
      return 'empty';
  }
}
