import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { StyleSheet, type View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { LineButton } from '@/components/ui/line-button';
import { MARKERS } from '@/components/ui/list-text';
import { ListTextInput, type Focusable } from '@/components/ui/list-text-input';
import { streakLabel } from '@/components/ui/streak';
import { StreakHeading } from '@/components/ui/streak-heading';
import { useKeyboardReveal } from '@/components/ui/use-keyboard-reveal';
import { Spacing } from '@/constants/theme';
import { useTextType } from '@/hooks/use-text-type';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/lib/clock';
import { formatDayLong, formatDayWithWeekday, type DayKey } from '@/lib/dates';
import { useTextScale } from '@/lib/text-size-store';

import { currentStreak, hasEntry, missedMorning, reflectionDateFor } from '../logic';
import { useGratitudeStore } from '../store';

const GRATITUDE_HEADING = 'I am Grateful for:';

/** Room for five lines of the entry at 100%; it grows with the text size. */
const INPUT_MIN_HEIGHT = 140;

export interface GratitudeCard {
  write: () => void;
}

interface GratitudeEditorProps {
  reflectionDate: DayKey;
  ref?: Ref<GratitudeCard>;
  onShowDay?: (day: DayKey) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

/**
 * The morning ritual card: written today, about yesterday — exactly like
 * writing on the previous day's pad page. Controlled by the store, which
 * saves each edit; the bullet an empty morning starts on is shown, not saved.
 */
export function GratitudeEditor({
  reflectionDate,
  ref,
  onShowDay,
  onFocus,
  onBlur,
}: GratitudeEditorProps) {
  const theme = useTheme();
  const scale = useTextScale();
  const entryType = useTextType('gratitudeEntry');
  const today = useToday();
  const entries = useGratitudeStore((s) => s.entries);
  const saveEntry = useGratitudeStore((s) => s.saveEntry);
  const [isOfferingBullet, setIsOfferingBullet] = useState(false);
  const card = useRef<View>(null);
  const input = useRef<Focusable>(null);
  const isRevealing = useRef(false);
  const revealAboveKeyboard = useKeyboardReveal(card, () => isRevealing.current);

  useImperativeHandle(ref, () => ({
    write: () => {
      isRevealing.current = true;
      input.current?.focus();
      revealAboveKeyboard();
    },
  }));

  const text = entries[reflectionDate]?.text ?? '';
  const shownText = isOfferingBullet && text === '' ? MARKERS[0] : text;
  const streak = streakLabel(currentStreak(entries, reflectionDate), 'day');
  // Only the current morning gets the example prompt; a catch-up editor must
  // never show placeholder text that could read as a written entry.
  const isCurrentMorning = reflectionDate === reflectionDateFor(today);
  const missed = isCurrentMorning ? missedMorning(entries, today) : undefined;
  const placeholder = isCurrentMorning
    ? 'Good coffee, a long walk, a call with an old friend…'
    : 'Nothing written for this morning yet…';

  return (
    <ThemedView ref={card} type="backgroundElement" style={styles.card}>
      <StreakHeading title={GRATITUDE_HEADING} streak={streak} align="start" />

      <ThemedText type="small" themeColor="textSecondary">
        Reflecting on {formatDayLong(reflectionDate)}
      </ThemedText>

      {missed && onShowDay && <MissedMorningLine day={missed} onPress={() => onShowDay(missed)} />}

      <ListTextInput
        ref={input}
        value={shownText}
        onChangeText={(next) => {
          setIsOfferingBullet(false);
          saveEntry(reflectionDate, next);
        }}
        onFocus={() => {
          setIsOfferingBullet(text === '');
          onFocus?.();
        }}
        onBlur={() => {
          isRevealing.current = false;
          setIsOfferingBullet(false);
          onBlur?.();
          if (text !== '' && !hasEntry(entries, reflectionDate)) saveEntry(reflectionDate, '');
        }}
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

function MissedMorningLine({ day, onPress }: { day: DayKey; onPress: () => void }) {
  const label = `Nothing written about ${formatDayWithWeekday(day)} yet`;
  return (
    <LineButton
      label={`‹ ${label}`}
      type="small"
      accessibilityLabel={label}
      accessibilityHint="Turns to that day's page"
      onPress={onPress}
    />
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
