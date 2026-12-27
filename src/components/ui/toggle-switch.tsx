import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Tappable } from '@/components/ui/tappable';
import { Layout } from '@/constants/theme';
import { scaleLengths } from '@/features/text-size/logic';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { selectionTap } from '@/lib/haptics';

const TRACK = { width: 50, height: 30 };
const KNOB_INSET = 3;
const SLIDE_MS = 140;

interface SwitchTrackProps {
  value: boolean;
  hovered: boolean;
}

function SwitchTrack({ value, hovered }: SwitchTrackProps) {
  const theme = useTheme();
  const scale = useTextScale();
  const track = scaleLengths(TRACK, scale);
  const knobInset = KNOB_INSET * scale;
  const knobSize = track.height - 2 * (Layout.primaryEdgeWidth + knobInset);
  const knobTravel = track.width - track.height;
  const slide = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    slide.set(withTiming(value ? 1 : 0, { duration: SLIDE_MS }));
  }, [value, slide]);

  const knobPosition = useAnimatedStyle(() => ({
    transform: [{ translateX: slide.get() * knobTravel }],
  }));

  const trackColors = value
    ? {
        backgroundColor: hovered ? theme.primaryPressed : theme.primary,
        borderColor: theme.primaryEdge,
      }
    : {
        backgroundColor: theme.backgroundElement,
        borderColor: hovered ? theme.textSecondary : theme.border,
      };

  return (
    <View
      style={[
        styles.track,
        track,
        { borderRadius: track.height / 2, padding: knobInset },
        trackColors,
      ]}>
      <Animated.View
        style={[
          {
            width: knobSize,
            height: knobSize,
            borderRadius: knobSize / 2,
            backgroundColor: value ? theme.onPrimary : theme.textSecondary,
          },
          knobPosition,
        ]}
      />
    </View>
  );
}

interface SwitchPressProps {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  children: (track: ReactNode) => ReactNode;
}

export function SwitchPress({
  value,
  onValueChange,
  accessibilityLabel,
  accessibilityHint,
  style,
  children,
}: SwitchPressProps) {
  return (
    <Tappable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      aria-checked={value}
      onPress={() => {
        selectionTap();
        onValueChange(!value);
      }}
      style={style}>
      {({ hovered }) => children(<SwitchTrack value={value} hovered={hovered} />)}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  track: {
    borderWidth: Layout.primaryEdgeWidth,
    justifyContent: 'center',
  },
});
