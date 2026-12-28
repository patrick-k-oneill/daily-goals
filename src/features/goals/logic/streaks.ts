import { streakLabel, type StreakUnit } from '@/components/ui/streak';
import { addDays, DAY_START_HOUR, type DayKey } from '@/lib/dates';

import { CADENCES, type Cadence, type GoalEntry } from '../types';
import { isOnPage, periodKeyFor } from './period';

const STREAK_UNITS: Partial<Record<Cadence, StreakUnit>> = { daily: 'day', weekly: 'week' };

/**
 * A cadence's streak as of the page showing `day` (ADR 0014): its kept periods
 * in a row, counted back from the one before `day`'s. A period is kept when
 * every check on every one of its lines is done; a line left open or marked
 * missed breaks the streak, and a period with no lines neither breaks it nor
 * adds to it. The period holding `day` is still being written: it adds one
 * once its section is achieved and never breaks the streak before then.
 */
export function goalStreak(
  entries: GoalEntry[],
  cadence: Cadence,
  day: DayKey,
  isCurrentAchieved: boolean,
): number {
  const current = periodKeyFor(cadence, day);
  const kept = new Map<string, boolean>();
  for (const e of entries) {
    if (e.cadence !== cadence || e.periodKey >= current || !isOnPage(e)) continue;
    const isDone = e.checks.every((c) => c === 'done');
    kept.set(e.periodKey, (kept.get(e.periodKey) ?? true) && isDone);
  }

  let streak = isCurrentAchieved ? 1 : 0;
  for (const periodKey of [...kept.keys()].sort().reverse()) {
    if (!kept.get(periodKey)) break;
    streak += 1;
  }
  return streak;
}

/** What a section's streak reads: "5-day streak". Nothing for a cadence that keeps no streak. */
export function sectionStreakLabel(cadence: Cadence, streak: number): string | undefined {
  const unit = STREAK_UNITS[cadence];
  return unit && streakLabel(streak, unit);
}

export const YESTERDAY_LINE_UNTIL_HOUR = 12;

export interface PageMoment {
  day: DayKey;
  today: DayKey;
  hour: number;
}

export function yesterdaysEmptyChecks(
  entries: GoalEntry[],
  { day, today, hour }: PageMoment,
  answeredOn: DayKey | undefined,
): number {
  const isMorning = hour >= DAY_START_HOUR && hour < YESTERDAY_LINE_UNTIL_HOUR;
  if (day !== today || !isMorning || answeredOn === today) return 0;

  const yesterday = addDays(today, -1);
  const overPeriods = new Set<string>();
  for (const cadence of CADENCES) {
    const periodKey = periodKeyFor(cadence, yesterday);
    if (STREAK_UNITS[cadence] && periodKey !== periodKeyFor(cadence, today)) {
      overPeriods.add(periodKey);
    }
  }
  return entries
    .filter((e) => overPeriods.has(e.periodKey) && isOnPage(e))
    .reduce((count, e) => count + e.checks.filter((c) => c === 'empty').length, 0);
}

export function yesterdayAnsweredOn(
  answeredOn: DayKey | undefined,
  day: DayKey,
  today: DayKey,
): DayKey | undefined {
  return day === addDays(today, -1) ? today : answeredOn;
}

export function yesterdayLineLabel(emptyChecks: number): string {
  return `${emptyChecks} ${emptyChecks === 1 ? 'check' : 'checks'} still empty yesterday`;
}
