import { useRef, useState } from 'react';
import type { View } from 'react-native';

import { LineButton } from '@/components/ui/line-button';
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
  return waitingGoals({ templates, entries }, today).map((goal) => {
    const template = templates.find((t) => t.id === goal.templateId);
    return template ? (
      <WaitingGoalLine
        key={goal.templateId}
        goal={goal}
        template={template}
        onLeavePage={onLeavePage}
      />
    ) : null;
  });
}

function WaitingGoalLine({
  goal,
  template,
  onLeavePage,
}: {
  goal: WaitingGoal;
  template: GoalTemplate;
  onLeavePage: (announcement: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const line = useRef<View>(null);
  const label = waitingGoalLabel(goal);

  const closeEditor = () => {
    setEditing(false);
    void focusForAccessibility(line);
  };

  if (editing) {
    return <WaitingGoalEditor template={template} onDone={closeEditor} onLeavePage={onLeavePage} />;
  }

  return (
    <LineButton
      ref={line}
      label={label}
      type="small"
      accessibilityLabel={`Edit ${goal.title}, starts ${formatDayWithWeekday(goal.startsOn)}`}
      isLive
      onPress={() => setEditing(true)}
    />
  );
}

function WaitingGoalEditor({
  template,
  onDone,
  onLeavePage,
}: {
  template: GoalTemplate;
  onDone: () => void;
  onLeavePage: (announcement: string) => void;
}) {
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
        onConfirm: () => {
          removeWaitingGoal(template.id);
          onLeavePage(`Removed ${template.title}`);
        },
      }}
    />
  );
}
