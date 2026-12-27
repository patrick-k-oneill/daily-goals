import { addDays, weekdayName, weekdayOf, type DayKey } from '@/lib/dates';

import type { GoalEntry, Rewards } from '../types';
import { sectionStatus } from './settling';

export type DayMark = 'kept' | 'open' | 'ahead';

export interface GlanceDay {
  day: DayKey;
  mark: DayMark;
  canTurnTo: boolean;
}

export function weekGlance(
  entries: GoalEntry[],
  settling: Rewards['settling'],
  day: DayKey,
  today: DayKey,
): GlanceDay[] {
  const monday = addDays(day, 1 - weekdayOf(day));
  return Array.from({ length: 7 }, (_, i) => {
    const weekday = addDays(monday, i);
    const isAchieved = sectionStatus(settling, entries, weekday) === 'achieved';
    const mark = isAchieved ? 'kept' : weekday < today ? 'open' : 'ahead';
    return { day: weekday, mark, canTurnTo: weekday <= today };
  });
}

export function weekGlanceLabel(glance: GlanceDay[]): string {
  const kept = glance.filter((d) => d.mark === 'kept').length;
  const counted = glance.filter((d) => d.mark !== 'ahead').length;
  if (counted === 0) return 'No days kept yet this week';
  return `${kept} of ${counted} ${counted === 1 ? 'day' : 'days'} kept`;
}

const MARK_WORDS: Record<DayMark, string> = {
  kept: 'kept',
  open: 'not kept',
  ahead: 'not yet',
};

export function glanceDayLabel(day: GlanceDay): string {
  return `${weekdayName(day.day)}, ${MARK_WORDS[day.mark]}`;
}
