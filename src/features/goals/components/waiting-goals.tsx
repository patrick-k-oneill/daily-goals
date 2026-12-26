import { LineButton } from '@/components/ui/line-button';
import { useInlineEditor } from '@/hooks/use-inline-editor';
import { useToday } from '@/lib/clock';
import { formatDayWithWeekday, type DayKey } from '@/lib/dates';

import { waitingGoalLabel, waitingGoals, type WaitingGoal } from '../logic';
import { useGoalsStore } from '../store';
import type { Cadence } from '../types';

import { GoalEditor } from './goal-editor';

/**
 * A quiet line for each repeating daily goal that has no line yet because it
 * skips today, naming the day it starts. Tap it to edit or stop the goal
 * before its first day. Renders nothing off today's Daily section.
 */
export function WaitingGoals({
  cadence,
  day,
  onLeavePage,
}: {
  cadence: Cadence;
  day: DayKey;
  onLeavePage: (announcement: string) => void;
}) {
  const today = useToday();
  const templates = useGoalsStore((s) => s.templates);
  const entries = useGoalsStore((s) => s.entries);

  if (cadence !== 'daily' || day !== today) return null;
  return waitingGoals({ templates, entries }, today).map((goal) => (
    <WaitingGoalLine key={goal.templateId} goal={goal} onLeavePage={onLeavePage} />
  ));
}

function WaitingGoalLine({
  goal,
  onLeavePage,
}: {
  goal: WaitingGoal;
  onLeavePage: (announcement: string) => void;
}) {
  const { isOpen, open, close, lineRef } = useInlineEditor();

  if (isOpen) {
    return <WaitingGoalEditor goal={goal} onDone={close} onLeavePage={onLeavePage} />;
  }

  return (
    <LineButton
      ref={lineRef}
      label={waitingGoalLabel(goal)}
      type="small"
      accessibilityLabel={`Edit ${goal.title}, starts ${formatDayWithWeekday(goal.startsOn)}`}
      isLive
      onPress={open}
    />
  );
}

function WaitingGoalEditor({
  goal,
  onDone,
  onLeavePage,
}: {
  goal: WaitingGoal;
  onDone: () => void;
  onLeavePage: (announcement: string) => void;
}) {
  const updateWaitingGoal = useGoalsStore((s) => s.updateWaitingGoal);
  const removeWaitingGoal = useGoalsStore((s) => s.removeWaitingGoal);

  return (
    <GoalEditor
      initial={goal.draft}
      cadence="daily"
      canRepeat
      onSubmit={(draft) => {
        updateWaitingGoal(goal.templateId, draft);
        onDone();
      }}
      onCancel={onDone}
      remove={{
        label: 'Remove & stop repeating',
        message: `Remove “${goal.title}” and stop it repeating in future periods?`,
        onConfirm: () => {
          removeWaitingGoal(goal.templateId);
          onLeavePage(`Removed ${goal.title}`);
        },
      }}
    />
  );
}
