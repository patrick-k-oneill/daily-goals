import { isDayKey } from '@/lib/dates';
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
import { isTombstones } from '@/lib/merge';

import {
  CADENCES,
  CHECK_STATES,
  type GoalEntry,
  type GoalTemplate,
  type Goals,
  type LegacyGoalEntry,
  type LegacyGoals,
  type LegacyGoalTemplate,
} from '../types';
import { EVERY_WEEKDAY } from './checks';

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
    isOptionalBoolean(value.writtenByWidget) &&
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
