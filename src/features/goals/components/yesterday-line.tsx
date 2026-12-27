import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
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
    <Tappable
      accessibilityLabel={label}
      accessibilityHint="Turns to yesterday's page"
      onPress={() => onShowDay(addDays(today, -1))}
      style={styles.line}>
      {({ hovered }) => (
        <ThemedText type="small" themeColor={hovered ? 'text' : 'textSecondary'}>
          {`${label} ›`}
        </ThemedText>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: MIN_TAP_TARGET,
    justifyContent: 'center',
  },
});
