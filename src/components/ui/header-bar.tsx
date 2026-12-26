import type { ReactNode, Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { Spacing, type ThemeColor } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTapTarget } from '@/hooks/use-tap-target';

const BAR_HEIGHT = 40;

export function HeaderBar({ children }: { children: ReactNode }) {
  const scale = useTextScale();
  return <View style={[styles.bar, { minHeight: BAR_HEIGHT * scale }]}>{children}</View>;
}

interface HeaderButtonProps {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  themeColor?: ThemeColor;
  type?: ThemedTextProps['type'];
  ref?: Ref<View>;
  buttonRef?: Ref<View>;
  isLabelLive?: boolean;
}

export function HeaderButton({
  label,
  accessibilityLabel,
  onPress,
  themeColor = 'textSecondary',
  type = 'handSmall',
  ref,
  buttonRef,
  isLabelLive = false,
}: HeaderButtonProps) {
  const { inset, onContentLayout } = useTapTarget();
  return (
    <Tappable
      ref={buttonRef}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={inset}>
      {({ hovered }) => (
        <View ref={ref} onLayout={onContentLayout}>
          <ThemedText
            type={type}
            themeColor={hovered ? 'text' : themeColor}
            aria-live={isLabelLive ? 'polite' : undefined}>
            {label}
          </ThemedText>
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
});
