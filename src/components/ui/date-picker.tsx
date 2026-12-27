import { useEffect, useRef, useState, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { dayMarkSize } from '@/components/ui/date-picker-layout';
import { PrimaryButton } from '@/components/ui/form';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
import { TextButton } from '@/components/ui/text-button';
import { Layout, Spacing } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { focusForAccessibility } from '@/lib/accessibility-focus';
import { announce } from '@/lib/announce';
import {
  addMonths,
  formatDayLong,
  formatMonth,
  monthGrid,
  monthStart,
  parseDayKey,
  WEEKDAYS,
  type DayKey,
} from '@/lib/dates';

/** A day cell's height at 100%: a full tap target. It grows with the text size. */
const DAY_CELL_HEIGHT = MIN_TAP_TARGET;

export const DATE_PICKER_WIDTH = 304;

interface DatePickerProps {
  selected: DayKey;
  /** The last day that can be picked. */
  today: DayKey;
  onSelect: (day: DayKey) => void;
}

/** A month grid for picking a day up to today, opening on the selected day's month. */
export function DatePicker({ selected, today, onSelect }: DatePickerProps) {
  const scale = useTextScale();
  const [month, setMonth] = useState(() => monthStart(selected));
  const [rowWidth, setRowWidth] = useState<number>();
  const selectedDay = useRef<View>(null);
  const markSize = dayMarkSize(scale, rowWidth);
  const isLatestMonth = month >= monthStart(today);

  const turnMonth = (by: number) => {
    const next = addMonths(month, by);
    setMonth(next);
    announce(formatMonth(next));
  };

  useEffect(() => {
    void focusForAccessibility(selectedDay);
  }, []);

  return (
    <View style={styles.picker}>
      <View style={styles.monthRow}>
        <TextButton
          label="‹"
          type="handSmall"
          accessibilityLabel="Previous month"
          onPress={() => turnMonth(-1)}
        />
        <ThemedText type="handSmall" aria-live="polite">
          {formatMonth(month)}
        </ThemedText>
        <TextButton
          label="›"
          type="handSmall"
          accessibilityLabel="Next month"
          isDisabled={isLatestMonth}
          onPress={() => turnMonth(1)}
        />
      </View>

      <View style={styles.weekRow} aria-hidden>
        {WEEKDAYS.map((weekday) => (
          <ThemedText
            key={weekday.day}
            type="weekdayLetter"
            themeColor="textSecondary"
            style={styles.weekdayLabel}>
            {weekday.letter}
          </ThemedText>
        ))}
      </View>

      <View style={styles.weeks} onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}>
        {monthGrid(month).map((week) => (
          <View key={week.find(Boolean) ?? 'lead'} style={styles.weekRow}>
            {week.map((day, i) =>
              day ? (
                <DayCell
                  key={day}
                  ref={day === selected ? selectedDay : undefined}
                  day={day}
                  markSize={markSize}
                  isToday={day === today}
                  isSelected={day === selected}
                  isPickable={day <= today}
                  onPress={() => onSelect(day)}
                />
              ) : (
                // Blank grid cell — position is the identity.
                // react-doctor-disable-next-line react-doctor/no-array-index-as-key
                <View key={i} style={[styles.dayCell, { minHeight: DAY_CELL_HEIGHT * scale }]} />
              ),
            )}
          </View>
        ))}
      </View>

      {selected !== today && <GoToToday onPress={() => onSelect(today)} />}
    </View>
  );
}

const GO_TO_TODAY = 'Go to Today';
const GO_TO_TODAY_LABEL = 'Go to today’s page';

function GoToToday({ onPress }: { onPress: () => void }) {
  const isYellowReadableOnPage = useColorScheme() === 'dark';
  return (
    <View style={isYellowReadableOnPage ? styles.goToToday : styles.goToTodayPill}>
      {isYellowReadableOnPage ? (
        <TextButton
          label={GO_TO_TODAY}
          type="smallBold"
          themeColor="primary"
          accessibilityLabel={GO_TO_TODAY_LABEL}
          onPress={onPress}
        />
      ) : (
        <PrimaryButton
          label={GO_TO_TODAY}
          accessibilityLabel={GO_TO_TODAY_LABEL}
          onPress={onPress}
        />
      )}
    </View>
  );
}

function DayCell({
  ref,
  day,
  markSize,
  isToday,
  isSelected,
  isPickable,
  onPress,
}: {
  ref?: Ref<View>;
  day: DayKey;
  markSize: number;
  isToday: boolean;
  isSelected: boolean;
  isPickable: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const scale = useTextScale();

  return (
    <Tappable
      ref={ref}
      isDisabled={!isPickable}
      accessibilityLabel={`${formatDayLong(day)}${isToday ? ', today' : ''}`}
      aria-selected={isSelected}
      onPress={onPress}
      style={[styles.dayCell, { minHeight: DAY_CELL_HEIGHT * scale }]}>
      {({ hovered }) => (
        <View
          style={[
            styles.dayMark,
            { width: markSize, height: markSize, borderRadius: markSize / 2 },
            hovered && { backgroundColor: theme.backgroundElement },
            isSelected && { backgroundColor: theme.backgroundSelected },
            isToday && { borderWidth: Layout.primaryEdgeWidth, borderColor: theme.primaryEdge },
          ]}>
          <ThemedText type={isToday ? 'smallBold' : 'small'} themeColor="text">
            {parseDayKey(day).getDate()}
          </ThemedText>
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  picker: {
    gap: Spacing.one,
    padding: Spacing.one,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.two,
    paddingBottom: Spacing.one,
  },
  weeks: {
    gap: Spacing.one,
  },
  weekRow: {
    flexDirection: 'row',
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayMark: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  goToToday: {
    alignSelf: 'center',
    paddingVertical: Spacing.two,
  },
  goToTodayPill: {
    alignSelf: 'center',
    paddingVertical: Spacing.one,
  },
});
