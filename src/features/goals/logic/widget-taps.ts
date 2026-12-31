import type { DayKey } from '@/lib/dates';

import { CADENCES, type GoalEntry, type Goals, type WidgetTap } from '../types';
import { isEarlier } from './counts';
import { ensurePeriod, isOnPage, periodKeyFor } from './period';

export function writeWidgetTaps(goals: Goals, taps: WidgetTap[], today: DayKey): Goals {
  return [...taps]
    .sort((a, b) => a.atMs - b.atMs)
    .reduce((state, tap) => writeWidgetTap(state, tap, today), goals);
}

function writeWidgetTap(goals: Goals, tap: WidgetTap, today: DayKey): Goals {
  if (tap.day > today) return goals;
  const written = tap.day === today ? goals : writeUnopenedPage(goals, tap.day);
  const at = new Date(tap.atMs).toISOString();
  const isTapped = (e: GoalEntry) =>
    e.id === tap.entryId &&
    e.periodKey === tap.day &&
    e.cadence === 'daily' &&
    isOnPage(e) &&
    e.checks.length === 1 &&
    isEarlier(e.updatedAt, at);
  if (!written.entries.some(isTapped)) return goals;
  return {
    ...written,
    entries: written.entries.map((e) =>
      isTapped(e) ? { ...e, checks: [tap.check], updatedAt: at } : e,
    ),
  };
}

function writeUnopenedPage(goals: Goals, day: DayKey): Goals {
  const before = new Set(goals.entries.map((e) => e.id));
  const written = CADENCES.reduce((state, cadence) => {
    const periodKey = periodKeyFor(cadence, day);
    const isUnwritten = !state.entries.some(
      (e) => e.cadence === cadence && e.periodKey === periodKey,
    );
    return isUnwritten ? ensurePeriod(state, cadence, periodKey, day) : state;
  }, goals);
  if (written === goals) return goals;
  return {
    ...written,
    entries: written.entries.map((e) => (before.has(e.id) ? e : { ...e, writtenByWidget: true })),
  };
}
