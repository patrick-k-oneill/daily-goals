import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AddLine } from '@/components/ui/form';
import { Spacing } from '@/constants/theme';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';

import { EVERY_WEEKDAY, isOnCurrentPeriod, waitingGoalLabel, waitingGoals } from '../logic';
import { useGoalsStore } from '../store';
import type { Cadence } from '../types';

import { GoalForm } from './goal-form';
import { RepeatsToggle } from './repeats-toggle';

/** The blank next line on the pad — tap to write a new goal on this page. */
export function AddGoalRow({ cadence, periodKey }: { cadence: Cadence; periodKey: string }) {
  const addGoal = useGoalsStore((s) => s.addGoal);
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [repeats, setRepeats] = useState(false);
  const isCurrentPeriod = isOnCurrentPeriod({ cadence, periodKey }, today);

  const close = () => {
    setOpen(false);
    setRepeats(false);
  };

  if (!open) {
    return (
      <AddLine label="+ Add goal" accessibilityLabel="Add a goal" onPress={() => setOpen(true)} />
    );
  }

  return (
    <GoalForm
      initial={{ title: '', targetCount: 1, checkLabels: [], weekdays: [...EVERY_WEEKDAY] }}
      placeholder="Write a goal…"
      submitLabel="Add"
      style={styles.form}
      showWeekdays={isCurrentPeriod && cadence === 'daily' && repeats}
      onSubmit={(draft) => {
        const waitingBefore = new Set(
          waitingGoals(useGoalsStore.getState(), today).map((goal) => goal.templateId),
        );
        addGoal({ cadence, periodKey, ...draft, repeats: isCurrentPeriod && repeats });
        const waiting = waitingGoals(useGoalsStore.getState(), today).find(
          (goal) => !waitingBefore.has(goal.templateId),
        );
        if (waiting) announce(waitingGoalLabel(waiting));
        close();
      }}
      onCancel={close}
      accessory={
        isCurrentPeriod ? <RepeatsToggle value={repeats} onValueChange={setRepeats} /> : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  form: {
    marginTop: Spacing.two,
  },
});
