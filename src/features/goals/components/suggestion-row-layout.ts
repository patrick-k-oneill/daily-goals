import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Spacing } from '@/constants/theme';

/** The least width and height of an action at 100%: a full tap target. It grows with the text. */
export const SUGGESTION_ACTION_SIZE = MIN_TAP_TARGET;

export const SUGGESTION_GAP = Spacing.two;

/** The room a suggestion's title needs beside its actions at 100%; with less, they move under it. */
const MIN_TITLE_WIDTH = 120;

const ACTION_COUNT = 3;

export type SuggestionRowLayout = 'inline' | 'stacked';

export function suggestionRowLayout(rowWidth: number, scale: number): SuggestionRowLayout {
  if (rowWidth <= 0) return 'inline';
  const actionsWidth = ACTION_COUNT * (SUGGESTION_ACTION_SIZE * scale + SUGGESTION_GAP);
  return actionsWidth + MIN_TITLE_WIDTH * scale <= rowWidth ? 'inline' : 'stacked';
}
