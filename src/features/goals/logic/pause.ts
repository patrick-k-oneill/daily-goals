import type { DayKey } from '@/lib/dates';
import type { Stamp } from '@/lib/merge';

import type { GoalEntry, Goals } from '../types';
import { repeatsOn } from './checks';
import { liveTemplateOf, managesGoal, mapEntry, updateGoal, type GoalEditPatch } from './edit';
import { isOnCurrentPeriod, isOnPage, isPaused, materializedEntry, periodKeyFor } from './period';

export function canPause(
  goals: Pick<Goals, 'templates' | 'entries'>,
  entry: GoalEntry,
  today: DayKey,
): boolean {
  const template = liveTemplateOf(goals, entry);
  return template !== undefined && !isPaused(template) && managesGoal(goals, entry, today);
}

export function pauseGoal(
  goals: Goals,
  entryId: string,
  patch: Omit<GoalEditPatch, 'repeats'>,
  today: DayKey,
  now: Stamp,
): Goals {
  const entry = goals.entries.find((e) => e.id === entryId);
  if (!entry?.templateId || !canPause(goals, entry, today)) return goals;

  const { templateId } = entry;
  const edited = updateGoal(goals, entryId, { ...patch, repeats: undefined }, today, now);
  return {
    ...edited,
    templates: edited.templates.map((t) =>
      t.id === templateId
        ? { ...t, pausedAt: now, pausedIn: periodKeyFor(t.cadence, today), updatedAt: now }
        : t,
    ),
    entries: edited.entries.map((e) =>
      e.templateId === templateId && isOnCurrentPeriod(e, today) && isOnPage(e)
        ? { ...e, isPaused: true, updatedAt: now }
        : e,
    ),
  };
}

export function unpauseGoal(
  goals: Goals,
  templateId: string,
  periodKey: string,
  now: Stamp,
): Goals {
  const template = goals.templates.find((t) => t.id === templateId);
  if (!template || template.retiredAt || !isPaused(template)) return goals;

  const unpaused: Goals = {
    ...goals,
    templates: goals.templates.map((t) =>
      t.id === templateId ? { ...t, unpausedAt: now, unpausedIn: periodKey, updatedAt: now } : t,
    ),
  };
  const line = goals.entries.find((e) => e.templateId === templateId && e.periodKey === periodKey);
  if (line) {
    if (!line.isPaused) return unpaused;
    return mapEntry(unpaused, line.id, ({ isPaused: _paused, ...e }) => ({ ...e, updatedAt: now }));
  }
  if (!repeatsOn(template, periodKey)) return unpaused;
  return {
    ...unpaused,
    entries: [...goals.entries, materializedEntry(template, periodKey, now)],
  };
}
