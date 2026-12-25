import { streakLabel, type StreakUnit } from '@/components/ui/streak';
import {
  addDays,
  dayKeyOf,
  formatDayWithWeekday,
  isDayKey,
  weekdayOf,
  weekKeyOf,
  yearKeyOf,
  type DayKey,
} from '@/lib/dates';
import {
  isArrayOf,
  isBoolean,
  isNumber,
  isOneOf,
  isOptional,
  isRecord,
  isRecordOf,
  isString,
  isTimestamp,
} from '@/lib/guards';
import { newId } from '@/lib/id';
import {
  EPOCH,
  isTombstones,
  LEGACY,
  mergeKeyed,
  withTombstone,
  type KeyOf,
  type Stamp,
} from '@/lib/merge';

import {
  CADENCES,
  CHECK_STATES,
  type Cadence,
  type CheckState,
  type GoalEntry,
  type GoalTemplate,
  type Goals,
  type HeldDeclines,
  type LegacyGoalEntry,
  type LegacyGoals,
  type LegacyGoalTemplate,
  type Rewards,
  type SectionStatus,
  type SettleOutcome,
  type Reminder,
  type StarredGoalEntry,
  type CarryoverSuggestion,
  type PausedSuggestion,
  type ReminderSuggestion,
  type StarredGoals,
  type Suggestion,
} from './types';

/** A goal line holds between one and this many checks. */
export const MAX_CHECKS = 10;
/** A check label is a short word over its box, at most this many characters. */
export const MAX_CHECK_LABEL_LENGTH = 6;
/** The ISO weekdays a daily template can name, Monday first. */
export const EVERY_WEEKDAY: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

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

function isOnPage(entry: GoalEntry): boolean {
  return !entry.isSavedForLater && !entry.isPaused;
}

/** The id every device gives a template's line on a period, so two copies of it are one line. */
export function materializedEntryId(templateId: string, periodKey: string): string {
  return `${templateId}:${periodKey}`;
}

const CARRY_MARK = '>';

/**
 * The id every device gives the line that a suggestion writes onto a period,
 * so two copies of it are one line. It is rooted at the first source of the
 * chain, an entry or a reminder: a carried line carried over again gets an id
 * of the same length.
 */
export function carriedEntryId(sourceId: string, periodKey: string): string {
  const [root] = sourceId.split(CARRY_MARK);
  return `${root}${CARRY_MARK}${periodKey}`;
}

function seedTemplateId(cadence: Cadence, sortOrder: number): string {
  return `seed:${cadence}:${sortOrder}`;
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

function materializedEntry(template: GoalTemplate, periodKey: string, updatedAt: Stamp): GoalEntry {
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

export interface AddGoalInput {
  cadence: Cadence;
  periodKey: string;
  title: string;
  targetCount: number;
  /** One label per check by position; the core trims, caps and fits them to the count. */
  checkLabels?: string[];
  /** Also create a template so the goal reappears every new period. */
  repeats: boolean;
  /** The ISO weekdays a repeating daily goal is written on; omit, or name them all, for every day. */
  weekdays?: readonly number[];
}

/**
 * Write a new line at the bottom of a period's section. A blank title writes
 * nothing. A repeating daily goal whose weekdays exclude this period only
 * gains its template; its first line waits for the next day it names.
 */
export function addGoal(goals: Goals, input: AddGoalInput, now: Stamp): Goals {
  const title = input.title.trim();
  if (!title) return goals;

  const { cadence, periodKey } = input;
  const sortOrder = nextSortOrder([
    ...goals.entries.filter((e) => e.periodKey === periodKey),
    ...goals.templates.filter((t) => t.cadence === cadence),
  ]);
  const targetCount = clampChecks(input.targetCount);
  const checkLabels = fitCheckLabels(input.checkLabels, targetCount);
  const weekdays = fitWeekdays(cadence, input.weekdays);

  const template: GoalTemplate | undefined = input.repeats
    ? { id: newId(), cadence, title, targetCount, checkLabels, weekdays, sortOrder, updatedAt: now }
    : undefined;
  if (template && !repeatsOn(template, periodKey)) {
    return { ...goals, templates: [...goals.templates, template] };
  }
  const entry: GoalEntry = {
    id: template ? materializedEntryId(template.id, periodKey) : newId(),
    templateId: template?.id,
    cadence,
    periodKey,
    title,
    checks: emptyChecks(targetCount),
    checkLabels,
    sortOrder,
    updatedAt: now,
  };

  return {
    ...goals,
    templates: template ? [...goals.templates, template] : goals.templates,
    entries: [...goals.entries, entry],
  };
}

/** One pen tap on a check: empty → done → missed → empty. */
export function cycleCheck(goals: Goals, entryId: string, checkIndex: number, now: Stamp): Goals {
  return mapEntry(goals, entryId, (e) => ({
    ...e,
    checks: e.checks.map((c, i) => (i === checkIndex ? cycleState(c) : c)),
    updatedAt: now,
  }));
}

/** A section a check tap completes reads as achieved only once that tap has rested this long. */
export const SETTLE_MS = 1500;
/** A reward moment plays only when its section settles within this long of being due. */
export const REWARD_GRACE_MS = 1000;

const SECTION_NAMES: Record<Cadence, string> = {
  daily: 'Daily Goals',
  weekly: 'Weekly Goals',
  annual: 'Annual Goals',
};

/** Whether every check on every line of a period's section is done. A section with no lines never is. */
export function isSectionComplete(entries: GoalEntry[], periodKey: string): boolean {
  const lines = entriesForPeriod(entries, periodKey);
  return lines.length > 0 && lines.every((e) => e.checks.every((c) => c === 'done'));
}

/** How a period's section reads: a complete one is settling until its completing tap has rested. */
export function sectionStatus(
  settling: Rewards['settling'],
  entries: GoalEntry[],
  periodKey: string,
): SectionStatus {
  if (!isSectionComplete(entries, periodKey)) return 'open';
  return periodKey in settling ? 'settling' : 'achieved';
}

/** A section's header: its name, with "Achieved!" once it is. */
export function sectionTitle(cadence: Cadence, status: SectionStatus): string {
  const name = SECTION_NAMES[cadence];
  return status === 'achieved' ? `${name} Achieved!` : name;
}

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
  if (day !== today || hour >= YESTERDAY_LINE_UNTIL_HOUR || answeredOn === today) return 0;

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

/**
 * What a check tap does to its section's settling, given the lines as the tap
 * left them: a tap that completes the section starts it settling from `now`,
 * any other tap stops it. Nothing but a tap starts a section settling, so a
 * section completed by a rehydrate, an import or a merge is achieved at once
 * and plays no reward moment.
 */
export function settleAfterTap(
  rewards: Rewards,
  entries: GoalEntry[],
  entryId: string,
  now: Stamp,
): Rewards {
  const periodKey = entries.find((e) => e.id === entryId)?.periodKey;
  if (periodKey === undefined) return rewards;
  if (isSectionComplete(entries, periodKey)) {
    return { ...rewards, settling: { ...rewards.settling, [periodKey]: now } };
  }
  if (!(periodKey in rewards.settling)) return rewards;
  return { ...rewards, settling: withoutSettling(rewards.settling, periodKey) };
}

/** Milliseconds from `now` until a section that began settling at `since` has settled. */
export function msUntilSettled(since: Stamp, now: Stamp): number {
  return Math.max(0, SETTLE_MS - (Date.parse(now) - Date.parse(since)));
}

/**
 * Settle a section once the tap that completed it has rested SETTLE_MS; before
 * then nothing changes. A settled section stops settling, and if it is still
 * complete it is achieved. Its reward moment plays only on the period
 * containing `today`, once per period (playing it records the period), and
 * only when the section settles on time: one left settling while its page was
 * turned away or the app was in the background is achieved without it.
 */
export function settleSection(
  rewards: Rewards,
  entries: GoalEntry[],
  periodKey: string,
  today: DayKey,
  now: Stamp,
): { rewards: Rewards; outcome: SettleOutcome } {
  const since = rewards.settling[periodKey];
  if (since === undefined) return { rewards, outcome: 'lapsed' };
  if (msUntilSettled(since, now) > 0) return { rewards, outcome: 'waiting' };

  const settled = { ...rewards, settling: withoutSettling(rewards.settling, periodKey) };
  if (!isSectionComplete(entries, periodKey)) return { rewards: settled, outcome: 'lapsed' };

  const cadence = entries.find((e) => e.periodKey === periodKey)?.cadence;
  const isRewardDue =
    cadence !== undefined &&
    periodKeyFor(cadence, today) === periodKey &&
    rewards.played[cadence] !== periodKey &&
    Date.parse(now) - Date.parse(since) <= SETTLE_MS + REWARD_GRACE_MS;
  if (!isRewardDue) return { rewards: settled, outcome: 'achieved' };
  return {
    rewards: { ...settled, played: { ...settled.played, [cadence]: periodKey } },
    outcome: 'rewarded',
  };
}

export interface GoalEditPatch {
  title?: string;
  targetCount?: number;
  /** Replaces the line's labels; omit to keep them, fitted to the new count. */
  checkLabels?: string[];
  /** Replaces the template's weekdays; omit to keep them. Lines already written are never moved. */
  weekdays?: readonly number[];
  /** Whether the goal repeats from here on; omit to leave it as it is. */
  repeats?: boolean;
}

/** Whether a line is on the period of its cadence that holds `today`. */
export function isOnCurrentPeriod(
  entry: Pick<GoalEntry, 'cadence' | 'periodKey'>,
  today: DayKey,
): boolean {
  return periodKeyFor(entry.cadence, today) === entry.periodKey;
}

/** Whether a line still repeats: it was written from a template that has not been retired. */
export function isRecurring(goals: Pick<Goals, 'templates'>, entry: GoalEntry): boolean {
  return liveTemplateOf(goals, entry) !== undefined;
}

/**
 * Whether a line stands for its goal, so that editing or removing it reaches
 * past the page it is on (ADR 0012): the line on the current period, or, for
 * a recurring goal with no line there (a weekday it skips), its latest line.
 * Every other line is a past page, changed alone.
 */
export function managesGoal(
  goals: Pick<Goals, 'templates' | 'entries'>,
  entry: GoalEntry,
  today: DayKey,
): boolean {
  if (isOnCurrentPeriod(entry, today)) return true;
  const template = liveTemplateOf(goals, entry);
  if (!template || isPaused(template)) return false;
  return goals.entries.every(
    (e) =>
      e.templateId !== entry.templateId ||
      (!isOnCurrentPeriod(e, today) && e.periodKey <= entry.periodKey),
  );
}

function liveTemplateOf(
  goals: Pick<Goals, 'templates'>,
  entry: GoalEntry,
): GoalTemplate | undefined {
  if (!entry.templateId) return undefined;
  const template = goals.templates.find((t) => t.id === entry.templateId);
  return template?.retiredAt ? undefined : template;
}

/**
 * Save a line's edit. The line takes the title, check count and labels: a
 * blank title keeps the old one, existing marks survive a resize and labels
 * follow it. Where the line stands for its goal (`managesGoal`) the edit
 * reaches the goal too: what it changes on the line goes to the live template,
 * so future pages inherit it, along with the weekdays, and `repeats` stops the
 * goal or starts it. On any other line, a past page, the edit changes that
 * line alone, and a line kept from a stopped goal never writes its retired
 * template.
 */
export function updateGoal(
  goals: Goals,
  entryId: string,
  patch: GoalEditPatch,
  today: DayKey,
  now: Stamp,
): Goals {
  const entry = goals.entries.find((e) => e.id === entryId);
  if (!entry) return goals;

  const isManaging = managesGoal(goals, entry, today);
  const template = isManaging ? liveTemplateOf(goals, entry) : undefined;
  const edited = editedGoals(goals, entry, template, patch, now);
  if (!isManaging) return edited;

  const isRepeating = template !== undefined;
  if (patch.repeats === undefined || patch.repeats === isRepeating) return edited;
  return patch.repeats
    ? startRepeating(edited, entryId, patch.weekdays, now)
    : stopRepeating(edited, entryId, today, now);
}

function editedGoals(
  goals: Goals,
  entry: GoalEntry,
  template: GoalTemplate | undefined,
  patch: GoalEditPatch,
  now: Stamp,
): Goals {
  const title = patch.title?.trim() || entry.title;
  const targetCount = clampChecks(patch.targetCount ?? entry.checks.length);
  const checkLabels = fitCheckLabels(patch.checkLabels ?? entry.checkLabels, targetCount);

  const isResized = targetCount !== entry.checks.length;

  return {
    ...goals,
    entries: goals.entries.map((e) =>
      e.id === entry.id
        ? {
            ...e,
            title,
            checks: resizeChecks(e.checks, targetCount),
            ...(isResized ? { countAt: now } : {}),
            checkLabels,
            updatedAt: now,
          }
        : e,
    ),
    templates: template
      ? goals.templates.map((t) =>
          t.id === template.id ? editedTemplate(t, entry, patch, title, targetCount, now) : t,
        )
      : goals.templates,
  };
}

/**
 * A template after an edit to the line that stands for it. It takes the title and count
 * only where the edit changed them on the line, and new labels fitted to its
 * own count: a line may differ from its template (an older page, a count
 * changed since), and saving it must not write that difference back. An edit
 * that changes nothing on the template leaves it unstamped.
 */
function editedTemplate(
  template: GoalTemplate,
  line: GoalEntry,
  patch: GoalEditPatch,
  title: string,
  targetCount: number,
  now: Stamp,
): GoalTemplate {
  // Both fitted to the edited count, so a label written over a box the edit added counts.
  const isRelabeled =
    patch.checkLabels !== undefined &&
    !isSameJson(
      fitCheckLabels(patch.checkLabels, targetCount),
      fitCheckLabels(line.checkLabels, targetCount),
    );
  const count = targetCount === line.checks.length ? template.targetCount : targetCount;
  const edited = {
    title: title === line.title ? template.title : title,
    targetCount: count,
    checkLabels: fitCheckLabels(isRelabeled ? patch.checkLabels : template.checkLabels, count),
    weekdays: fitWeekdays(template.cadence, patch.weekdays ?? template.weekdays),
  };
  const isUnchanged =
    edited.title === template.title &&
    edited.targetCount === template.targetCount &&
    isSameJson(edited.checkLabels, template.checkLabels) &&
    isSameJson(edited.weekdays, template.weekdays);
  if (isUnchanged) return template;
  const isRecounted = edited.targetCount !== template.targetCount;
  return { ...template, ...edited, ...(isRecounted ? { countAt: now } : {}), updatedAt: now };
}

function isSameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Whether any box on a line carries a label. */
export function hasCheckLabels(checkLabels: string[] | undefined): boolean {
  return checkLabels?.some((label) => label.trim().length > 0) ?? false;
}

/**
 * Cross a line off the page, leaving a tombstone so no copy of it comes back.
 * Removing the line that stands for a recurring goal (`managesGoal`) also
 * retires its template, so it neither returns to this page nor appears on
 * future ones. Removing any other line, a past page's, takes that line off
 * and the goal keeps repeating. A template already retired keeps the moment it
 * was retired.
 */
export function removeGoal(goals: Goals, entryId: string, today: DayKey, now: Stamp): Goals {
  const entry = goals.entries.find((e) => e.id === entryId);
  if (!entry) return goals;

  const template = managesGoal(goals, entry, today) ? liveTemplateOf(goals, entry) : undefined;
  return {
    ...goals,
    entries: goals.entries.filter((e) => e.id !== entryId),
    tombstones: withTombstone(goals.tombstones, entryId, now),
    templates: template
      ? goals.templates.map((t) => (t.id === template.id ? retiredTemplate(t, today, now) : t))
      : goals.templates,
  };
}

/**
 * Stop a recurring goal without crossing its line off: the template is
 * retired, so it writes no more lines, while the line keeps its place, its
 * checks and its `templateId`. The line is stamped, and a stamped line is
 * never a ghost, so no merge drops it.
 */
export function stopRepeating(goals: Goals, entryId: string, today: DayKey, now: Stamp): Goals {
  const entry = goals.entries.find((e) => e.id === entryId);
  const template = entry && liveTemplateOf(goals, entry);
  if (!entry || !template) return goals;

  return {
    ...goals,
    templates: goals.templates.map((t) =>
      t.id === template.id ? retiredTemplate(t, today, now) : t,
    ),
    entries: goals.entries.map((e) => (e.id === entryId ? { ...e, updatedAt: now } : e)),
  };
}

function retiredTemplate(template: GoalTemplate, today: DayKey, now: Stamp): GoalTemplate {
  return { ...template, retiredAt: now, retiredOn: today, updatedAt: now };
}

const START_MARK = '~';

export function startedTemplateId(entryId: string, start: number): string {
  return `${entryId}${START_MARK}${start}`;
}

function startedFrom(templateId: string): string | undefined {
  const at = templateId.lastIndexOf(START_MARK);
  if (at <= 0 || !/^\d+$/.test(templateId.slice(at + 1))) return undefined;
  return templateId.slice(0, at);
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

export function startRepeating(
  goals: Goals,
  entryId: string,
  weekdays: readonly number[] | undefined,
  now: Stamp,
): Goals {
  const entry = goals.entries.find((e) => e.id === entryId);
  if (!entry) return goals;
  if (isRecurring(goals, entry)) return goals;

  const started = goals.templates.filter((t) => startedFrom(t.id) === entryId);
  const live = started.find((t) => !t.retiredAt);
  const template: GoalTemplate = {
    id: live?.id ?? startedTemplateId(entryId, started.length + 1),
    cadence: entry.cadence,
    title: entry.title,
    targetCount: entry.checks.length,
    countAt: entry.countAt,
    checkLabels: entry.checkLabels,
    weekdays: fitWeekdays(entry.cadence, weekdays),
    sortOrder: live?.sortOrder ?? entry.sortOrder,
    updatedAt: now,
  };

  return {
    ...goals,
    templates: live
      ? goals.templates.map((t) => (t.id === live.id ? template : t))
      : [...goals.templates, template],
    entries: goals.entries.map((e) =>
      e.id === entryId ? { ...e, templateId: template.id, updatedAt: now } : e,
    ),
  };
}

export function canSaveForLater(
  goals: Pick<Goals, 'templates'>,
  entry: GoalEntry,
  today: DayKey,
): boolean {
  return isOnCurrentPeriod(entry, today) && !isRecurring(goals, entry);
}

export function saveForLater(
  goals: Goals,
  entryId: string,
  patch: Pick<GoalEditPatch, 'title' | 'targetCount' | 'checkLabels'>,
  today: DayKey,
  now: Stamp,
): Goals {
  const entry = goals.entries.find((e) => e.id === entryId);
  if (!entry || !canSaveForLater(goals, entry, today)) return goals;
  return mapEntry(updateGoal(goals, entryId, patch, today, now), entryId, (e) => ({
    ...e,
    isSavedForLater: true,
    updatedAt: now,
  }));
}

export function isPaused(template: Pick<GoalTemplate, 'pausedAt' | 'unpausedAt'>): boolean {
  const { pausedAt, unpausedAt } = template;
  return pausedAt !== undefined && (unpausedAt === undefined || isEarlier(unpausedAt, pausedAt));
}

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

export function retireGoal(goals: Goals, templateId: string, today: DayKey, now: Stamp): Goals {
  const template = goals.templates.find((t) => t.id === templateId);
  if (!template || template.retiredAt) return goals;
  return {
    ...goals,
    templates: goals.templates.map((t) =>
      t.id === templateId ? retiredTemplate(t, today, now) : t,
    ),
  };
}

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
 * containing `today` gets suggestions. Nothing is
 * offered while its title is written on this period or while it is put off,
 * and a goal that both sources hold is offered once, as a carryover.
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

  const suggestions: Suggestion[] = carryoverSuggestions(goals, cadence, periodKey, taken);
  for (const carryover of suggestions) taken.add(titleKey(carryover.title));
  suggestions.push(...pausedSuggestions(goals, cadence, periodKey, taken));
  if (cadence === 'daily') {
    for (const paused of suggestions) taken.add(titleKey(paused.title));
    suggestions.push(...reminderSuggestions(goals, reminders, periodKey, taken));
  }
  return suggestions.filter((s) => !isPutOff(goals, suggestionSourceId(s), periodKey));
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
  taken: ReadonlySet<string>,
): PausedSuggestion[] {
  return goals.templates
    .filter(
      (t) =>
        t.cadence === cadence &&
        !t.retiredAt &&
        isPaused(t) &&
        repeatsOn(t, periodKey) &&
        !taken.has(titleKey(t.title)),
    )
    .sort((a, b) => a.sortOrder - b.sortOrder)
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

/**
 * Reminders: unfinished, titled, due by this day, the longest due first. A
 * reminder stops being offered once any entry is linked to it or it is
 * declined, and for the day once the line written from it is crossed off.
 */
function reminderSuggestions(
  goals: SuggestionSource,
  reminders: readonly Reminder[],
  periodKey: string,
  taken: ReadonlySet<string>,
): ReminderSuggestion[] {
  const declined = new Set(goals.declinedSuggestions);
  return reminders
    .filter(
      (r): r is DueReminder =>
        r.dueDay !== undefined &&
        r.dueDay <= periodKey &&
        !r.completed &&
        titleKey(r.title) !== '' &&
        !declined.has(r.id) &&
        !isLinked(goals, r.id, periodKey) &&
        !taken.has(titleKey(r.title)),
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

  const written = addGoal(
    goals,
    { cadence, periodKey, title, targetCount, checkLabels, repeats: false },
    now,
  );
  if (written === goals) return goals;

  const reminderId =
    suggestion.kind === 'carryover' ? suggestion.reminderId : suggestion.sourceReminderId;
  const line: GoalEntry = {
    ...written.entries[written.entries.length - 1],
    id: carriedEntryId(suggestionSourceId(suggestion), periodKey),
    ...(suggestion.kind === 'carryover' ? { carriedFrom: suggestion.sourceEntryId } : {}),
    ...(reminderId ? { reminderId } : {}),
  };
  return { ...written, entries: [...goals.entries, line] };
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

export function holdDecline(held: HeldDeclines, sourceId: string, now: Stamp): HeldDeclines {
  return { ...held, [sourceId]: now };
}

export function undoDecline(held: HeldDeclines, sourceId: string): HeldDeclines {
  if (!(sourceId in held)) return held;
  const { [sourceId]: _undone, ...rest } = held;
  return rest;
}

export function declinesDue(held: HeldDeclines, now: Stamp): string[] {
  return Object.keys(held)
    .filter((sourceId) => msUntilDeclineDue(held[sourceId], now) === 0)
    .sort();
}

export function msUntilNextDecline(held: HeldDeclines, now: Stamp): number | undefined {
  const waits = Object.values(held).map((since) => msUntilDeclineDue(since, now));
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
 * Move a line to `toIndex` in its period's section. Only the moved line is
 * written: its place becomes a number between its new neighbors', so every
 * other line keeps its stamp through a merge. On the period containing
 * `today` the move carries forward (ADR 0007): the line's template takes a
 * place between the templates of the recurring lines now around it, so the
 * next period materializes in the same order. A past page's order stays its
 * own. Neighbors whose places leave no room between them are renumbered 1….
 */
export function moveEntry(
  goals: Goals,
  entryId: string,
  toIndex: number,
  today: DayKey,
  now: Stamp,
): Goals {
  const moved = goals.entries.find((e) => e.id === entryId);
  if (!moved) return goals;

  const lines = entriesForPeriod(goals.entries, moved.periodKey);
  const to = Math.min(lines.length - 1, Math.max(0, toIndex));
  if (to === lines.indexOf(moved)) return goals;

  const reordered = lines.filter((e) => e !== moved);
  reordered.splice(to, 0, moved);
  const entries = rewritten(goals.entries, placedAmong(reordered, to, now));
  if (periodKeyFor(moved.cadence, today) !== moved.periodKey) return { ...goals, entries };

  // A retired template writes no more lines, so it neither takes a place nor marks one.
  const live = new Map(goals.templates.flatMap((t) => (t.retiredAt ? [] : [[t.id, t] as const])));
  const recurring = reordered.flatMap((e) => live.get(e.templateId ?? '') ?? []);
  const at = recurring.findIndex((t) => t.id === moved.templateId);
  if (at < 0) return { ...goals, entries };
  return {
    ...goals,
    entries,
    templates: rewritten(goals.templates, placedAmong(recurring, at, now)),
  };
}

const byId: KeyOf<GoalTemplate | GoalEntry> = { key: (x) => x.id, stamp: (x) => x.updatedAt };
const EPOCH_DAY: DayKey = EPOCH.slice(0, 10);

/**
 * Reconcile two copies of the goals, item by item (ADR 0005): templates and
 * entries each by id, the later write winning, crossed-off lines staying off.
 * A check count merges by its own stamp, whichever write is later, so a tap or
 * a rename from a copy that had not heard the count changed keeps its marks
 * and its title and loses only the old count. A template retired on either
 * copy stays retired from its first retirement, the moment and the day it fell
 * on, whichever write is later (ADR 0008). A line a stale device wrote for a
 * template after it was retired is dropped. A pause and an unpause each merge
 * by their own stamps, the later of the two deciding, and an untouched line a
 * stale device wrote for a period the goal was paused through is dropped. A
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
        return counted ? recounted(merged, counted.checks.length, counted.countAt) : merged;
      }),
    tombstones: entries.tombstones,
    ...(declinedSuggestions.length > 0 ? { declinedSuggestions } : {}),
    ...(Object.keys(putOffSuggestions).length > 0 ? { putOffSuggestions } : {}),
  };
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

/**
 * The pad as stored before a count carried its own stamp (store v4, pad file
 * 2 to 6, cloud layout 3 and earlier): each count is credited to its row's
 * last write, the latest it can have been set, so it stands against a copy
 * written earlier and yields to a count set since. An untouched row gains
 * nothing.
 */
export function stampCounts(goals: Goals): Goals {
  const stamped = <T extends Counted & { updatedAt: Stamp }>(row: T): T =>
    row.countAt !== undefined || row.updatedAt === EPOCH ? row : { ...row, countAt: row.updatedAt };
  return {
    ...goals,
    templates: goals.templates.map(stamped),
    entries: goals.entries.map(stamped),
  };
}

/**
 * The pad as persisted before stamps, brought into shape: everything stamped
 * legacy, counts included (ahead of a fresh seed, behind any real write), seed
 * templates and materialized lines given the ids every device shares,
 * retirements marked at the epoch, and its stars retired.
 */
export function upgradeLegacyGoals(legacy: LegacyGoals): Goals {
  const seedIds = new Set(seedGoals().templates.map((t) => t.id));
  const templateIds = new Map(
    legacy.templates.map((t) => {
      const seedId = seedTemplateId(t.cadence, t.sortOrder);
      return [t.id, seedIds.has(seedId) ? seedId : t.id];
    }),
  );

  const templates = legacy.templates.map(({ active, ...t }) => ({
    ...t,
    id: templateIds.get(t.id) ?? t.id,
    updatedAt: LEGACY,
    ...(active ? {} : { retiredAt: EPOCH, retiredOn: EPOCH_DAY }),
  }));
  const entries = legacy.entries.map((e) => {
    if (!e.templateId) return { ...e, updatedAt: LEGACY };
    const templateId = templateIds.get(e.templateId) ?? e.templateId;
    return {
      ...e,
      id: materializedEntryId(templateId, e.periodKey),
      templateId,
      updatedAt: LEGACY,
    };
  });
  return stampCounts(retireStars({ templates, entries, tombstones: {} }));
}

/**
 * The pad as persisted while the star ranked a line first in its section:
 * each period's lines renumbered 1… in that order, starred first, so the
 * stored sortOrder alone keeps what was visible. Stamps are untouched.
 */
export function retireStars(goals: StarredGoals): Goals {
  const byPeriod = new Map<string, StarredGoalEntry[]>();
  for (const e of goals.entries) {
    byPeriod.set(e.periodKey, [...(byPeriod.get(e.periodKey) ?? []), e]);
  }
  const sortOrders = new Map<string, number>();
  for (const lines of byPeriod.values()) {
    lines.sort(byStarredOrder).forEach((e, i) => sortOrders.set(e.id, i + 1));
  }
  return {
    ...goals,
    entries: goals.entries.map(({ starred: _starred, ...e }) => ({
      ...e,
      sortOrder: sortOrders.get(e.id) ?? e.sortOrder,
    })),
  };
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

interface Counted {
  countAt?: Stamp;
}

function byIdOf<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

/** Whether `a`'s count was set after `b`'s; a count with no stamp stands from the epoch. */
function isCountedLater(a: Counted, b: Counted): boolean {
  return isEarlier(b.countAt ?? EPOCH, a.countAt ?? EPOCH);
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

/** A line with the count another copy set: its marks kept as far as they fit, its labels fitted. */
function recounted(entry: GoalEntry, count: number, countAt: Stamp | undefined): GoalEntry {
  return {
    ...entry,
    checks: resizeChecks(entry.checks, count),
    countAt,
    checkLabels: fitCheckLabels(entry.checkLabels, count),
  };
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

/** Whether stamp `a` is before `b`; the same moment written two ways orders by its text. */
function isEarlier(a: Stamp, b: Stamp): boolean {
  const gap = Date.parse(a) - Date.parse(b);
  return gap < 0 || (gap === 0 && a < b);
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

/** The latest period of a cadence before `periodKey` that has any line written on it. */
function latestPeriodBefore(
  entries: GoalEntry[],
  cadence: Cadence,
  periodKey: string,
): string | undefined {
  let latest: string | undefined;
  for (const e of entries) {
    if (e.cadence !== cadence || e.periodKey >= periodKey || !isOnPage(e)) continue;
    if (latest === undefined || e.periodKey > latest) latest = e.periodKey;
  }
  return latest;
}

/** Two titles are the same goal when they match ignoring case and surrounding space. */
function titleKey(title: string): string {
  return title.trim().toLowerCase();
}

function mapEntry(goals: Goals, entryId: string, update: (e: GoalEntry) => GoalEntry): Goals {
  if (!goals.entries.some((e) => e.id === entryId)) return goals;
  return {
    ...goals,
    entries: goals.entries.map((e) => (e.id === entryId ? update(e) : e)),
  };
}

function withoutSettling(settling: Rewards['settling'], periodKey: string): Rewards['settling'] {
  const { [periodKey]: _settled, ...rest } = settling;
  return rest;
}

/** A check count brought within what a line can hold: one to `MAX_CHECKS`. */
export function clampChecks(targetCount: number): number {
  return Math.min(MAX_CHECKS, Math.max(1, targetCount));
}

function emptyChecks(targetCount: number): CheckState[] {
  return Array.from({ length: clampChecks(targetCount) }, () => 'empty' as CheckState);
}

function resizeChecks(checks: CheckState[], targetCount: number): CheckState[] {
  if (targetCount <= checks.length) return checks.slice(0, targetCount);
  return [...checks, ...emptyChecks(targetCount - checks.length)];
}

/**
 * Labels are positional, one per check: trimmed and capped, trailing ones
 * dropped by a shrink, new boxes left blank by a grow. A one-check line has
 * none, and a line with nothing written over any box stores none.
 */
function fitCheckLabels(labels: string[] | undefined, targetCount: number): string[] | undefined {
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
function fitWeekdays(
  cadence: Cadence,
  weekdays: readonly number[] | undefined,
): number[] | undefined {
  if (cadence !== 'daily' || !weekdays) return undefined;
  const fitted = EVERY_WEEKDAY.filter((day) => weekdays.includes(day));
  return fitted.length === 0 || fitted.length === EVERY_WEEKDAY.length ? undefined : fitted;
}

/** Whether a template writes a line on this period: a daily one only on the weekdays it names. */
function repeatsOn(template: GoalTemplate, periodKey: string): boolean {
  if (template.cadence !== 'daily' || !template.weekdays?.length) return true;
  return template.weekdays.includes(weekdayOf(periodKey));
}

function cycleState(state: CheckState): CheckState {
  switch (state) {
    case 'empty':
      return 'done';
    case 'done':
      return 'missed';
    case 'missed':
      return 'empty';
  }
}

function bySortOrder(a: GoalEntry, b: GoalEntry): number {
  return a.sortOrder - b.sortOrder;
}

/** How a section read while the star was drawn: starred lines first, then stored order. */
function byStarredOrder(a: StarredGoalEntry, b: StarredGoalEntry): number {
  if (Boolean(a.starred) !== Boolean(b.starred)) return a.starred ? -1 : 1;
  return bySortOrder(a, b);
}

type Placed = { id: string; sortOrder: number; updatedAt: Stamp };

/**
 * The writes that make `ordered` read in the order given, `ordered[at]` being
 * the one out of place: its place alone, set between its neighbors', or every
 * place renumbered 1… when the neighbors' leave no room. Keyed by id.
 */
function placedAmong<T extends Placed>(ordered: T[], at: number, now: Stamp): Map<string, T> {
  const place = placeBetween(
    ordered[at - 1]?.sortOrder,
    ordered[at].sortOrder,
    ordered[at + 1]?.sortOrder,
  );
  const writes = new Map<string, T>();
  ordered.forEach((item, i) => {
    const sortOrder = place === undefined ? i + 1 : i === at ? place : item.sortOrder;
    if (sortOrder !== item.sortOrder) writes.set(item.id, { ...item, sortOrder, updatedAt: now });
  });
  return writes;
}

/** A place strictly between two neighbors': `current` when it already is one, undefined when there is none. */
function placeBetween(
  before: number | undefined,
  current: number,
  after: number | undefined,
): number | undefined {
  const fits = (place: number) =>
    (before === undefined || before < place) && (after === undefined || place < after);
  if (fits(current)) return current;
  if (before === undefined) return (after ?? 1) - 1;
  const place = after === undefined ? before + 1 : (before + after) / 2;
  return fits(place) ? place : undefined;
}

/** `items` with each written item in place of the one it replaces; the same array when nothing was written. */
function rewritten<T extends { id: string }>(items: T[], writes: Map<string, T>): T[] {
  return writes.size === 0 ? items : items.map((item) => writes.get(item.id) ?? item);
}

function nextSortOrder(items: { sortOrder: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1;
}

const isCadence = isOneOf(CADENCES);
const isCheckState = isOneOf(CHECK_STATES);
const isOptionalString = isOptional(isString);
const isOptionalStrings = isOptional(isArrayOf(isString));
export const isPutOffSuggestions = isOptional(isRecordOf(isString));
const isOptionalBoolean = isOptional(isBoolean);
const isOptionalTimestamp = isOptional(isTimestamp);
const isOptionalDayKey = isOptional(isDayKey);
const isOptionalWeekdays = isOptional(isArrayOf(isWeekday));

/** Goals as they arrive from a file — a pad file, a cloud file — in the current shape. */
export function isGoals(value: unknown): value is Goals {
  return (
    isRecord(value) &&
    isArrayOf(isGoalTemplate)(value.templates) &&
    isArrayOf(isGoalEntry)(value.entries) &&
    isTombstones(value.tombstones) &&
    isOptionalStrings(value.declinedSuggestions) &&
    isPutOffSuggestions(value.putOffSuggestions)
  );
}

/** Goals as a schema 1 pad file held them: `active` instead of `retiredAt`, no stamps, no tombstones. */
export function isLegacyGoals(value: unknown): value is LegacyGoals {
  return (
    isRecord(value) &&
    isArrayOf(isLegacyGoalTemplate)(value.templates) &&
    isArrayOf(isLegacyGoalEntry)(value.entries)
  );
}

export function isGoalTemplate(value: unknown): value is GoalTemplate {
  return (
    isRecord(value) &&
    hasTemplateFields(value) &&
    isOptionalWeekdays(value.weekdays) &&
    isOptionalTimestamp(value.countAt) &&
    isOptionalTimestamp(value.retiredAt) &&
    isOptionalDayKey(value.retiredOn) &&
    isOptionalTimestamp(value.pausedAt) &&
    isOptionalString(value.pausedIn) &&
    isOptionalTimestamp(value.unpausedAt) &&
    isOptionalString(value.unpausedIn) &&
    isTimestamp(value.updatedAt)
  );
}

export function isGoalEntry(value: unknown): value is GoalEntry {
  return (
    isRecord(value) &&
    hasEntryFields(value) &&
    isOptionalTimestamp(value.countAt) &&
    isOptionalString(value.carriedFrom) &&
    isOptionalString(value.reminderId) &&
    isOptionalBoolean(value.isSavedForLater) &&
    isOptionalBoolean(value.isPaused) &&
    isTimestamp(value.updatedAt)
  );
}

function isLegacyGoalTemplate(value: unknown): value is LegacyGoalTemplate {
  return isRecord(value) && hasTemplateFields(value) && isBoolean(value.active);
}

function isLegacyGoalEntry(value: unknown): value is LegacyGoalEntry {
  return isRecord(value) && hasEntryFields(value);
}

/** The fields a template has had in every schema. */
function hasTemplateFields(value: Record<string, unknown>): boolean {
  return (
    isString(value.id) &&
    isCadence(value.cadence) &&
    isString(value.title) &&
    isNumber(value.targetCount) &&
    isOptionalStrings(value.checkLabels) &&
    isNumber(value.sortOrder)
  );
}

/** The fields an entry has had in every schema, and the star a file written while it was drawn carries. */
function hasEntryFields(value: Record<string, unknown>): boolean {
  return (
    isString(value.id) &&
    isOptionalString(value.templateId) &&
    isCadence(value.cadence) &&
    isString(value.periodKey) &&
    isString(value.title) &&
    isArrayOf(isCheckState)(value.checks) &&
    isOptionalStrings(value.checkLabels) &&
    isOptionalBoolean(value.starred) &&
    isNumber(value.sortOrder)
  );
}

function isWeekday(value: unknown): value is number {
  return EVERY_WEEKDAY.includes(value as number);
}
