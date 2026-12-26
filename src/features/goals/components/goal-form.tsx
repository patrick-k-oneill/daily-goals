import { useRef, useState, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type StyleProp,
  type TextInput,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FormActions, FormInput, InlineForm } from '@/components/ui/form';
import { TextButton } from '@/components/ui/text-button';
import { LabeledSwitch } from '@/components/ui/labeled-switch';
import { Spacing } from '@/constants/theme';
import { scaleTextStyle } from '@/features/text-size/logic';
import { useTextScale } from '@/features/text-size/store';

import { clampChecks, hasCheckLabels, MAX_CHECK_LABEL_LENGTH, MAX_CHECKS } from '../logic';
import type { Cadence } from '../types';

import { WeekdayToggles } from './weekday-toggles';

/** Room for six characters of small type at 100%. */
const LABEL_INPUT_WIDTH = 56;

const STEPPER_SLOT_WIDTH = 28;

export interface GoalDraft {
  title: string;
  targetCount: number;
  /** One per check by position; the core trims, caps and fits them on save. */
  checkLabels: string[];
  /** The ISO weekdays a repeating daily goal is written on; the core ignores them elsewhere. */
  weekdays: number[];
  /** On, the goal is written again every new period. */
  repeats: boolean;
}

interface GoalFormProps {
  initial: GoalDraft;
  placeholder: string;
  submitLabel: string;
  onSubmit: (draft: GoalDraft) => void;
  onCancel: () => void;
  cadence: Cadence;
  /** Offers the Repeats switch beside the check stepper; the actions then drop to their own row. */
  canRepeat: boolean;
  /** Rendered under the actions from the draft as it stands, e.g. the remove link. */
  footer?: (draft: GoalDraft) => ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * A goal line as a form: its title, how many checks it gets, at two or more a
 * label over each and, for a repeating daily goal, the weekdays it is written
 * on. Shared by "+ Add goal" and tap-to-edit, which differ only in what sits
 * around it.
 */
export function GoalForm({
  initial,
  placeholder,
  submitLabel,
  onSubmit,
  onCancel,
  cadence,
  canRepeat,
  footer,
  style,
}: GoalFormProps) {
  // Draft snapshot, intentional: the form mounts fresh per session and nothing
  // mutates the goal while it's open, so resyncing would be wrong.
  // react-doctor-disable-next-line react-doctor/no-derived-useState
  const [draft, setDraft] = useState(initial);
  // A goal that already has labels opens with their inputs; otherwise a link offers them.
  const initialLabeled = hasCheckLabels(initial.checkLabels);
  const [labelsOpen, setLabelsOpen] = useState(initialLabeled);
  const canSubmit = Boolean(draft.title.trim());
  const canLabel = draft.targetCount >= 2;
  const labelsShown = canLabel && labelsOpen;
  const showWeekdays = canRepeat && cadence === 'daily' && draft.repeats;

  const submit = () => {
    if (canSubmit) onSubmit(draft);
  };

  const actions = (
    <FormActions
      submitLabel={submitLabel}
      canSubmit={canSubmit}
      onSubmit={submit}
      onCancel={onCancel}
    />
  );
  // Under the label inputs, the actions end the Return flow: title → labels → save.
  const actionsBelow = canRepeat || labelsShown;

  return (
    <InlineForm style={style}>
      <FormInput
        value={draft.title}
        onChangeText={(title) => setDraft((d) => ({ ...d, title }))}
        autoFocus
        selectTextOnFocus={initial.title.length > 0}
        returnKeyType="done"
        onSubmitEditing={submit}
        onEscape={onCancel}
        placeholder={placeholder}
        accessibilityLabel="Goal title"
      />

      <View style={styles.optionsRow}>
        <CheckCountStepper
          value={draft.targetCount}
          onChange={(targetCount) => setDraft((d) => ({ ...d, targetCount }))}
        />
        {canRepeat && (
          <LabeledSwitch
            label="Repeats"
            value={draft.repeats}
            onValueChange={(repeats) => setDraft((d) => ({ ...d, repeats }))}
          />
        )}
        {!actionsBelow && actions}
      </View>

      {showWeekdays && (
        <WeekdayToggles
          value={draft.weekdays}
          onChange={(weekdays) => setDraft((d) => ({ ...d, weekdays }))}
        />
      )}

      {canLabel && !labelsOpen && (
        <TextButton
          label="Label the checks"
          onPress={() => setLabelsOpen(true)}
          style={styles.labelLink}
        />
      )}
      {labelsShown && (
        <CheckLabelInputs
          count={draft.targetCount}
          labels={draft.checkLabels}
          autoFocus={!initialLabeled}
          onChange={(checkLabels) => setDraft((d) => ({ ...d, checkLabels }))}
          onSubmit={submit}
          onEscape={onCancel}
        />
      )}

      {actionsBelow && actions}
      {footer?.(draft)}
    </InlineForm>
  );
}

function CheckCountStepper({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const countLabel = `${value} ${value === 1 ? 'check' : 'checks'}`;
  const step = (delta: number) => onChange(clampChecks(value + delta));
  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'increment') step(1);
    if (event.nativeEvent.actionName === 'decrement') step(-1);
  };
  const stepperA11y = Platform.select({
    web: {},
    default: {
      accessible: true,
      accessibilityRole: 'adjustable' as const,
      accessibilityLabel: 'Checks',
      accessibilityValue: { text: countLabel },
      accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
      onAccessibilityAction,
    },
  });
  const partA11y = Platform.select({
    web: {},
    default: {
      accessibilityElementsHidden: true,
      importantForAccessibility: 'no-hide-descendants' as const,
    },
  });
  const countA11y = Platform.select({ web: { 'aria-live': 'polite' as const }, default: {} });

  return (
    <View style={styles.stepper} {...stepperA11y}>
      <View style={styles.stepperSlot} {...partA11y}>
        <TextButton
          label="−"
          type="subtitle"
          accessibilityLabel="Fewer checks"
          targetGrowth="up"
          isDisabled={value <= 1}
          onPress={() => step(-1)}
        />
      </View>
      <ThemedText type="smallBold" {...partA11y} {...countA11y}>
        {countLabel}
      </ThemedText>
      <View style={styles.stepperSlot} {...partA11y}>
        <TextButton
          label="+"
          type="subtitle"
          accessibilityLabel="More checks"
          targetGrowth="up"
          isDisabled={value >= MAX_CHECKS}
          onPress={() => step(1)}
        />
      </View>
    </View>
  );
}

/**
 * One small input per check, in box order. Return moves to the next input
 * and saves from the last; the labels it hands back may run longer than the
 * count, which the core trims.
 */
function CheckLabelInputs({
  count,
  labels,
  autoFocus,
  onChange,
  onSubmit,
  onEscape,
}: {
  count: number;
  labels: string[];
  autoFocus: boolean;
  onChange: (labels: string[]) => void;
  onSubmit: () => void;
  onEscape: () => void;
}) {
  const inputs = useRef<(TextInput | null)[]>([]);
  const scale = useTextScale();
  const labelInput = [
    scaleTextStyle(styles.labelInput, scale),
    { width: LABEL_INPUT_WIDTH * scale },
  ];

  const setLabel = (index: number, text: string) => {
    const next = Array.from({ length: Math.max(labels.length, index + 1) }, (_, i) =>
      i === index ? text : (labels[i] ?? ''),
    );
    onChange(next);
  };

  return (
    <View style={styles.labelInputs}>
      {/* A label's position is its box — never reordered, so index keys are stable. */}
      {Array.from({ length: count }, (_, i) => {
        const last = i === count - 1;
        return (
          <FormInput
            // react-doctor-disable-next-line react-doctor/no-array-index-as-key
            key={i}
            ref={(input) => {
              inputs.current[i] = input;
            }}
            value={labels[i] ?? ''}
            onChangeText={(text) => setLabel(i, text)}
            placeholder={String(i + 1)}
            maxLength={MAX_CHECK_LABEL_LENGTH}
            autoFocus={autoFocus && i === 0}
            autoCorrect={false}
            returnKeyType={last ? 'done' : 'next'}
            submitBehavior={last ? undefined : 'submit'}
            onSubmitEditing={last ? onSubmit : () => inputs.current[i + 1]?.focus()}
            onEscape={onEscape}
            accessibilityLabel={`Label for check ${i + 1}`}
            style={labelInput}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  stepperSlot: {
    minWidth: STEPPER_SLOT_WIDTH,
    alignItems: 'center',
  },
  labelLink: {
    alignSelf: 'flex-start',
  },
  labelInputs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  // Centered like the label over its box.
  labelInput: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
});
