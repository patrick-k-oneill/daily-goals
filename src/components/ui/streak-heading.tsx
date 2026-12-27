import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { streakHeadingLabel } from '@/components/ui/streak';

export interface StreakHeadingProps {
  title: string;
  streak?: string;
  align: 'center' | 'start';
  isLive?: boolean;
  titleInset?: number;
  children?: ReactNode;
}

export function StreakHeading({
  title,
  streak,
  align,
  isLive = false,
  titleInset = 0,
  children,
}: StreakHeadingProps) {
  const isCentered = align === 'center';

  return (
    <View>
      {streak && (
        <ThemedText
          type="smallBold"
          themeColor="textSecondary"
          style={isCentered && styles.centered}
          aria-hidden>
          <ThemedText type="smallBold" themeColor="accent">
            ★
          </ThemedText>{' '}
          {streak}
        </ThemedText>
      )}
      <View
        style={[
          isCentered ? styles.centeredRow : styles.startRow,
          { paddingHorizontal: titleInset },
        ]}>
        <View style={styles.titleBox}>
          <ThemedText
            type="hand"
            role="heading"
            aria-level={2}
            accessibilityLabel={streakHeadingLabel(title, streak)}
            style={isCentered && styles.centered}
            aria-live={isLive ? 'polite' : undefined}>
            {title}
          </ThemedText>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centeredRow: {
    alignItems: 'center',
  },
  startRow: {
    alignItems: 'flex-start',
  },
  titleBox: {
    maxWidth: '100%',
  },
  centered: {
    textAlign: 'center',
  },
});
