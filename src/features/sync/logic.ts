import type { PadData } from '@/features/backup/types';
import {
  isGoalEntry,
  isGoalTemplate,
  isPutOffSuggestions,
  retireStars,
  stampCounts,
} from '@/features/goals/logic';
import type { GoalEntry, GoalTemplate, Goals } from '@/features/goals/types';
import { isGratitudeEntries } from '@/features/gratitude/logic';
import type { GratitudeEntries } from '@/features/gratitude/types';
import { addDays, yearKeyOf, type DayKey } from '@/lib/dates';
import {
  isArrayOf,
  isNumber,
  isOptional,
  isRecord,
  isString,
  parseJson,
  type Guard,
} from '@/lib/guards';
import { canonicalJson, isTombstones, type Stamp, type Tombstones } from '@/lib/merge';

import type { CloudFiles, CloudPad, SyncPhase } from './types';

/**
 * Bump when the cloud layout changes; an older app leaves a newer file alone.
 * Layout 3 keeps declined suggestions in the goals index: an app on layout 2
 * would merge the index and write it back without them, so it must not read it.
 * Layout 4 records a retirement's day on its template and gives a check count
 * its own stamp: an app on layout 3 judges ghost lines by its own time zone
 * and merges a count with the whole row, so it must not read these files
 * either. Layout 5 keeps put-off suggestions in the goals index and lines saved
 * for later among the entries: an app on layout 4 would drop the first and
 * draw the second on their pages. Layout 6 keeps a goal's pause on its
 * template and the line it was paused from among the entries: an app on
 * layout 5 would write the index back without the pause and draw the line.
 */
export const CLOUD_SCHEMA_VERSION = 6;
/** The last layout whose goal lines carry a star. */
const LAST_STARRED_CLOUD_SCHEMA_VERSION = 1;
/** The last layout whose check counts carry no stamp of their own. */
const LAST_UNCOUNTED_CLOUD_SCHEMA_VERSION = 3;

const GOALS_INDEX = 'goals/index.json';
const GRATITUDE_INDEX = 'gratitude/index.json';
const YEAR_FILE = /^(goals|gratitude)\/entries-(\d{4})\.json$/;
const COPY = /^(.+)@\d+$/;

/**
 * The pad laid out as cloud files (ADR 0006): each feature's index holds what
 * is small and slow to change, and each year's entries sit in their own file,
 * so a check tap rewrites one year, never the whole history. The text is
 * canonical — items sorted by key, object keys sorted — so two devices holding
 * the same pad write the same bytes and see nothing to push.
 */
export function splitPad(pad: PadData): CloudFiles {
  return layOut(pad, (text) => text());
}

export type PadSplitter = (pad: PadData, today: DayKey) => CloudFiles;

export const NEW_YEAR_OVERLAP_DAYS = 14;

export function padSplitter(): PadSplitter {
  let kept = new Map<string, { items: readonly unknown[]; text: string }>();
  return (pad, today) => {
    const live = liveYears(today);
    const previous = kept;
    kept = new Map();
    return layOut(pad, (text, path, year, items) => {
      const last = previous.get(path);
      const reused = last && !live.includes(year) && sameItems(last.items, items);
      const yearText = reused ? last.text : text();
      kept.set(path, { items, text: yearText });
      return yearText;
    });
  };
}

type YearText = (
  text: () => string,
  path: string,
  year: string,
  items: readonly unknown[],
) => string;

function layOut(pad: PadData, yearText: YearText): CloudFiles {
  const files: CloudFiles = {};
  const fileText = (body: Record<string, unknown>) =>
    canonicalJson({ schemaVersion: CLOUD_SCHEMA_VERSION, ...body });

  files[GOALS_INDEX] = fileText({
    templates: sortById(pad.goals.templates),
    tombstones: pad.goals.tombstones,
    ...declined(pad.goals.declinedSuggestions),
    ...putOff(pad.goals.putOffSuggestions),
  });
  for (const [year, entries] of byYear(pad.goals.entries, (e) => e.periodKey)) {
    const path = yearPath('goals', year);
    files[path] = yearText(() => fileText({ entries: sortById(entries) }), path, year, entries);
  }
  files[GRATITUDE_INDEX] = fileText({ tombstones: pad.gratitude.tombstones });
  for (const [year, mornings] of byYear(Object.values(pad.gratitude.entries), (e) => e.forDate)) {
    const path = yearPath('gratitude', year);
    const text = () =>
      fileText({ entries: Object.fromEntries(mornings.map((m) => [m.forDate, m])) });
    files[path] = yearText(text, path, year, mornings);
  }
  return files;
}

function liveYears(today: DayKey): string[] {
  const year = yearKeyOf(today);
  const ahead = yearKeyOf(addDays(today, NEW_YEAR_OVERLAP_DAYS));
  const behind = yearKeyOf(addDays(today, -NEW_YEAR_OVERLAP_DAYS));
  if (ahead !== year) return [year, ahead];
  if (behind !== year) return [behind, year];
  return [];
}

function sameItems(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

/**
 * The pad the cloud files hold. A file that is missing holds nothing; one that
 * is damaged or from a newer app is unreadable — it contributes nothing and is
 * never overwritten. Paths outside the layout are neither read nor written;
 * the `events.json` of a layout that held upcoming events is one of them.
 */
export function joinPad(files: CloudFiles): CloudPad {
  const unreadable: string[] = [];
  const read = <T>(path: string, guard: Guard<T>): (CloudFile & T) | undefined => {
    const text = files[path];
    if (text === undefined) return undefined;
    const body = readFile(text, guard);
    if (body === undefined) unreadable.push(path);
    return body;
  };

  const goalsIndex = read(GOALS_INDEX, isGoalsIndex);
  const gratitudeIndex = read(GRATITUDE_INDEX, isGratitudeIndex);
  const entries: GoalEntry[] = [];
  const mornings: GratitudeEntries = {};
  for (const path of Object.keys(files).sort()) {
    const match = YEAR_FILE.exec(path);
    if (!match) continue;
    if (match[1] === 'goals') entries.push(...yearEntries(read(path, isGoalsYear)));
    else Object.assign(mornings, read(path, isGratitudeYear)?.entries ?? {});
  }

  return {
    pad: {
      goals: {
        templates: indexTemplates(goalsIndex),
        entries: sortById(entries),
        tombstones: goalsIndex?.tombstones ?? {},
        ...declined(goalsIndex?.declinedSuggestions),
        ...putOff(goalsIndex?.putOffSuggestions),
      },
      gratitude: { entries: mornings, tombstones: gratitudeIndex?.tombstones ?? {} },
    },
    unreadable,
  };
}

/**
 * iCloud keeps every version of a file two devices wrote at once; the device
 * reads them all, the extra ones as `path@n`. Each copy is merged in like any
 * other device's pad, so it doesn't matter which version iCloud kept.
 */
export function separateCopies(files: CloudFiles): { current: CloudFiles; copies: CloudFiles[] } {
  const current: CloudFiles = {};
  const copies: CloudFiles[] = [];
  for (const [path, text] of Object.entries(files)) {
    const copy = COPY.exec(path);
    if (copy) copies.push({ [copy[1]]: text });
    else current[path] = text;
  }
  return { current, copies };
}

/** The paths whose text the cloud doesn't hold yet — never one it couldn't read. */
export function changedPaths(
  cloud: CloudFiles,
  next: CloudFiles,
  unreadable: readonly string[],
): string[] {
  const skip = new Set(unreadable);
  return Object.keys(next)
    .filter((path) => next[path] !== cloud[path] && !skip.has(path))
    .sort();
}

/** The Settings line on where sync stands: its wording, and the time of day it ends on once the pad has synced. */
export interface SyncLine {
  text: string;
  time?: string;
}

/**
 * Where sync stands, for Settings. Once the pad has synced the line keeps
 * saying when, through every later run: only its time changes.
 */
export function describeSync(
  phase: SyncPhase,
  lastSyncedAt: Stamp | null,
  problem: string | null,
): SyncLine {
  switch (phase) {
    case 'starting':
      return { text: 'Checking iCloud…' };
    case 'syncing':
    case 'synced':
      if (lastSyncedAt) return { text: 'Synced with iCloud at', time: formatTime(lastSyncedAt) };
      return { text: phase === 'syncing' ? 'Syncing with iCloud…' : 'Synced with iCloud' };
    case 'unavailable':
      return { text: 'Not synced. Sign in to iCloud to keep this pad on every device.' };
    case 'error':
      return { text: `Couldn’t sync with iCloud: ${problem ?? 'unknown problem'}` };
  }
}

/** Every cloud file opens with the layout version it was written under. */
interface CloudFile {
  schemaVersion: number;
}

interface GoalsIndex {
  templates: GoalTemplate[];
  tombstones: Tombstones;
  declinedSuggestions?: string[];
  putOffSuggestions?: Record<string, string>;
}

interface GoalsYear {
  entries: GoalEntry[];
}

interface GratitudeIndex {
  tombstones: Tombstones;
}

interface GratitudeYear {
  entries: GratitudeEntries;
}

function isGoalsIndex(value: unknown): value is GoalsIndex {
  return (
    isRecord(value) &&
    isArrayOf(isGoalTemplate)(value.templates) &&
    isTombstones(value.tombstones) &&
    isOptional(isArrayOf(isString))(value.declinedSuggestions) &&
    isPutOffSuggestions(value.putOffSuggestions)
  );
}

function isGoalsYear(value: unknown): value is GoalsYear {
  return isRecord(value) && isArrayOf(isGoalEntry)(value.entries);
}

function isGratitudeIndex(value: unknown): value is GratitudeIndex {
  return isRecord(value) && isTombstones(value.tombstones);
}

function isGratitudeYear(value: unknown): value is GratitudeYear {
  return isRecord(value) && isGratitudeEntries(value.entries);
}

function isCloudFile(value: unknown): value is CloudFile {
  return isRecord(value) && isNumber(value.schemaVersion);
}

function readFile<T>(text: string, guard: Guard<T>): (CloudFile & T) | undefined {
  const body = parseJson(text);
  if (!isCloudFile(body) || body.schemaVersion > CLOUD_SCHEMA_VERSION) return undefined;
  return guard(body) ? body : undefined;
}

/**
 * A year's lines in the current shape. A file from the starred layout keeps
 * its starred-first order by sortOrder alone; every line of a period sits in
 * one year's file, so the period is renumbered whole.
 */
function yearEntries(year: (CloudFile & GoalsYear) | undefined): GoalEntry[] {
  if (!year) return [];
  if (year.schemaVersion > LAST_UNCOUNTED_CLOUD_SCHEMA_VERSION) return year.entries;
  const unstarred =
    year.schemaVersion > LAST_STARRED_CLOUD_SCHEMA_VERSION
      ? year.entries
      : retireStars({ templates: [], entries: year.entries, tombstones: {} }).entries;
  return stampCounts({ templates: [], entries: unstarred, tombstones: {} }).entries;
}

/** The index's templates in the current shape: one from before counts were stamped has them stamped. */
function indexTemplates(index: (CloudFile & GoalsIndex) | undefined): GoalTemplate[] {
  if (!index) return [];
  if (index.schemaVersion > LAST_UNCOUNTED_CLOUD_SCHEMA_VERSION) return index.templates;
  return stampCounts({ templates: index.templates, entries: [], tombstones: {} }).templates;
}

/** The declined suggestions as the goals hold them: sorted, and absent when there are none. */
function declined(sourceEntryIds: string[] | undefined): { declinedSuggestions?: string[] } {
  return sourceEntryIds?.length ? { declinedSuggestions: [...sourceEntryIds].sort() } : {};
}

function putOff(putOffSuggestions: Goals['putOffSuggestions']): Pick<Goals, 'putOffSuggestions'> {
  return putOffSuggestions && Object.keys(putOffSuggestions).length > 0
    ? { putOffSuggestions }
    : {};
}

function yearPath(feature: 'goals' | 'gratitude', year: string): string {
  return `${feature}/entries-${year}.json`;
}

/** Items grouped by the year their day key starts with; period keys of every cadence start with one. */
function byYear<T>(items: T[], dayOf: (item: T) => string): Map<string, T[]> {
  const years = new Map<string, T[]>();
  for (const item of items) {
    const year = dayOf(item).slice(0, 4);
    const list = years.get(year);
    if (list) list.push(item);
    else years.set(year, [item]);
  }
  return years;
}

function sortById<T extends { id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function formatTime(stamp: Stamp): string {
  return new Date(stamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
