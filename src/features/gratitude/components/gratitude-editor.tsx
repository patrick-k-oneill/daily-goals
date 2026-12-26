import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ListTextInput } from '@/components/ui/list-text-input';
import { streakHeadingLabel, streakLabel } from '@/components/ui/streak';
import { StreakLine } from '@/components/ui/streak-line';
import { Spacing } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTextType } from '@/hooks/use-text-type';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/lib/clock';
import { formatDayLong, type DayKey } from '@/lib/dates';

import { currentStreak, hasEntry, reflectionDateFor } from '../logic';
import { useGratitudeStore } from '../store';

const GRATITUDE_HEADING = 'I am Grateful for:';

/** Room for five lines of the entry at 100%; it grows with the text size. */
const INPUT_MIN_HEIGHT = 140;

/**
 * The morning ritual card: written today, about yesterday — exactly like
 * writing on the previous day's pad page. Fully controlled by the store;
 * zustand persist saves each edit.
 */
export function GratitudeEditor({ reflectionDate }: { reflectionDate: DayKey }) {
  const theme = useTheme();
  const scale = useTextScale();
  const entryType = useTextType('gratitudeEntry');
  const today = useToday();
  const entries = useGratitudeStore((s) => s.entries);
  const saveEntry = useGratitudeStore((s) => s.saveEntry);

  const text = entries[reflectionDate]?.text ?? '';
  const streak = streakLabel(currentStreak(entries, reflectionDate), 'day');
  // Only the current morning gets the example prompt; a catch-up editor must
  // never show placeholder text that could read as a written entry.
  const placeholder =
    reflectionDate === reflectionDateFor(today)
      ? 'Good coffee, a long walk, a call with an old friend…'
      : 'Nothing written for this morning yet…';

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View>
        {streak && <StreakLine label={streak} />}
        <ThemedText
          type="hand"
          role="heading"
          aria-level={2}
          accessibilityLabel={streakHeadingLabel(GRATITUDE_HEADING, streak)}>
          {GRATITUDE_HEADING}
        </ThemedText>
      </View>

      <ThemedText type="small" themeColor="textSecondary">
        Reflecting on {formatDayLong(reflectionDate)}
      </ThemedText>

      <ListTextInput
        value={text}
        onChangeText={(next) => saveEntry(reflectionDate, next)}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        style={[
          entryType,
          styles.input,
          { minHeight: INPUT_MIN_HEIGHT * scale, color: theme.text },
        ]}
        accessibilityLabel="Gratitude journal entry"
      />

      {hasEntry(entries, reflectionDate) && (
        <ThemedText type="small" themeColor="textSecondary" style={styles.saved}>
          Saved ✓
        </ThemedText>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
  },
  input: {
    textAlignVertical: 'top',
    paddingTop: Spacing.two,
  },
  saved: {
    alignSelf: 'flex-end',
  },
});
