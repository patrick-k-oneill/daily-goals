import { StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useToday } from '@/lib/clock';
import type { DayKey } from '@/lib/dates';

import { waitingGoalLabel, waitingGoals } from '../logic';
import { useGoalsStore } from '../store';
import type { Cadence } from '../types';

/**
 * A quiet line for each repeating daily goal that has no line yet because it
 * skips today, naming the day it starts. Renders nothing off today's Daily section.
 */
export function WaitingGoals({ cadence, day }: { cadence: Cadence; day: DayKey }) {
  const today = useToday();
  const templates = useGoalsStore((s) => s.templates);
  const entries = useGoalsStore((s) => s.entries);

  if (cadence !== 'daily' || day !== today) return null;
  return waitingGoals({ templates, entries }, today).map((goal) => {
    const label = waitingGoalLabel(goal);
    return (
      <ThemedText
        key={goal.templateId}
        type="small"
        themeColor="textSecondary"
        accessibilityLabel={label}
        accessibilityLiveRegion="polite"
        style={styles.line}>
        {label}
      </ThemedText>
    );
  });
}

const styles = StyleSheet.create({
  line: {
    paddingVertical: Spacing.half,
  },
});
