import type { RefObject } from 'react';
import { StyleSheet, type View } from 'react-native';

import { LineButton } from '@/components/ui/line-button';
import { Spacing } from '@/constants/theme';
import { useInlineEditor } from '@/hooks/use-inline-editor';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';

import { EVERY_WEEKDAY, waitingGoalLabel, waitingGoals } from '../logic';
import { useGoalsStore } from '../store';
import type { Cadence } from '../types';

import { GoalForm } from './goal-form';

/** The blank next line on the pad — tap to write a new goal on this page. */
export function AddGoalRow({
  cadence,
  periodKey,
  ref,
}: {
  cadence: Cadence;
  periodKey: string;
  ref: RefObject<View | null>;
}) {
  const addGoal = useGoalsStore((s) => s.addGoal);
  const today = useToday();
  const { isOpen, open, close, lineRef } = useInlineEditor(ref);

  if (!isOpen) {
    return (
      <LineButton ref={lineRef} label="+ Add goal" accessibilityLabel="Add a goal" onPress={open} />
    );
  }

  return (
    <GoalForm
      initial={{
        title: '',
        targetCount: 1,
        checkLabels: [],
        weekdays: [...EVERY_WEEKDAY],
        repeats: false,
      }}
      placeholder="Write a goal…"
      submitLabel="Add"
      style={styles.form}
      cadence={cadence}
      canRepeat
      onSubmit={(draft) => {
        const waitingBefore = new Set(
          waitingGoals(useGoalsStore.getState(), today).map((goal) => goal.templateId),
        );
        addGoal({ cadence, periodKey, ...draft });
        const waiting = waitingGoals(useGoalsStore.getState(), today).find(
          (goal) => !waitingBefore.has(goal.templateId),
        );
        void close().then(() => {
          if (waiting) announce(waitingGoalLabel(waiting));
        });
      }}
      onCancel={close}
    />
  );
}

const styles = StyleSheet.create({
  form: {
    marginTop: Spacing.two,
  },
});
