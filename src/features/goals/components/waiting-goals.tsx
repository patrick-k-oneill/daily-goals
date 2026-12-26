import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { TextButton } from '@/components/ui/form';
import { Tappable } from '@/components/ui/tappable';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/lib/clock';
import { confirmAction } from '@/lib/confirm';
import { formatDayWithWeekday, type DayKey } from '@/lib/dates';

import { EVERY_WEEKDAY, waitingGoalLabel, waitingGoals, type WaitingGoal } from '../logic';
import { useGoalsStore } from '../store';
import type { Cadence, GoalTemplate } from '../types';

import { GoalForm } from './goal-form';
import { RepeatsToggle } from './repeats-toggle';

/**
 * A quiet line for each repeating daily goal that has no line yet because it
 * skips today, naming the day it starts. Tap it to edit or stop the goal
 * before its first day. Renders nothing off today's Daily section.
 */
export function WaitingGoals({ cadence, day }: { cadence: Cadence; day: DayKey }) {
  const today = useToday();
  const templates = useGoalsStore((s) => s.templates);
  const entries = useGoalsStore((s) => s.entries);

  if (cadence !== 'daily' || day !== today) return null;
  return waitingGoals({ templates, entries }, today).map((goal) => {
    const template = templates.find((t) => t.id === goal.templateId);
    return template ? (
      <WaitingGoalLine key={goal.templateId} goal={goal} template={template} />
    ) : null;
  });
}

function WaitingGoalLine({ goal, template }: { goal: WaitingGoal; template: GoalTemplate }) {
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const label = waitingGoalLabel(goal);

  if (editing) {
    return <WaitingGoalEditor template={template} onDone={() => setEditing(false)} />;
  }

  return (
    <Tappable
      style={({ hovered }) => [
        styles.line,
        hovered && { backgroundColor: theme.backgroundElement },
      ]}
      accessibilityLabel={`Edit ${goal.title}, starts ${formatDayWithWeekday(goal.startsOn)}`}
      accessibilityLiveRegion="polite"
      onPress={() => setEditing(true)}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
    </Tappable>
  );
}

function WaitingGoalEditor({ template, onDone }: { template: GoalTemplate; onDone: () => void }) {
  const updateWaitingGoal = useGoalsStore((s) => s.updateWaitingGoal);
  const removeWaitingGoal = useGoalsStore((s) => s.removeWaitingGoal);
  const [repeats, setRepeats] = useState(true);

  const remove = () => {
    confirmAction(
      'Remove goal',
      `Remove “${template.title}” and stop it repeating in future periods?`,
      () => removeWaitingGoal(template.id),
    );
  };

  return (
    <GoalForm
      initial={{
        title: template.title,
        targetCount: template.targetCount,
        checkLabels: template.checkLabels ?? [],
        weekdays: template.weekdays ?? [...EVERY_WEEKDAY],
      }}
      placeholder="Goal title…"
      submitLabel="Save"
      style={styles.editor}
      showWeekdays={repeats}
      onSubmit={(draft) => {
        updateWaitingGoal(template.id, { ...draft, repeats });
        onDone();
      }}
      onCancel={onDone}
      accessory={<RepeatsToggle value={repeats} onValueChange={setRepeats} />}
      footer={() => (
        <View style={styles.footer}>
          <TextButton label="Remove & stop repeating" themeColor="missed" onPress={remove} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: MIN_TAP_TARGET,
    justifyContent: 'center',
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.one,
    marginHorizontal: -Spacing.one,
  },
  editor: {
    marginVertical: Spacing.one,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
});
