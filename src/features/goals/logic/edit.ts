import type { DayKey } from '@/lib/dates';
import { newId } from '@/lib/id';
import { withTombstone, type Stamp } from '@/lib/merge';

import type { Cadence, GoalEntry, GoalTemplate, Goals } from '../types';
import {
  clampChecks,
  cycleState,
  emptyChecks,
  EVERY_WEEKDAY,
  fitCheckLabels,
  fitWeekdays,
  repeatsOn,
  resizeChecks,
} from './checks';
import { materializedEntryId, startedFrom, startedTemplateId } from './ids';
import { canRepeatOn, isOnCurrentPeriod, isPaused, isWaiting, writtenTemplateIds } from './period';

export interface GoalDraft {
  title: string;
  targetCount: number;
  /** One per check by position; the core trims, caps and fits them on save. */
  checkLabels: string[];
  /** The ISO weekdays a repeating daily goal is written on; the core ignores them elsewhere. */
  weekdays: readonly number[];
  /** On, the goal is written again every new period. */
  repeats: boolean;
}

export const BLANK_GOAL_DRAFT: GoalDraft = {
  title: '',
  targetCount: 1,
  checkLabels: [],
  weekdays: EVERY_WEEKDAY,
  repeats: false,
};

/** Omitted labels mean none; omitted weekdays, or all of them, mean every day. */
export type AddGoalInput = Pick<GoalDraft, 'title' | 'targetCount' | 'repeats'> &
  Partial<GoalDraft> & { cadence: Cadence; periodKey: string };

/**
 * Write a new line at the bottom of a period's section. A blank title writes
 * nothing. On a past page the line is a one-off (ADR 0012). A repeating daily
 * goal whose weekdays exclude this period only gains its template; its first
 * line waits for the next day it names.
 */
export function addGoal(goals: Goals, input: AddGoalInput, today: DayKey, now: Stamp): Goals {
  const repeats = input.repeats && canRepeatOn(input.cadence, input.periodKey, today);
  return writeGoal(goals, { ...input, repeats }, now);
}

export function writeGoal(goals: Goals, input: AddGoalInput, now: Stamp): Goals {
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

/** An omitted field is kept; new weekdays never move a line already written. */
export type GoalEditPatch = Partial<GoalDraft>;

export interface LineEditForm {
  draft: GoalDraft;
  canRepeat: boolean;
  stopsGoal: boolean;
  canSaveForLater: boolean;
}

export function lineEditForm(
  goals: Pick<Goals, 'templates' | 'entries'>,
  entry: GoalEntry,
  today: DayKey,
): LineEditForm {
  const template = goals.templates.find((t) => t.id === entry.templateId);
  return {
    draft: {
      title: entry.title,
      targetCount: entry.checks.length,
      checkLabels: entry.checkLabels ?? [],
      weekdays: template?.weekdays ?? EVERY_WEEKDAY,
      repeats: isRecurring(goals, entry),
    },
    canRepeat: managesGoal(goals, entry, today),
    stopsGoal: templateStoppedByRemoving(goals, entry, today) !== undefined,
    canSaveForLater: canSaveForLater(goals, entry, today),
  };
}

function templateStoppedByRemoving(
  goals: Pick<Goals, 'templates' | 'entries'>,
  entry: GoalEntry,
  today: DayKey,
): GoalTemplate | undefined {
  return managesGoal(goals, entry, today) ? liveTemplateOf(goals, entry) : undefined;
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

export function liveTemplateOf(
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
  return withTemplateFields(
    template,
    {
      title: title === line.title ? template.title : title,
      targetCount: count,
      checkLabels: isRelabeled ? patch.checkLabels : template.checkLabels,
      weekdays: patch.weekdays ?? template.weekdays,
    },
    now,
  );
}

interface TemplateFields {
  title: string;
  targetCount: number;
  checkLabels: string[] | undefined;
  weekdays: readonly number[] | undefined;
}

/**
 * A template given new fields, its labels and weekdays fitted to them. It is
 * returned as it was when nothing differs; otherwise stamped, and its count
 * stamped too when the count changed.
 */
function withTemplateFields(
  template: GoalTemplate,
  fields: TemplateFields,
  now: Stamp,
): GoalTemplate {
  const edited = {
    title: fields.title,
    targetCount: fields.targetCount,
    checkLabels: fitCheckLabels(fields.checkLabels, fields.targetCount),
    weekdays: fitWeekdays(template.cadence, fields.weekdays),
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

  const template = templateStoppedByRemoving(goals, entry, today);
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

/**
 * Save an edit to a waiting goal: a live daily template no page holds a line
 * of yet. It has no line to stand for it, so its waiting line edits the
 * template itself. A blank title keeps the old one; `repeats: false` retires
 * it. Any other template is left alone.
 */
export function updateWaitingGoal(
  goals: Goals,
  templateId: string,
  patch: GoalEditPatch,
  today: DayKey,
  now: Stamp,
): Goals {
  const template = waitingTemplate(goals, templateId, today);
  if (!template) return goals;
  if (patch.repeats === false) return removeWaitingGoal(goals, templateId, today, now);

  const updated = withTemplateFields(
    template,
    {
      title: patch.title?.trim() || template.title,
      targetCount: clampChecks(patch.targetCount ?? template.targetCount),
      checkLabels: patch.checkLabels ?? template.checkLabels,
      weekdays: patch.weekdays ?? template.weekdays,
    },
    now,
  );
  if (updated === template) return goals;
  return { ...goals, templates: goals.templates.map((t) => (t.id === templateId ? updated : t)) };
}

/** Stop a waiting goal before its first line is written: its template is retired (ADR 0008). */
export function removeWaitingGoal(
  goals: Goals,
  templateId: string,
  today: DayKey,
  now: Stamp,
): Goals {
  return waitingTemplate(goals, templateId, today)
    ? retireGoal(goals, templateId, today, now)
    : goals;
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

function waitingTemplate(
  goals: Goals,
  templateId: string,
  today: DayKey,
): GoalTemplate | undefined {
  const template = goals.templates.find((t) => t.id === templateId);
  return template && isWaiting(template, writtenTemplateIds(goals), today) ? template : undefined;
}

function retiredTemplate(template: GoalTemplate, today: DayKey, now: Stamp): GoalTemplate {
  return { ...template, retiredAt: now, retiredOn: today, updatedAt: now };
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

export function mapEntry(
  goals: Goals,
  entryId: string,
  update: (e: GoalEntry) => GoalEntry,
): Goals {
  if (!goals.entries.some((e) => e.id === entryId)) return goals;
  return {
    ...goals,
    entries: goals.entries.map((e) => (e.id === entryId ? update(e) : e)),
  };
}

function nextSortOrder(items: { sortOrder: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1;
}
