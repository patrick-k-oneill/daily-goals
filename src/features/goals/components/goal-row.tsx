import { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import { ThemedText } from '@/components/themed-text';
import { TextButton } from '@/components/ui/form';
import { useReorderHandle } from '@/components/ui/reorderable';
import { Tappable } from '@/components/ui/tappable';
import { Spacing } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/lib/clock';
import { confirmAction } from '@/lib/confirm';

import { canSaveForLater, EVERY_WEEKDAY, hasCheckLabels, isRecurring, managesGoal } from '../logic';
import { useGoalsStore } from '../store';
import type { GoalEntry } from '../types';

import { CheckBox } from './check-box';
import { GoalForm } from './goal-form';
import {
  CHECK_BOX_GAP,
  CHECK_BOX_SIZE,
  checkTapReach,
  MIN_INLINE_TITLE_WIDTH,
  STACKED_LINE_GAP,
  type GoalRowLayout,
} from './goal-row-layout';

/**
 * One ruled line of the pad: the goal's checkboxes at the margin edge, then
 * its title. Tap the title to edit it in place; long-press it and drag to move
 * the line within its section. The list decides each row's
 * layout (goalListLayouts) so a section keeps one rhythm: inline rows read
 * checks-first on one line, stacked rows take two ruled lines — the title,
 * then the checks beneath it.
 */
export function GoalRow({ entry, layout }: { entry: GoalEntry; layout: GoalRowLayout }) {
  const theme = useTheme();
  const [editing, setEditing] = useState(false);

  if (editing) {
    return <GoalRowEditor entry={entry} onDone={() => setEditing(false)} />;
  }

  if (layout === 'stacked') {
    return (
      <View style={[styles.row, styles.rowStacked, { borderBottomColor: theme.rule }]}>
        <View style={styles.stackedBody}>
          <TitleButton entry={entry} onEdit={() => setEditing(true)} style={styles.titleStacked} />
          <ChecksGroup entry={entry} underTitle />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.row, { borderBottomColor: theme.rule }]}>
      <ChecksGroup entry={entry} />
      <TitleButton entry={entry} onEdit={() => setEditing(true)} style={styles.titlePress} />
    </View>
  );
}

function ChecksGroup({ entry, underTitle = false }: { entry: GoalEntry; underTitle?: boolean }) {
  const cycleCheck = useGoalsStore((s) => s.cycleCheck);
  const labeled = hasCheckLabels(entry.checkLabels);
  const boxSide = CHECK_BOX_SIZE * useTextScale();
  const [groupWidth, setGroupWidth] = useState(0);

  return (
    <View style={styles.checks} onLayout={(event) => setGroupWidth(event.nativeEvent.layout.width)}>
      {/* A check's position is its identity — checks never reorder, so index keys are stable. */}
      {entry.checks.map((state, i) => {
        const label = entry.checkLabels?.[i] || undefined;
        const position = `check ${i + 1} of ${entry.checks.length}`;
        return (
          <CheckBox
            // react-doctor-disable-next-line react-doctor/no-array-index-as-key
            key={i}
            state={state}
            label={label}
            reserveLabelLine={labeled}
            accessibilityLabel={[entry.title, label, position].filter(Boolean).join(', ')}
            tapReach={checkTapReach({
              index: i,
              count: entry.checks.length,
              groupWidth,
              boxSide,
              labeled,
              underTitle,
            })}
            onCycle={() => cycleCheck(entry.id, i)}
          />
        );
      })}
    </View>
  );
}

function TitleButton({
  entry,
  onEdit,
  style,
}: {
  entry: GoalEntry;
  onEdit: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const handle = useReorderHandle();

  return (
    // pan-y leaves a touch on the title free to scroll the page on web.
    <GestureDetector gesture={handle.gesture} touchAction="pan-y">
      <Tappable
        {...handle.pressableProps}
        style={({ hovered }) => [
          styles.title,
          hovered && { backgroundColor: theme.backgroundElement },
          handle.isLifted && styles.lifted,
          style,
        ]}
        accessibilityLabel={`Edit ${entry.title}`}
        onPress={handle.unlessLifted(onEdit)}>
        <ThemedText>{entry.title}</ThemedText>
      </Tappable>
    </GestureDetector>
  );
}

function GoalRowEditor({ entry, onDone }: { entry: GoalEntry; onDone: () => void }) {
  const today = useToday();
  const updateGoal = useGoalsStore((s) => s.updateGoal);
  const removeGoal = useGoalsStore((s) => s.removeGoal);
  const saveForLater = useGoalsStore((s) => s.saveForLater);
  const templates = useGoalsStore((s) => s.templates);
  const entries = useGoalsStore((s) => s.entries);
  const goals = { templates, entries };
  const recurring = isRecurring(goals, entry);
  const managing = managesGoal(goals, entry, today);
  const stopsGoal = managing && recurring;
  const template = templates.find((t) => t.id === entry.templateId);
  const canSave = canSaveForLater(goals, entry, today);

  const remove = () => {
    confirmAction(
      'Remove goal',
      stopsGoal
        ? `Remove “${entry.title}” from this page and stop it repeating in future periods?`
        : `Remove “${entry.title}” from this page?`,
      () => removeGoal(entry.id),
    );
  };

  return (
    <GoalForm
      initial={{
        title: entry.title,
        targetCount: entry.checks.length,
        checkLabels: entry.checkLabels ?? [],
        weekdays: template?.weekdays ?? [...EVERY_WEEKDAY],
        repeats: recurring,
      }}
      placeholder="Goal title…"
      submitLabel="Save"
      style={styles.editor}
      cadence={entry.cadence}
      canRepeat={managing}
      onSubmit={(draft) => {
        updateGoal(entry.id, draft);
        onDone();
      }}
      onCancel={onDone}
      footer={(draft) => (
        <View style={styles.footer}>
          <TextButton
            label={stopsGoal ? 'Remove & stop repeating' : 'Remove'}
            themeColor="missed"
            onPress={remove}
          />
          {canSave && !draft.repeats && (
            <TextButton label="Save For Later" onPress={() => saveForLater(entry.id, draft)} />
          )}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowStacked: {
    alignItems: 'flex-start',
  },
  stackedBody: {
    flex: 1,
    gap: STACKED_LINE_GAP,
  },
  checks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CHECK_BOX_GAP,
  },
  // The hover tint overhangs the text by 4pt either side without moving it.
  title: {
    borderRadius: Spacing.one,
    paddingHorizontal: Spacing.one,
    marginHorizontal: -Spacing.one,
  },
  lifted: {
    opacity: 1,
  },
  titlePress: {
    flex: 1,
    minWidth: MIN_INLINE_TITLE_WIDTH,
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingVertical: Spacing.two,
    marginVertical: -Spacing.two,
  },
  titleStacked: {
    paddingTop: Spacing.two,
    marginTop: -Spacing.two,
  },
  editor: {
    marginVertical: Spacing.one,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
});
