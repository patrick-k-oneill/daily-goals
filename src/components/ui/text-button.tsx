import type { Ref } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import type { TapTargetGrowth } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
import type { ThemeColor } from '@/constants/theme';
import { useTapTarget } from '@/hooks/use-tap-target';

interface TextButtonProps {
  label: string;
  onPress: () => void;
  themeColor?: ThemeColor;
  type?: ThemedTextProps['type'];
  accessibilityLabel?: string;
  targetGrowth?: TapTargetGrowth;
  isDisabled?: boolean;
  isLabelLive?: boolean;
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
  isLabelLive = false,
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
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={[shrinks && styles.shrinks, style, inset]}>
      {({ hovered }) => {
        const isHovered = hovered && !isDisabled;
        return (
          <View ref={textRef} onLayout={onContentLayout} style={shrinks && styles.shrinks}>
            <ThemedText
              type={type}
              themeColor={isHovered && isQuiet ? 'text' : themeColor}
              aria-live={isLabelLive ? 'polite' : undefined}
              style={[
                shrinks && styles.shrinks,
                isHovered && !isQuiet && styles.underlined,
                isDisabled && styles.disabled,
              ]}>
              {label}
            </ThemedText>
          </View>
        );
      }}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  disabled: {
    opacity: 0.4,
  },
  shrinks: {
    flexShrink: 1,
  },
  underlined: {
    textDecorationLine: 'underline',
  },
});
