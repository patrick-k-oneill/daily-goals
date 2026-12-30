import {
  addDays,
  dayKeyAt,
  dayKeyOf,
  formatDayWithWeekday,
  weekKeyOf,
  yearKeyOf,
  type DayKey,
} from '@/lib/dates';
import type { Stamp } from '@/lib/merge';

import type {
  Cadence,
  CarryoverSuggestion,
  GoalEntry,
  Goals,
  HeldDeclines,
  PausedSuggestion,
  Reminder,
  ReminderSuggestion,
  Suggestion,
} from '../types';
import { repeatsOn } from './checks';
import { writeGoal } from './edit';
import { carriedEntryId } from './ids';
import { unpauseGoal } from './pause';
import { bySortOrder, isOnPage, isPaused, nextDayOn, periodKeyFor } from './period';

const NEXT_PERIOD: Record<Cadence, string> = {
  daily: 'tomorrow',
  weekly: 'next week',
  annual: 'next year',
};

type SuggestionSource = Pick<
  Goals,
  'templates' | 'entries' | 'tombstones' | 'declinedSuggestions' | 'putOffSuggestions'
>;

/**
 * What the pad offers to write on a period's section, carryovers first: the
 * unfinished one-off lines of the most recent earlier period with any lines,
 * in their stored order, and those put off or saved for later on any earlier
 * one, then the paused goals that repeat on this period, then, on the daily
 * section, the unfinished reminders due today or earlier. Only the period
 * containing `today` gets suggestions. Nothing is offered while it is put
 * off. A carryover or a reminder is not offered while its title is written on
 * this period, and a goal that both hold is offered once, as a carryover that
 * names the reminder, so accepting or declining it answers both; a paused
 * goal always is, its suggestion being the only way back to it.
 */
export function suggestionsFor(
  goals: SuggestionSource,
  cadence: Cadence,
  periodKey: string,
  today: DayKey,
  reminders: readonly Reminder[] = [],
): Suggestion[] {
  if (periodKeyFor(cadence, today) !== periodKey) return [];

  const taken = new Set<string>();
  for (const e of goals.entries) {
    if (e.periodKey === periodKey && !e.isPaused) taken.add(titleKey(e.title));
  }

  const suggestions = withDueReminders(
    carryoverSuggestions(goals, cadence, periodKey, taken),
    pausedSuggestions(goals, cadence, periodKey),
    cadence === 'daily' ? reminderSuggestions(goals, reminders, periodKey, taken) : [],
  );
  return suggestions.filter((s) => !isPutOff(goals, suggestionSourceId(s), periodKey));
}

function withDueReminders(
  carryovers: CarryoverSuggestion[],
  paused: PausedSuggestion[],
  reminders: ReminderSuggestion[],
): Suggestion[] {
  const unclaimed = [...reminders];
  const linked = carryovers.map((carryover) => {
    if (carryover.reminderId) return carryover;
    const i = unclaimed.findIndex((r) => titleKey(r.title) === titleKey(carryover.title));
    if (i === -1) return carryover;
    const [reminder] = unclaimed.splice(i, 1);
    return { ...carryover, dueReminderId: reminder.sourceReminderId };
  });
  const offeredTitles = new Set([...carryovers, ...paused].map((s) => titleKey(s.title)));
  return [...linked, ...paused, ...reminders.filter((r) => !offeredTitles.has(titleKey(r.title)))];
}

function isPutOff(goals: SuggestionSource, sourceId: string, periodKey: string): boolean {
  const putOffOn = goals.putOffSuggestions?.[sourceId];
  return putOffOn !== undefined && putOffOn >= periodKey;
}

/**
 * Carryovers, the latest page's first: a line stops being offered once it is
 * carried over or declined. A linked line's suggestion names its reminder, so
 * the carried line stays linked.
 */
function carryoverSuggestions(
  goals: SuggestionSource,
  cadence: Cadence,
  periodKey: string,
  taken: ReadonlySet<string>,
): CarryoverSuggestion[] {
  const latestPage = latestPeriodBefore(goals.entries, cadence, periodKey);
  const declined = new Set(goals.declinedSuggestions);
  const isLeftUnfinished = (e: GoalEntry) =>
    !e.templateId &&
    e.checks.some((check) => check !== 'done') &&
    (e.periodKey === latestPage || goals.putOffSuggestions?.[e.id] !== undefined);

  return goals.entries
    .filter(
      (e) =>
        e.cadence === cadence &&
        e.periodKey < periodKey &&
        (isOnPage(e) ? isLeftUnfinished(e) : Boolean(e.isSavedForLater)) &&
        !declined.has(e.id) &&
        !isCarriedOver(goals, e.id, e.periodKey, periodKey) &&
        !taken.has(titleKey(e.title)),
    )
    .sort((a, b) => b.periodKey.localeCompare(a.periodKey) || bySortOrder(a, b))
    .map((e) => ({
      kind: 'carryover',
      sourceEntryId: e.id,
      sourcePeriodKey: e.periodKey,
      cadence,
      title: e.title,
      targetCount: e.checks.length,
      checkLabels: e.checkLabels,
      ...(e.reminderId ? { reminderId: e.reminderId } : {}),
    }));
}

function pausedSuggestions(
  goals: SuggestionSource,
  cadence: Cadence,
  periodKey: string,
): PausedSuggestion[] {
  return goals.templates
    .filter((t) => t.cadence === cadence && !t.retiredAt && isPaused(t) && repeatsOn(t, periodKey))
    .sort(bySortOrder)
    .map((t) => ({
      kind: 'paused',
      templateId: t.id,
      cadence,
      title: t.title,
      targetCount: t.targetCount,
      checkLabels: t.checkLabels,
    }));
}

type DueReminder = Reminder & { dueDay: DayKey };

export function reminderDueDay(due: Date): DayKey {
  const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0 || due.getSeconds() !== 0;
  return hasTime ? dayKeyAt(due) : dayKeyOf(due);
}

/**
 * Reminders: unfinished, titled, due by this day, the longest due first. A
 * reminder stops being offered once any entry is linked to it or it is
 * declined, and for the day once the line written from it, or carried from a
 * goal of its title, is crossed off.
 */
function reminderSuggestions(
  goals: SuggestionSource,
  reminders: readonly Reminder[],
  periodKey: string,
  taken: ReadonlySet<string>,
): ReminderSuggestion[] {
  const declined = new Set(goals.declinedSuggestions);
  const crossedOff = new Set(
    goals.entries
      .filter((e) => carriedEntryId(e.id, periodKey) in goals.tombstones)
      .map((e) => titleKey(e.title)),
  );
  return reminders
    .filter(
      (r): r is DueReminder =>
        r.dueDay !== undefined &&
        r.dueDay <= periodKey &&
        !r.completed &&
        titleKey(r.title) !== '' &&
        !declined.has(r.id) &&
        !isLinked(goals, r.id, periodKey) &&
        !taken.has(titleKey(r.title)) &&
        !crossedOff.has(titleKey(r.title)),
    )
    .sort((a, b) => a.dueDay.localeCompare(b.dueDay))
    .map((r) => ({
      kind: 'reminder',
      sourceReminderId: r.id,
      cadence: 'daily',
      title: r.title.trim(),
      targetCount: 1,
    }));
}

/** What a suggestion comes from, by id: the entry it carries over, the template, or the reminder. */
export function suggestionSourceId(suggestion: Suggestion): string {
  switch (suggestion.kind) {
    case 'carryover':
      return suggestion.sourceEntryId;
    case 'paused':
      return suggestion.templateId;
    case 'reminder':
      return suggestion.sourceReminderId;
  }
}

/**
 * The note under a suggestion's title: "from Reminders", "from yesterday", or
 * the earlier period a carryover comes from.
 */
export function suggestionNote(suggestion: Suggestion, today: DayKey): string {
  if (suggestion.kind === 'reminder') return 'from Reminders';
  if (suggestion.kind === 'paused') return 'paused';

  const { cadence, sourcePeriodKey } = suggestion;
  switch (cadence) {
    case 'daily':
      return sourcePeriodKey === addDays(today, -1)
        ? 'from yesterday'
        : `from ${formatDayWithWeekday(sourcePeriodKey)}`;
    case 'weekly':
      return sourcePeriodKey === weekKeyOf(addDays(today, -7))
        ? 'from last week'
        : 'from an earlier week';
    case 'annual':
      return sourcePeriodKey === String(Number(yearKeyOf(today)) - 1)
        ? 'from last year'
        : `from ${sourcePeriodKey}`;
  }
}

export function suggestedAgainWhen(
  goals: Pick<Goals, 'templates'>,
  suggestion: Suggestion,
  cadence: Cadence,
  today: DayKey,
): string {
  const paused =
    cadence === 'daily' && suggestion.kind === 'paused'
      ? goals.templates.find((t) => t.id === suggestion.templateId)
      : undefined;
  const day = paused ? nextDayOn(paused, today) : addDays(today, 1);
  return day === addDays(today, 1) ? NEXT_PERIOD[cadence] : `on ${formatDayWithWeekday(day)}`;
}

/**
 * Accept a suggestion: a fresh one-off line at the bottom of the period's
 * section with the source's title, check count and labels, its checks empty;
 * a paused goal's is unpaused instead.
 * A carryover's line is marked as carrying its source over and keeps the
 * source's reminder; a reminder's line is linked to it. The source is
 * untouched. A suggestion already accepted writes nothing.
 */
export function acceptSuggestion(
  goals: Goals,
  suggestion: Suggestion,
  periodKey: string,
  now: Stamp,
): Goals {
  if (suggestion.kind === 'paused')
    return unpauseGoal(goals, suggestion.templateId, periodKey, now);
  const { cadence, title, targetCount, checkLabels } = suggestion;
  const isAccepted =
    suggestion.kind === 'carryover'
      ? isCarriedOver(goals, suggestion.sourceEntryId, suggestion.sourcePeriodKey, periodKey)
      : isLinked(goals, suggestion.sourceReminderId, periodKey);
  if (isAccepted) return goals;

  const written = writeGoal(
    goals,
    { cadence, periodKey, title, targetCount, checkLabels, repeats: false },
    now,
  );
  if (written === goals) return goals;

  const reminderId =
    suggestion.kind === 'carryover'
      ? (suggestion.reminderId ?? suggestion.dueReminderId)
      : suggestion.sourceReminderId;
  const line: GoalEntry = {
    ...written.entries[written.entries.length - 1],
    id: carriedEntryId(suggestionSourceId(suggestion), periodKey),
    ...(suggestion.kind === 'carryover' ? { carriedFrom: suggestion.sourceEntryId } : {}),
    ...(reminderId ? { reminderId } : {}),
  };
  return { ...written, entries: [...goals.entries, line] };
}

/** Accept each suggestion in turn: their lines land at the bottom of the section in this order. */
export function acceptSuggestions(
  goals: Goals,
  suggestions: readonly Suggestion[],
  periodKey: string,
  now: Stamp,
): Goals {
  return suggestions.reduce(
    (state, suggestion) => acceptSuggestion(state, suggestion, periodKey, now),
    goals,
  );
}

export function addableTogether(
  suggestions: readonly Suggestion[],
  held: HeldDeclines,
): Suggestion[] {
  const titles = new Set<string>();
  return suggestions.filter((suggestion) => {
    const title = titleKey(suggestion.title);
    if (suggestion.kind === 'paused' || suggestionSourceId(suggestion) in held) return false;
    if (titles.has(title)) return false;
    titles.add(title);
    return true;
  });
}

/**
 * Decline a suggestion: its source, an entry or a reminder, is never offered
 * again, and is itself untouched.
 */
export function declineSuggestion(goals: Goals, sourceId: string): Goals {
  const declined = goals.declinedSuggestions ?? [];
  if (declined.includes(sourceId)) return goals;
  return { ...goals, declinedSuggestions: [...declined, sourceId].sort() };
}

export const DECLINE_UNDO_MS = 8000;

export function holdDecline(held: HeldDeclines, suggestion: Suggestion, now: Stamp): HeldDeclines {
  const sourceId = suggestionSourceId(suggestion);
  const reminderId = suggestion.kind === 'carryover' ? suggestion.dueReminderId : undefined;
  return {
    ...held,
    [sourceId]: { since: now, sourceIds: reminderId ? [sourceId, reminderId] : [sourceId] },
  };
}

export function undoDecline(held: HeldDeclines, sourceId: string): HeldDeclines {
  if (!(sourceId in held)) return held;
  const { [sourceId]: _undone, ...rest } = held;
  return rest;
}

export function declinesDue(held: HeldDeclines, now: Stamp): string[] {
  return Object.keys(held)
    .filter((sourceId) => msUntilDeclineDue(held[sourceId].since, now) === 0)
    .sort();
}

export function heldSourceIds(held: HeldDeclines, sourceIds: string[]): string[] {
  return sourceIds.flatMap((sourceId) => held[sourceId]?.sourceIds ?? []);
}

export function msUntilNextDecline(held: HeldDeclines, now: Stamp): number | undefined {
  const waits = Object.values(held).map(({ since }) => msUntilDeclineDue(since, now));
  return waits.length > 0 ? Math.min(...waits) : undefined;
}

function msUntilDeclineDue(since: Stamp, now: Stamp): number {
  return Math.max(0, DECLINE_UNDO_MS - (Date.parse(now) - Date.parse(since)));
}

export function writeDeclines(goals: Goals, sourceIds: string[]): Goals {
  return sourceIds.reduce(declineSuggestion, goals);
}

export function putOffSuggestion(goals: Goals, sourceId: string, periodKey: string): Goals {
  if (isPutOff(goals, sourceId, periodKey)) return goals;
  return { ...goals, putOffSuggestions: { ...goals.putOffSuggestions, [sourceId]: periodKey } };
}

/**
 * Whether an entry is already carried over: some entry carries it, its carried
 * line on this period exists, or a line carried on from it was crossed off.
 */
function isCarriedOver(
  goals: Pick<Goals, 'entries' | 'tombstones'>,
  sourceEntryId: string,
  sourcePeriodKey: string,
  periodKey: string,
): boolean {
  const carriedId = carriedEntryId(sourceEntryId, periodKey);
  const chain = carriedEntryId(sourceEntryId, '');
  return (
    goals.entries.some((e) => e.id === carriedId || e.carriedFrom === sourceEntryId) ||
    Object.keys(goals.tombstones).some(
      (id) => id.startsWith(chain) && id.slice(chain.length) > sourcePeriodKey,
    )
  );
}

/**
 * Whether a reminder is already on the pad: some entry is linked to it, or
 * the line written from it on this period was crossed off.
 */
function isLinked(
  goals: Pick<Goals, 'entries' | 'tombstones'>,
  reminderId: string,
  periodKey: string,
): boolean {
  return (
    carriedEntryId(reminderId, periodKey) in goals.tombstones ||
    goals.entries.some((e) => e.reminderId === reminderId)
  );
}

/** The latest period of a cadence before `periodKey` that has a line written on it in the app. */
function latestPeriodBefore(
  entries: GoalEntry[],
  cadence: Cadence,
  periodKey: string,
): string | undefined {
  let latest: string | undefined;
  for (const e of entries) {
    if (e.cadence !== cadence || e.periodKey >= periodKey || !isOnPage(e)) continue;
    if (e.writtenByWidget) continue;
    if (latest === undefined || e.periodKey > latest) latest = e.periodKey;
  }
  return latest;
}

/** Two titles are the same goal when they match ignoring case and surrounding space. */
function titleKey(title: string): string {
  return title.trim().toLowerCase();
}
