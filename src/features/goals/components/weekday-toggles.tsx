import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
import { Layout, Spacing } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { WEEKDAYS } from '@/lib/dates';
import { selectionTap } from '@/lib/haptics';

import { toggleWeekday } from '../logic';

/** The toggle's diameter at 100%; it grows with the text size. */
const TOGGLE_SIZE = 30;
/** A cell's width at 100%: narrow enough for seven to sit on one line of a phone-width form. */
const CELL_WIDTH = 40;

interface WeekdayTogglesProps {
  /** The ISO weekdays currently on. */
  value: readonly number[];
  onChange: (weekdays: readonly number[]) => void;
}

/**
 * The M T W T F S S row of a repeating daily goal: one checkbox per weekday,
 * ink-filled when on. The only day left on is shown dimmed and can't be turned off.
 */
export function WeekdayToggles({ value, onChange }: WeekdayTogglesProps) {
  const toggle = (day: number) => {
    selectionTap();
    onChange(toggleWeekday(value, day));
  };

  return (
    <View style={styles.row}>
      {WEEKDAYS.map((weekday) => (
        <WeekdayToggle
          key={weekday.day}
          letter={weekday.letter}
          name={weekday.name}
          checked={value.includes(weekday.day)}
          isLastDay={value.length === 1 && value[0] === weekday.day}
          onPress={() => toggle(weekday.day)}
        />
      ))}
    </View>
  );
}

function WeekdayToggle({
  letter,
  name,
  checked,
  isLastDay,
  onPress,
}: {
  letter: string;
  name: string;
  checked: boolean;
  isLastDay: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const scale = useTextScale();
  // The circle grows with its letter so the glyph never spills past the border.
  const diameter = TOGGLE_SIZE * scale;
  const toggleSize = { width: diameter, height: diameter, borderRadius: diameter / 2 };

  return (
    <Tappable
      accessibilityRole="checkbox"
      aria-checked={checked}
      accessibilityLabel={name}
      isDisabled={isLastDay}
      onPress={onPress}
      style={[styles.cell, { width: CELL_WIDTH * scale }]}>
      {({ hovered }) => (
        <View
          style={[
            styles.toggle,
            toggleSize,
            checked
              ? { backgroundColor: theme.primary, borderColor: theme.primaryEdge }
              : { borderColor: hovered ? theme.textSecondary : theme.border },
            !checked && hovered && { backgroundColor: theme.backgroundElement },
          ]}>
          <ThemedText type="smallBold" themeColor={checked ? 'onPrimary' : 'textSecondary'}>
            {letter}
          </ThemedText>
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  // Wraps once the cells outgrow the form's width at a larger text size.
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.half,
    alignSelf: 'flex-start',
  },
  // A real tap target's height (hitSlop doesn't extend DOM hit areas on web).
  cell: {
    minHeight: MIN_TAP_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggle: {
    borderWidth: Layout.primaryEdgeWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
