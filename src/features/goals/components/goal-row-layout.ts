import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Spacing } from '@/constants/theme';

import type { GoalEntry } from '../types';

/** The pad checkbox's side at 100%; it grows with the text size and rows are fitted around it. */
export const CHECK_BOX_SIZE = 28;
export const CHECK_BOX_GAP = Spacing.one;
export const STACKED_LINE_GAP = Spacing.one;
/** A check label's 10pt type runs about this wide per character. */
const LABEL_CHAR_WIDTH = 6;

/**
 * Minimum room a title needs before inline is worth it. 160 makes 7-check
 * goals stack at true phone widths (402pt iPhone rows ≈ 344pt) while
 * everything seeded stays inline in the pad-width column (rows ≈ 598pt).
 */
export const MIN_INLINE_TITLE_WIDTH = 160;

export type GoalRowLayout = 'inline' | 'stacked';

/** What the fit rule reads off a row: its checks and any labels over them. */
export type RowChecks = Pick<GoalEntry, 'checks' | 'checkLabels'>;

/** A column is its box, or its label when that runs wider. */
function checkColumnWidth(label: string | undefined): number {
  return Math.max(CHECK_BOX_SIZE, (label?.length ?? 0) * LABEL_CHAR_WIDTH);
}

function checksGroupWidth({ checks, checkLabels }: RowChecks): number {
  const columns = checks.reduce((sum, _, i) => sum + checkColumnWidth(checkLabels?.[i]), 0);
  return columns + Math.max(0, checks.length - 1) * CHECK_BOX_GAP;
}

/**
 * Inline keeps checks · title on one ruled line; stacked puts the
 * title on line 1 and the checks group on line 2. An unmeasured row
 * (width ≤ 0) stays inline — the desktop default — until onLayout reports.
 */
export function goalRowLayout(rowWidth: number, row: RowChecks): GoalRowLayout {
  if (rowWidth <= 0) return 'inline';
  return checksGroupWidth(row) + MIN_INLINE_TITLE_WIDTH <= rowWidth ? 'inline' : 'stacked';
}

/**
 * One rhythm per section: if any multi-check row must stack at this width,
 * every multi-check row in the list stacks with it, so adjacent lines never
 * flip between checks-first and title-first. Single-check rows stay inline.
 */
export function goalListLayouts(rowWidth: number, rows: RowChecks[]): GoalRowLayout[] {
  const multi = (row: RowChecks) => row.checks.length >= 2;
  const anyStacked = rows.some((row) => multi(row) && goalRowLayout(rowWidth, row) === 'stacked');
  return rows.map((row) => (multi(row) && anyStacked ? 'stacked' : 'inline'));
}

export interface CheckTapPlace {
  index: number;
  count: number;
  groupWidth: number;
  boxSide: number;
  labeled: boolean;
  underTitle: boolean;
}

export interface CheckTapReach {
  above: number;
  below: number;
}

const WRAP_TOLERANCE = 0.01;

export function checkTapReach({
  index,
  count,
  groupWidth,
  boxSide,
  labeled,
  underTitle,
}: CheckTapPlace): CheckTapReach {
  const reach = Math.max(0, (MIN_TAP_TARGET - boxSide) / 2);
  if (labeled) return { above: reach, below: reach };
  const top = underTitle ? Math.min(reach, STACKED_LINE_GAP / 2) : reach;
  if (groupWidth <= 0) return { above: top, below: reach };
  const perLine = Math.max(
    1,
    Math.floor((groupWidth + CHECK_BOX_GAP + WRAP_TOLERANCE) / (boxSide + CHECK_BOX_GAP)),
  );
  const line = Math.floor(index / perLine);
  const lastLine = Math.floor((count - 1) / perLine);
  const meet = Math.min(reach, CHECK_BOX_GAP / 2);
  return {
    above: line === 0 ? top : meet,
    below: line === lastLine ? reach : meet,
  };
}
