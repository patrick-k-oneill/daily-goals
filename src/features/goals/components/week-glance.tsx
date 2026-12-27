import { Platform, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';

import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
import { Layout, Spacing } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { weekdayName, type DayKey } from '@/lib/dates';

import {
  glanceDayLabel,
  weekGlance,
  weekGlanceLabel,
  type DayMark,
  type GlanceDay,
} from '../logic';
import { useRewardsStore } from '../rewards-store';
import { useGoalsStore } from '../store';

const DOT_SIZE = 10;
const ROW_ROLE = Platform.select({ web: { role: 'group' as const }, default: {} });

interface WeekGlanceProps {
  day: DayKey;
  today: DayKey;
  onShowDay: (day: DayKey) => void;
}

export function WeekGlance({ day, today, onShowDay }: WeekGlanceProps) {
  const entries = useGoalsStore((s) => s.entries);
  const settling = useRewardsStore((s) => s.settling);

  const glance = weekGlance(entries, settling, day, today);
  const turnable = glance.filter((d) => d.canTurnTo);
  const turnTo = (e: AccessibilityActionEvent) => {
    const target = turnable.find((d) => d.day === e.nativeEvent.actionName);
    if (target) onShowDay(target.day);
  };

  return (
    <View
      accessible
      accessibilityLabel={weekGlanceLabel(glance)}
      accessibilityActions={turnable.map((d) => ({
        name: d.day,
        label: `Turn to ${weekdayName(d.day)}`,
      }))}
      onAccessibilityAction={turnTo}
      {...ROW_ROLE}
      style={styles.row}>
      {glance.map((d) => (
        <GlanceDot
          key={d.day}
          glanceDay={d}
          isShown={d.day === day}
          onPress={() => onShowDay(d.day)}
        />
      ))}
    </View>
  );
}

function GlanceDot({
  glanceDay,
  isShown,
  onPress,
}: {
  glanceDay: GlanceDay;
  isShown: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const scale = useTextScale();
  const diameter = DOT_SIZE * scale;
  const discDiameter = (DOT_SIZE + 2 * Spacing.one) * scale;
  const isDisabled = !glanceDay.canTurnTo;

  return (
    <Tappable
      accessibilityLabel={glanceDayLabel(glanceDay)}
      isDisabled={isDisabled}
      aria-current={isShown ? 'page' : undefined}
      onPress={onPress}
      style={[styles.cell, isDisabled && styles.undimmed]}>
      {({ hovered }) => (
        <View
          style={[
            styles.disc,
            { width: discDiameter, height: discDiameter, borderRadius: discDiameter / 2 },
            hovered && { backgroundColor: theme.backgroundElement },
            isShown && { backgroundColor: theme.backgroundSelected },
          ]}>
          <View
            style={[
              styles.dot,
              { width: diameter, height: diameter, borderRadius: diameter / 2 },
              dotColors(theme, glanceDay.mark),
              glanceDay.mark === 'ahead' && styles.faint,
            ]}
          />
        </View>
      )}
    </Tappable>
  );
}

function dotColors(theme: ReturnType<typeof useTheme>, mark: DayMark) {
  switch (mark) {
    case 'kept':
      return { backgroundColor: theme.text, borderColor: theme.text };
    case 'open':
      return { borderColor: theme.text };
    case 'ahead':
      return { borderColor: theme.textSecondary };
  }
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignSelf: 'center',
    width: MIN_TAP_TARGET * 7,
    maxWidth: '100%',
  },
  cell: {
    flex: 1,
    minHeight: MIN_TAP_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undimmed: {
    opacity: 1,
  },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    borderWidth: Layout.primaryEdgeWidth,
  },
  faint: {
    opacity: 0.4,
  },
});
