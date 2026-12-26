import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';

const BAR_HEIGHT = 40;

export function HeaderBar({ children }: { children: ReactNode }) {
  const scale = useTextScale();
  return <View style={[styles.bar, { minHeight: BAR_HEIGHT * scale }]}>{children}</View>;
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
});
