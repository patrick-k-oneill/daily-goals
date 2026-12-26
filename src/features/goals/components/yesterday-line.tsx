import { LineButton } from '@/components/ui/line-button';
import { useHour } from '@/lib/clock';
import { addDays, type DayKey } from '@/lib/dates';

import { yesterdayLineLabel, yesterdaysEmptyChecks } from '../logic';
import { useGoalsStore } from '../store';
import { useYesterdayStore } from '../yesterday-store';

interface YesterdayLineProps {
  day: DayKey;
  today: DayKey;
  onShowDay: (day: DayKey) => void;
}

export function YesterdayLine({ day, today, onShowDay }: YesterdayLineProps) {
  const entries = useGoalsStore((s) => s.entries);
  const answeredOn = useYesterdayStore((s) => s.answeredOn);
  const hour = useHour();

  const emptyChecks = yesterdaysEmptyChecks(entries, { day, today, hour }, answeredOn);
  if (emptyChecks === 0) return null;
  const label = yesterdayLineLabel(emptyChecks);

  return (
    <LineButton
      label={`${label} ›`}
      type="small"
      accessibilityLabel={label}
      accessibilityHint="Turns to yesterday's page"
      onPress={() => onShowDay(addDays(today, -1))}
    />
  );
}
