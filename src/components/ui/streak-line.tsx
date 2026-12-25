import { Text, type StyleProp, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';

interface StreakLineProps {
  label: string;
  style?: StyleProp<TextStyle>;
}

export function StreakLine({ label, style }: StreakLineProps) {
  return (
    <ThemedText type="smallBold" themeColor="accent" style={style} aria-label={label}>
      <Text aria-hidden>★ </Text>
      {label}
    </ThemedText>
  );
}
