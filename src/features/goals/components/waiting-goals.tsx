import { useRef, useState } from 'react';
import { StyleSheet, type View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { focusForAccessibility } from '@/lib/accessibility-focus';
import { useToday } from '@/lib/clock';
import { formatDayWithWeekday, type DayKey } from '@/lib/dates';

import { EVERY_WEEKDAY, waitingGoalLabel, waitingGoals, type WaitingGoal } from '../logic';
import { useGoalsStore } from '../store';
import type { Cadence, GoalTemplate } from '../types';

import { GoalEditor } from './goal-editor';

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
  const line = useRef<View>(null);
  const label = waitingGoalLabel(goal);

  const closeEditor = () => {
    setEditing(false);
    void focusForAccessibility(line);
  };

  if (editing) {
    return <WaitingGoalEditor template={template} onDone={closeEditor} />;
  }

  return (
    <Tappable
      ref={line}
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

  return (
    <GoalEditor
      initial={{
        title: template.title,
        targetCount: template.targetCount,
        checkLabels: template.checkLabels ?? [],
        weekdays: template.weekdays ?? [...EVERY_WEEKDAY],
        repeats: true,
      }}
      cadence={template.cadence}
      canRepeat
      onSubmit={(draft) => {
        updateWaitingGoal(template.id, draft);
        onDone();
      }}
      onCancel={onDone}
      remove={{
        label: 'Remove & stop repeating',
        message: `Remove “${template.title}” and stop it repeating in future periods?`,
        onConfirm: () => removeWaitingGoal(template.id),
      }}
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
});
