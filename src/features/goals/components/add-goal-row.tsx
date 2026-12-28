import { useRef, useState, type RefObject } from 'react';
import { StyleSheet, type TextInput, type View } from 'react-native';

import { LineButton } from '@/components/ui/line-button';
import { Spacing } from '@/constants/theme';
import { useInlineEditor } from '@/hooks/use-inline-editor';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';
import { usePageCommand } from '@/lib/page-commands';

import {
  BLANK_GOAL_DRAFT,
  canRepeatOn,
  sectionTitle,
  waitingGoalLabel,
  waitingGoals,
  type GoalDraft,
} from '../logic';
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
  const [linesWritten, setLinesWritten] = useState(0);
  const title = useRef<TextInput>(null);

  usePageCommand('newGoal', () => (isOpen ? title.current?.focus() : open()), cadence === 'daily');

  const writeLine = (draft: GoalDraft) => {
    const waitingBefore = new Set(
      waitingGoals(useGoalsStore.getState(), today).map((goal) => goal.templateId),
    );
    addGoal({ cadence, periodKey, ...draft });
    setLinesWritten((n) => n + 1);
    return waitingGoals(useGoalsStore.getState(), today).find(
      (goal) => !waitingBefore.has(goal.templateId),
    );
  };

  if (!isOpen) {
    return (
      <LineButton
        ref={lineRef}
        label="+ Add goal"
        accessibilityLabel={`Add a goal to ${sectionTitle(cadence, 'open')}`}
        onPress={open}
      />
    );
  }

  return (
    <GoalForm
      key={linesWritten}
      initial={BLANK_GOAL_DRAFT}
      titleRef={title}
      placeholder="Write a goal…"
      submitLabel="Add"
      style={styles.form}
      cadence={cadence}
      canRepeat={canRepeatOn(cadence, periodKey, today)}
      onSubmit={(draft) => {
        const waiting = writeLine(draft);
        void close().then(() => {
          if (waiting) announce(waitingGoalLabel(waiting));
        });
      }}
      onContinue={(draft) => {
        const waiting = writeLine(draft);
        if (waiting) announce(waitingGoalLabel(waiting));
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
