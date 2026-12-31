import type { PageLine } from '@/components/ui/page-lines';
import { useHour } from '@/lib/clock';
import { addDays, type DayKey } from '@/lib/dates';

import { yesterdayLineLabel, yesterdaysEmptyChecks } from '../logic';
import { useGoalsStore } from '../store';
import { useYesterdayStore } from '../yesterday-store';

export function useYesterdayLine(
  day: DayKey,
  today: DayKey,
  onShowDay: (day: DayKey) => void,
): PageLine | undefined {
  const answeredOn = useYesterdayStore((s) => s.answeredOn);
  const hour = useHour();
  const emptyChecks = useGoalsStore((s) =>
    yesterdaysEmptyChecks(s.entries, { day, today, hour }, answeredOn),
  );
  if (emptyChecks === 0) return undefined;
  const label = yesterdayLineLabel(emptyChecks);

  return {
    key: 'yesterday',
    label: `‹ ${label}`,
    accessibilityLabel: label,
    accessibilityHint: "Turns to yesterday's page",
    onPress: () => onShowDay(addDays(today, -1)),
  };
}
