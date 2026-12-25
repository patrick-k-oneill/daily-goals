import { useState } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';
import { selectionTap } from '@/lib/haptics';

import { useDeclinesStore } from '../declines-store';
import { suggestionNote, suggestionSourceId, suggestionsFor } from '../logic';
import { useRemindersStore } from '../reminders-store';
import { useGoalsStore } from '../store';
import type { Cadence, Suggestion } from '../types';

/** Ink at this opacity reads as pencil beside a written line, and stays legible on both papers. */
const SUGGESTION_OPACITY = 0.65;

/** The room a suggestion's title needs beside its actions at 100%; with less, they move under it. */
const MIN_TITLE_WIDTH = 120;

/** The least width and height of an action at 100%: a full tap target. It grows with the text. */
const ACTION_SIZE = 44;

/**
 * A section's suggestions, one row each, between its last line and the next
 * blank one. Renders nothing on a past page.
 */
export function SuggestionRows({ cadence, periodKey }: { cadence: Cadence; periodKey: string }) {
  const today = useToday();
  const entries = useGoalsStore((s) => s.entries);
  const tombstones = useGoalsStore((s) => s.tombstones);
  const declinedSuggestions = useGoalsStore((s) => s.declinedSuggestions);
  const putOffSuggestions = useGoalsStore((s) => s.putOffSuggestions);
  const reminders = useRemindersStore((s) => s.reminders);

  const pad = { entries, tombstones, declinedSuggestions, putOffSuggestions };
  const suggestions = suggestionsFor(pad, cadence, periodKey, today, reminders);
  return suggestions.map((suggestion) => (
    <SuggestionRow
      key={suggestionSourceId(suggestion)}
      suggestion={suggestion}
      periodKey={periodKey}
      note={suggestionNote(suggestion, today)}
    />
  ));
}

/**
 * A goal the pad offers, pencilled rather than written: its title and where
 * it comes from, faded, with no checks, then Add (+), Later and Decline (×).
 */
function SuggestionRow({
  suggestion,
  periodKey,
  note,
}: {
  suggestion: Suggestion;
  periodKey: string;
  note: string;
}) {
  const theme = useTheme();
  const acceptSuggestion = useGoalsStore((s) => s.acceptSuggestion);
  const putOffSuggestion = useGoalsStore((s) => s.putOffSuggestion);
  const sourceId = suggestionSourceId(suggestion);
  const isDeclined = useDeclinesStore((s) => sourceId in s.held);
  const holdDecline = useDeclinesStore((s) => s.holdDecline);
  const undoDecline = useDeclinesStore((s) => s.undoDecline);
  const scale = useTextScale();
  const [rowHeight, setRowHeight] = useState<number>();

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
            accessibilityLiveRegion="polite"
            style={styles.declinedNote}>
            <ThemedText type="small" themeColor="textSecondary">
              Declined
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              ·
            </ThemedText>
          </View>
          <SuggestionAction
            label="Undo"
            type="small"
            themeColor="text"
            accessibilityLabel={`Undo declining ${suggestion.title}`}
            onPress={() => undoDecline(sourceId)}
            style={styles.undo}
          />
        </View>
      </View>
    );
  }

  const measure = (e: LayoutChangeEvent) => setRowHeight(e.nativeEvent.layout.height);

  return (
    <View style={[styles.row, { borderBottomColor: theme.rule }]} onLayout={measure}>
      <View
        accessible
        accessibilityLabel={`Suggested goal: ${suggestion.title}, ${note}`}
        style={[styles.pencilled, { flexBasis: MIN_TITLE_WIDTH * scale }]}>
        <ThemedText>{suggestion.title}</ThemedText>
        <ThemedText type="small">{note}</ThemedText>
      </View>
      <View style={styles.actions}>
        <SuggestionAction
          label="+"
          themeColor="text"
          accessibilityLabel="Add this goal"
          onPress={() => {
            selectionTap();
            acceptSuggestion(suggestion, periodKey);
          }}
        />
        <SuggestionAction
          label="Later"
          type="small"
          themeColor="textSecondary"
          accessibilityLabel="Suggest this goal later"
          onPress={() => putOffSuggestion(sourceId, periodKey)}
        />
        <SuggestionAction
          label="×"
          themeColor="textSecondary"
          accessibilityLabel="Decline this suggestion"
          onPress={() => {
            holdDecline(sourceId);
            announce(`Declined ${suggestion.title}. You can undo this.`);
          }}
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
}: {
  label: string;
  type?: ThemedTextProps['type'];
  themeColor: ThemeColor;
  accessibilityLabel: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const side = ACTION_SIZE * useTextScale();

  return (
    <Tappable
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
  // The actions sit at the right of the title, or together under it once it needs the whole line.
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pencilled: {
    flexGrow: 1,
    flexShrink: 1,
    opacity: SUGGESTION_OPACITY,
  },
  declined: {
    justifyContent: 'flex-start',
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
    gap: Spacing.two,
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Spacing.two,
  },
});
