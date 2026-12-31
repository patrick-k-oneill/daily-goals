import { useState, type Ref } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import { ThemedText } from '@/components/themed-text';
import { useReorderHandle } from '@/components/ui/reorderable';
import { Tappable } from '@/components/ui/tappable';
import { TextButton } from '@/components/ui/text-button';
import { Spacing, TextTypes } from '@/constants/theme';
import { useInlineEditor } from '@/hooks/use-inline-editor';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/lib/clock';
import { useTextScale } from '@/lib/text-size-store';

import TextPointerView from '../../../../modules/text-pointer';

import { canPause, hasCheckLabels, lineEditForm } from '../logic';
import { useGoalsStore } from '../store';
import type { GoalEntry } from '../types';

import { CheckBox } from './check-box';
import { GoalEditor } from './goal-editor';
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
export function GoalRow({
  entry,
  layout,
  onLeavePage,
}: {
  entry: GoalEntry;
  layout: GoalRowLayout;
  onLeavePage: (announcement: string) => void;
}) {
  const theme = useTheme();
  const { isOpen, open, close, lineRef } = useInlineEditor();

  if (isOpen) {
    return <GoalRowEditor entry={entry} onDone={close} onLeavePage={onLeavePage} />;
  }

  if (layout === 'stacked') {
    return (
      <View style={[styles.row, styles.rowStacked, { borderBottomColor: theme.rule }]}>
        <View style={styles.stackedBody}>
          <TitleButton ref={lineRef} entry={entry} onEdit={open} style={styles.titleStacked} />
          <ChecksGroup entry={entry} underTitle />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.row, { borderBottomColor: theme.rule }]}>
      <ChecksGroup entry={entry} />
      <TitleButton ref={lineRef} entry={entry} onEdit={open} style={styles.titlePress} />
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
        const position =
          entry.checks.length > 1 ? `check ${i + 1} of ${entry.checks.length}` : undefined;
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
  ref,
}: {
  entry: GoalEntry;
  onEdit: () => void;
  style?: StyleProp<ViewStyle>;
  ref: Ref<View>;
}) {
  const scale = useTextScale();
  const handle = useReorderHandle();

  return (
    // pan-y leaves a touch on the title free to scroll the page on web.
    <GestureDetector gesture={handle.gesture} touchAction="pan-y">
      <Tappable
        {...handle.pressableProps}
        ref={ref}
        style={[styles.title, handle.isLifted && styles.lifted, style]}
        accessibilityLabel={`Edit ${entry.title}`}
        onPress={handle.unlessLifted(onEdit)}>
        <ThemedText>{entry.title}</ThemedText>
        <TextPointerView beamLength={TextTypes.default.lineHeight * scale} />
      </Tappable>
    </GestureDetector>
  );
}

function GoalRowEditor({
  entry,
  onDone,
  onLeavePage,
}: {
  entry: GoalEntry;
  onDone: () => void;
  onLeavePage: (announcement: string) => void;
}) {
  const today = useToday();
  const updateGoal = useGoalsStore((s) => s.updateGoal);
  const removeGoal = useGoalsStore((s) => s.removeGoal);
  const saveForLater = useGoalsStore((s) => s.saveForLater);
  const pauseGoal = useGoalsStore((s) => s.pauseGoal);
  const templates = useGoalsStore((s) => s.templates);
  const entries = useGoalsStore((s) => s.entries);
  const goals = { templates, entries };
  const form = lineEditForm(goals, entry, today);
  const isPausable = canPause(goals, entry, today);
  const titleNow = () =>
    useGoalsStore.getState().entries.find((e) => e.id === entry.id)?.title ?? entry.title;

  return (
    <GoalEditor
      initial={form.draft}
      cadence={entry.cadence}
      canRepeat={form.canRepeat}
      onSubmit={(draft) => {
        updateGoal(entry.id, draft);
        onDone();
      }}
      onCancel={onDone}
      remove={{
        label: form.stopsGoal ? 'Remove & stop repeating' : 'Remove',
        message: form.stopsGoal
          ? `Remove “${entry.title}” from this page and stop it repeating in future periods?`
          : `Remove “${entry.title}” from this page?`,
        onConfirm: () => {
          removeGoal(entry.id);
          onLeavePage(`Removed ${entry.title}`);
        },
      }}
      extraAction={({ draft, canSubmit }) => (
        <>
          {form.canSaveForLater && !draft.repeats && (
            <TextButton
              label="Save For Later"
              isDisabled={!canSubmit}
              onPress={() => {
                saveForLater(entry.id, draft);
                onLeavePage(`${titleNow()} saved for later`);
              }}
            />
          )}
          {isPausable && draft.repeats && (
            <TextButton
              label="Pause"
              isDisabled={!canSubmit}
              onPress={() => {
                pauseGoal(entry.id, draft);
                onDone();
                onLeavePage(`${titleNow()} paused`);
              }}
            />
          )}
        </>
      )}
    />
  );
}

const textCursor = Platform.OS === 'web' ? ({ cursor: 'text' } as unknown as ViewStyle) : {};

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
  title: {
    paddingHorizontal: Spacing.one,
    marginHorizontal: -Spacing.one,
    ...textCursor,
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
});
