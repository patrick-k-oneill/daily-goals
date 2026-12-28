/**
 * Period keys are plain strings so they can index storage and survive
 * serialization: day `2026-08-21`, ISO week `2026-W34`, year `2026`.
 * All math is done in local time. A pad day runs from 3 a.m. to 3 a.m., so a
 * page turns in the morning the way paper does, not at midnight.
 */

export type DayKey = string;

const DAY_MS = 86_400_000;

export const DAY_START_HOUR = 3;

/** Monday first; `day` is the ISO weekday `weekdayOf` returns. */
export const WEEKDAYS = [
  { day: 1, letter: 'M', short: 'Mon', name: 'Monday' },
  { day: 2, letter: 'T', short: 'Tue', name: 'Tuesday' },
  { day: 3, letter: 'W', short: 'Wed', name: 'Wednesday' },
  { day: 4, letter: 'T', short: 'Thu', name: 'Thursday' },
  { day: 5, letter: 'F', short: 'Fri', name: 'Friday' },
  { day: 6, letter: 'S', short: 'Sat', name: 'Saturday' },
  { day: 7, letter: 'S', short: 'Sun', name: 'Sunday' },
] as const;

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTH_LABELS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(value: unknown): value is DayKey {
  return typeof value === 'string' && DAY_KEY.test(value);
}

export function dayKeyOf(date: Date): DayKey {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDayKey(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function dayKeyAt(now: Date): DayKey {
  const key = dayKeyOf(now);
  return now.getHours() < DAY_START_HOUR ? addDays(key, -1) : key;
}

export function dayStartOf(key: DayKey): Date {
  const date = parseDayKey(key);
  date.setHours(DAY_START_HOUR);
  return date;
}

export function todayKey(): DayKey {
  return dayKeyAt(new Date());
}

export function addDays(key: DayKey, days: number): DayKey {
  const date = parseDayKey(key);
  date.setDate(date.getDate() + days);
  return dayKeyOf(date);
}

export type TurnedPage = { day: DayKey; on: DayKey };

export function shownDay(turned: TurnedPage | null, today: DayKey): DayKey {
  return turned?.on === today ? turned.day : today;
}

/** ISO 8601 week: weeks start Monday; week 1 contains the year's first Thursday. */
function isoWeekOf(key: DayKey): { year: number; week: number } {
  const date = parseDayKey(key);
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return { year: d.getUTCFullYear(), week };
}

export interface PageMoment {
  day: DayKey;
  today: DayKey;
  hour: number;
}

const MORNING_UNTIL_HOUR = 12;

export function isTodaysMorning({ day, today, hour }: PageMoment): boolean {
  return day === today && hour >= DAY_START_HOUR && hour < MORNING_UNTIL_HOUR;
}

export function weekKeyOf(key: DayKey): string {
  const { year, week } = isoWeekOf(key);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function yearKeyOf(key: DayKey): string {
  return key.slice(0, 4);
}

/** Monday-first weekday index: Mon = 0 … Sun = 6. */
function weekdayIndex(key: DayKey): number {
  return (parseDayKey(key).getDay() + 6) % 7;
}

export function weekdayName(key: DayKey): string {
  return WEEKDAYS[weekdayIndex(key)].name;
}

/** ISO weekday of `key`: Mon = 1 … Sun = 7. */
export function weekdayOf(key: DayKey): number {
  return weekdayIndex(key) + 1;
}

/** First day of the month containing `key`. */
export function monthStart(key: DayKey): DayKey {
  return `${key.slice(0, 7)}-01`;
}

/** First day of the month `n` months away from the month containing `key`. */
export function addMonths(key: DayKey, n: number): DayKey {
  const [y, m] = key.split('-').map(Number);
  const date = new Date(y, m - 1 + n, 1);
  return dayKeyOf(date);
}

/**
 * Monday-first calendar grid for the month containing `key`: an array of
 * weeks of 7 cells, where cells outside the month are null.
 */
export function monthGrid(key: DayKey): (DayKey | null)[][] {
  const start = monthStart(key);
  const month = start.slice(0, 7);
  const weeks: (DayKey | null)[][] = [];
  let cursor = addDays(start, -weekdayIndex(start));

  while (weeks.length < 6) {
    const week = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(cursor, i);
      return day.slice(0, 7) === month ? day : null;
    });
    weeks.push(week);
    cursor = addDays(cursor, 7);
    if (cursor.slice(0, 7) > month) break;
  }
  return weeks;
}

/** "August 2026" */
export function formatMonth(key: DayKey): string {
  const date = parseDayKey(key);
  return `${MONTH_LABELS_FULL[date.getMonth()]} ${date.getFullYear()}`;
}

/** "Fri 8/21/26" — the way it's written at the top of the legal pad. */
export function formatPadDate(key: DayKey): string {
  const date = parseDayKey(key);
  const yy = String(date.getFullYear()).slice(2);
  return `${WEEKDAYS[weekdayIndex(key)].short} ${date.getMonth() + 1}/${date.getDate()}/${yy}`;
}

/** "Fri, Aug 21" */
export function formatDayLong(key: DayKey): string {
  const date = parseDayKey(key);
  return `${WEEKDAYS[weekdayIndex(key)].short}, ${MONTH_LABELS[date.getMonth()]} ${date.getDate()}`;
}

/** "Sun 8/23": a day named without its year. */
export function formatDayWithWeekday(key: DayKey): string {
  const date = parseDayKey(key);
  return `${WEEKDAYS[weekdayIndex(key)].short} ${date.getMonth() + 1}/${date.getDate()}`;
}
