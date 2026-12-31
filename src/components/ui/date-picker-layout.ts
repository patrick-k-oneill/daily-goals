export const DAY_MARK_SIZE = 34;

const DAYS_PER_WEEK = 7;
const DAY_MARK_CLEARANCE = 2;

export function dayMarkSize(scale: number, rowWidth = Infinity): number {
  return Math.min(DAY_MARK_SIZE * scale, rowWidth / DAYS_PER_WEEK - DAY_MARK_CLEARANCE);
}
