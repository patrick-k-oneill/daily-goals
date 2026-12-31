import type { Cadence } from '../types';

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

export function seedTemplateId(cadence: Cadence, sortOrder: number): string {
  return `seed:${cadence}:${sortOrder}`;
}

const START_MARK = '~';

export function startedTemplateId(entryId: string, start: number): string {
  return `${entryId}${START_MARK}${start}`;
}

export function startedFrom(templateId: string): string | undefined {
  const at = templateId.lastIndexOf(START_MARK);
  if (at <= 0 || !/^\d+$/.test(templateId.slice(at + 1))) return undefined;
  return templateId.slice(0, at);
}
