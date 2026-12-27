import { addDays, weekdayOf, type DayKey } from '@/lib/dates';

import type { GoalEntry, Rewards } from '../types';
import { sectionStatus } from './settling';

export type DayMark = 'kept' | 'open' | 'ahead';

export interface GlanceDay {
  day: DayKey;
  mark: DayMark;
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
    if (isAchieved) return { day: weekday, mark: 'kept' };
    return { day: weekday, mark: weekday < today ? 'open' : 'ahead' };
  });
}

export function weekGlanceLabel(glance: GlanceDay[]): string {
  const kept = glance.filter((d) => d.mark === 'kept').length;
  const counted = glance.filter((d) => d.mark !== 'ahead').length;
  if (counted === 0) return 'No days kept yet this week';
  return `${kept} of ${counted} ${counted === 1 ? 'day' : 'days'} kept`;
}
