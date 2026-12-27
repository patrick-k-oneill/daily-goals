import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { StreakHeading } from '@/components/ui/streak-heading';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export interface SectionHeaderProps {
  title: string;
  streak?: string;
  /** Marks drawn over the title, in a box the size of its text. */
  titleFlourish?: ReactNode;
  /** Room kept clear either side of the title, for a flourish that overhangs it. */
  titleInset?: number;
  children?: ReactNode;
}

export function SectionHeader({
  title,
  streak,
  titleFlourish,
  titleInset = 0,
  children,
}: SectionHeaderProps) {
  const theme = useTheme();

  return (
    <View style={[styles.container, { borderBottomColor: theme.text }]}>
      <StreakHeading title={title} streak={streak} align="center" isLive titleInset={titleInset}>
        {titleFlourish}
      </StreakHeading>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 2,
    paddingBottom: Spacing.one,
  },
});
