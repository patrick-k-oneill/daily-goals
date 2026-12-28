import { useRef, useState, type Ref } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import { LineButton } from '@/components/ui/line-button';
import { Tappable } from '@/components/ui/tappable';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { focusForAccessibility } from '@/lib/accessibility-focus';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';
import { confirmAction } from '@/lib/confirm';
import { selectionTap } from '@/lib/haptics';

import { useDeclinesStore } from '../declines-store';
import { suggestionNote, suggestionSourceId, suggestionsFor } from '../logic';
import { useRemindersStore } from '../reminders-store';
import { useGoalsStore } from '../store';
import type { Cadence, Suggestion } from '../types';

import {
  SUGGESTION_ACTION_SIZE,
  SUGGESTION_GAP,
  suggestionRowLayout,
  type SuggestionRowLayout,
} from './suggestion-row-layout';

/** Ink at this opacity reads as pencil beside a written line, and stays legible on both papers. */
const SUGGESTION_OPACITY = 0.65;

const NEXT_PERIOD: Record<Cadence, string> = {
  daily: 'tomorrow',
  weekly: 'next week',
  annual: 'next year',
};

/**
 * A section's suggestions, one row each, between its last line and the next
 * blank one, under "+ Add all" when two or more are offered. Renders nothing
 * on a past page.
 */
export function SuggestionRows({
  cadence,
  periodKey,
  rowWidth,
  onLeavePage,
}: {
  cadence: Cadence;
  periodKey: string;
  rowWidth: number;
  onLeavePage: (announcement: string) => void;
}) {
  const today = useToday();
  const layout = suggestionRowLayout(rowWidth, useTextScale());
  const templates = useGoalsStore((s) => s.templates);
  const entries = useGoalsStore((s) => s.entries);
  const tombstones = useGoalsStore((s) => s.tombstones);
  const declinedSuggestions = useGoalsStore((s) => s.declinedSuggestions);
  const putOffSuggestions = useGoalsStore((s) => s.putOffSuggestions);
  const reminders = useRemindersStore((s) => s.reminders);
  const held = useDeclinesStore((s) => s.held);
  const acceptSuggestions = useGoalsStore((s) => s.acceptSuggestions);

  const pad = { templates, entries, tombstones, declinedSuggestions, putOffSuggestions };
  const suggestions = suggestionsFor(pad, cadence, periodKey, today, reminders);
  const offered = suggestions.filter(
    (suggestion) => suggestion.kind !== 'paused' && !(suggestionSourceId(suggestion) in held),
  );

  return (
    <>
      {offered.length >= 2 && (
        <LineButton
          label={`+ Add all ${offered.length}`}
          accessibilityLabel={`Add all ${offered.length} suggested goals`}
          onPress={() => {
            selectionTap();
            acceptSuggestions(offered, periodKey);
            onLeavePage(`Added ${offered.length} goals`);
          }}
        />
      )}
      {suggestions.map((suggestion) => (
        <SuggestionRow
          key={suggestionSourceId(suggestion)}
          suggestion={suggestion}
          cadence={cadence}
          periodKey={periodKey}
          note={suggestionNote(suggestion, today)}
          layout={layout}
          onLeavePage={onLeavePage}
        />
      ))}
    </>
  );
}

/**
 * A goal the pad offers, pencilled rather than written: its title and where
 * it comes from, faded, with no checks, then Add (+), Later and Decline (×).
 * A paused goal's + unpauses it, and its × retires it once confirmed.
 */
function SuggestionRow({
  suggestion,
  cadence,
  periodKey,
  note,
  layout,
  onLeavePage,
}: {
  suggestion: Suggestion;
  cadence: Cadence;
  periodKey: string;
  note: string;
  layout: SuggestionRowLayout;
  onLeavePage: (announcement: string) => void;
}) {
  const theme = useTheme();
  const acceptSuggestion = useGoalsStore((s) => s.acceptSuggestion);
  const putOffSuggestion = useGoalsStore((s) => s.putOffSuggestion);
  const retireGoal = useGoalsStore((s) => s.retireGoal);
  const sourceId = suggestionSourceId(suggestion);
  const isDeclined = useDeclinesStore((s) => sourceId in s.held);
  const holdDecline = useDeclinesStore((s) => s.holdDecline);
  const undoDecline = useDeclinesStore((s) => s.undoDecline);
  const [rowHeight, setRowHeight] = useState<number>();
  const title = useRef<View>(null);
  const undo = useRef<View>(null);

  if (isDeclined) {
    return (
      <View
        style={[
          styles.row,
          styles.declined,
          { borderBottomColor: theme.rule, minHeight: rowHeight },
        ]}>
        <View style={styles.declinedLine}>
          <View
            accessible
            accessibilityLabel={`Declined suggestion: ${suggestion.title}`}
            style={styles.declinedNote}>
            <ThemedText type="small" themeColor="textSecondary">
              Declined
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              ·
            </ThemedText>
          </View>
          <SuggestionAction
            ref={undo}
            label="Undo"
            type="small"
            themeColor="text"
            accessibilityLabel={`Undo declining ${suggestion.title}`}
            onPress={() => {
              undoDecline(sourceId);
              void focusForAccessibility(title);
            }}
            style={styles.undo}
          />
        </View>
      </View>
    );
  }

  const measure = (e: LayoutChangeEvent) => setRowHeight(e.nativeEvent.layout.height);
  const inline = layout === 'inline';
  const isPaused = suggestion.kind === 'paused';

  const decline = () => {
    if (isPaused) {
      confirmAction(
        'Delete goal',
        `Delete “${suggestion.title}” for good? Past pages keep its lines.`,
        () => {
          retireGoal(sourceId);
          onLeavePage(`Deleted ${suggestion.title}`);
        },
        'Delete',
      );
      return;
    }
    holdDecline(suggestion);
    void focusForAccessibility(undo).then(() =>
      announce(`Declined ${suggestion.title}. You can undo this.`),
    );
  };

  return (
    <View
      style={[styles.row, inline && styles.inline, { borderBottomColor: theme.rule }]}
      onLayout={measure}>
      <View
        ref={title}
        accessible
        accessibilityLabel={`Suggested goal: ${suggestion.title}, ${note}`}
        style={[styles.pencilled, inline && styles.inlineTitle]}>
        <ThemedText>{suggestion.title}</ThemedText>
        <ThemedText type="small">{note}</ThemedText>
      </View>
      <View style={[styles.actions, !inline && styles.actionsBelow]}>
        <SuggestionAction
          label="+"
          themeColor="text"
          accessibilityLabel={`${isPaused ? 'Unpause' : 'Add'} ${suggestion.title}`}
          onPress={() => {
            selectionTap();
            acceptSuggestion(suggestion, periodKey);
            onLeavePage(`${isPaused ? 'Unpaused' : 'Added'} ${suggestion.title}`);
          }}
        />
        <SuggestionAction
          label="Later"
          type="small"
          themeColor="textSecondary"
          accessibilityLabel={`Suggest ${suggestion.title} later`}
          onPress={() => {
            putOffSuggestion(sourceId, periodKey);
            onLeavePage(`${suggestion.title}, suggested again ${NEXT_PERIOD[cadence]}`);
          }}
        />
        <SuggestionAction
          label="×"
          themeColor="textSecondary"
          accessibilityLabel={`${isPaused ? 'Delete' : 'Decline'} ${suggestion.title}`}
          onPress={decline}
        />
      </View>
    </View>
  );
}

function SuggestionAction({
  label,
  type = 'subtitle',
  themeColor,
  accessibilityLabel,
  onPress,
  style,
  ref,
}: {
  label: string;
  type?: ThemedTextProps['type'];
  themeColor: ThemeColor;
  accessibilityLabel: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<View>;
}) {
  const theme = useTheme();
  const side = SUGGESTION_ACTION_SIZE * useTextScale();

  return (
    <Tappable
      ref={ref}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ hovered }) => [
        styles.action,
        { minWidth: side, minHeight: side },
        style,
        hovered && { backgroundColor: theme.backgroundElement },
      ]}>
      <ThemedText type={type} themeColor={themeColor}>
        {label}
      </ThemedText>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: SUGGESTION_GAP,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pencilled: {
    opacity: SUGGESTION_OPACITY,
  },
  inlineTitle: {
    flex: 1,
  },
  declined: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  declinedLine: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  declinedNote: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  undo: {
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    gap: SUGGESTION_GAP,
  },
  actionsBelow: {
    alignSelf: 'flex-end',
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two,
  },
});
