import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PrimaryButton, TextButton } from '@/components/ui/form';
import { Tappable } from '@/components/ui/tappable';
import { Layout, Spacing } from '@/constants/theme';
import { scaleTextStyle } from '@/features/text-size/logic';
import { useTextScale } from '@/features/text-size/store';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { announce } from '@/lib/announce';
import {
  addMonths,
  formatDayLong,
  formatMonth,
  monthGrid,
  monthStart,
  parseDayKey,
  type DayKey,
} from '@/lib/dates';

const WEEKDAY_INITIALS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** A day cell's height at 100%: a full tap target. It grows with the text size. */
const DAY_CELL_HEIGHT = 44;
const DAY_MARK_SIZE = 34;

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
  const isLatestMonth = month >= monthStart(today);

  const turnMonth = (by: number) => {
    const next = addMonths(month, by);
    setMonth(next);
    announce(formatMonth(next));
  };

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
        {isLatestMonth ? (
          <View style={{ width: Spacing.three * scale }} />
        ) : (
          <TextButton
            label="›"
            type="handSmall"
            accessibilityLabel="Next month"
            onPress={() => turnMonth(1)}
          />
        )}
      </View>

      <View style={styles.weekRow}>
        {WEEKDAY_INITIALS.map((initial, i) => (
          <ThemedText
            // Fixed weekday header — position is the identity.
            // react-doctor-disable-next-line react-doctor/no-array-index-as-key
            key={i}
            type="small"
            themeColor="textSecondary"
            style={scaleTextStyle(styles.weekdayLabel, scale)}>
            {initial}
          </ThemedText>
        ))}
      </View>

      {monthGrid(month).map((week) => (
        <View key={week.find(Boolean) ?? 'lead'} style={styles.weekRow}>
          {week.map((day, i) =>
            day ? (
              <DayCell
                key={day}
                day={day}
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

      {selected !== today && <GoToToday onPress={() => onSelect(today)} />}
    </View>
  );
}

const GO_TO_TODAY = 'Go to Today';
const GO_TO_TODAY_LABEL = 'Go to today’s page';

function GoToToday({ onPress }: { onPress: () => void }) {
  const isYellowReadableOnPage = useColorScheme() === 'dark';

  if (!isYellowReadableOnPage) {
    return (
      <View style={styles.goToTodayPill}>
        <PrimaryButton
          label={GO_TO_TODAY}
          accessibilityLabel={GO_TO_TODAY_LABEL}
          onPress={onPress}
        />
      </View>
    );
  }

  return (
    <Tappable
      accessibilityLabel={GO_TO_TODAY_LABEL}
      hitSlop={8}
      onPress={onPress}
      style={({ hovered }) => [styles.goToToday, hovered && styles.goToTodayHovered]}>
      <ThemedText type="smallBold" themeColor="primary">
        {GO_TO_TODAY}
      </ThemedText>
    </Tappable>
  );
}

function DayCell({
  day,
  isToday,
  isSelected,
  isPickable,
  onPress,
}: {
  day: DayKey;
  isToday: boolean;
  isSelected: boolean;
  isPickable: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const scale = useTextScale();
  const markSize = DAY_MARK_SIZE * scale;

  return (
    <Tappable
      disabled={!isPickable}
      accessibilityLabel={`${formatDayLong(day)}${isToday ? ', today' : ''}`}
      aria-selected={isSelected}
      aria-disabled={!isPickable}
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
          <ThemedText
            type={isToday ? 'smallBold' : 'small'}
            themeColor={isPickable ? 'text' : 'border'}>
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
  weekRow: {
    flexDirection: 'row',
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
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
    paddingHorizontal: Spacing.three,
  },
  goToTodayHovered: {
    opacity: 0.6,
  },
  goToTodayPill: {
    alignSelf: 'center',
    paddingVertical: Spacing.one,
  },
});
