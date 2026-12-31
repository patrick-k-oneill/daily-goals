import type { Ref } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import type { TapTargetGrowth } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
import { useTapTarget } from '@/components/ui/use-tap-target';
import type { ThemeColor } from '@/constants/theme';

interface TextButtonProps {
  label: string;
  onPress: () => void;
  themeColor?: ThemeColor;
  type?: ThemedTextProps['type'];
  accessibilityLabel?: string;
  targetGrowth?: TapTargetGrowth;
  isDisabled?: boolean;
  shrinks?: boolean;
  style?: StyleProp<ViewStyle>;
  ref?: Ref<View>;
  textRef?: Ref<View>;
}

/**
 * A control drawn as text alone. Under the pointer a grey one darkens, like
 * a line button; one whose color carries meaning keeps it and underlines.
 */
export function TextButton({
  label,
  onPress,
  themeColor = 'textSecondary',
  type = 'small',
  accessibilityLabel,
  targetGrowth,
  isDisabled = false,
  shrinks = false,
  style,
  ref,
  textRef,
}: TextButtonProps) {
  const { inset, onContentLayout } = useTapTarget(targetGrowth);
  const isQuiet = themeColor === 'textSecondary';
  return (
    <Tappable
      ref={ref}
      accessibilityLabel={accessibilityLabel}
      isDisabled={isDisabled}
      onPress={onPress}
      style={[shrinks && styles.shrinks, style, inset]}>
      {({ hovered }) => (
        <View ref={textRef} onLayout={onContentLayout} style={shrinks && styles.shrinks}>
          <ThemedText
            type={type}
            themeColor={hovered && isQuiet ? 'text' : themeColor}
            style={[shrinks && styles.shrinks, hovered && !isQuiet && styles.underlined]}>
            {label}
          </ThemedText>
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  shrinks: {
    flexShrink: 1,
  },
  underlined: {
    textDecorationLine: 'underline',
  },
});
