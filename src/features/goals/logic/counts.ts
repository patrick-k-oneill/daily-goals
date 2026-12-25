import { EPOCH, type Stamp } from '@/lib/merge';

import type { GoalEntry } from '../types';
import { fitCheckLabels, resizeChecks } from './checks';

export interface Counted {
  countAt?: Stamp;
}

/** Whether `a`'s count was set after `b`'s; a count with no stamp stands from the epoch. */
export function isCountedLater(a: Counted, b: Counted): boolean {
  return isEarlier(b.countAt ?? EPOCH, a.countAt ?? EPOCH);
}

/** A line with the count another copy set: its marks kept as far as they fit, its labels fitted. */
export function recounted(entry: GoalEntry, count: number, countAt: Stamp | undefined): GoalEntry {
  return {
    ...entry,
    checks: resizeChecks(entry.checks, count),
    countAt,
    checkLabels: fitCheckLabels(entry.checkLabels, count),
  };
}

/** Whether stamp `a` is before `b`; the same moment written two ways orders by its text. */
export function isEarlier(a: Stamp, b: Stamp): boolean {
  const gap = Date.parse(a) - Date.parse(b);
  return gap < 0 || (gap === 0 && a < b);
}
