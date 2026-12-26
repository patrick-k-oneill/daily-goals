import type { Ref } from 'react';
import { StyleSheet, type View } from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { Tappable } from '@/components/ui/tappable';
import { Spacing } from '@/constants/theme';

interface LineButtonProps {
  label: string;
  onPress: () => void;
  type?: ThemedTextProps['type'];
  accessibilityLabel?: string;
  accessibilityHint?: string;
  isLive?: boolean;
  ref?: Ref<View>;
}

export function LineButton({
  label,
  onPress,
  type = 'default',
  accessibilityLabel,
  accessibilityHint,
  isLive = false,
  ref,
}: LineButtonProps) {
  return (
    <Tappable
      ref={ref}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityLiveRegion={isLive ? 'polite' : undefined}
      onPress={onPress}
      style={styles.line}>
      {({ hovered }) => (
        <ThemedText type={type} themeColor={hovered ? 'text' : 'textSecondary'}>
          {label}
        </ThemedText>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: MIN_TAP_TARGET,
    justifyContent: 'center',
    paddingVertical: Spacing.two,
  },
});
