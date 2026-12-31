import { StyleSheet, View } from 'react-native';

import { LineButton } from '@/components/ui/line-button';

export interface PageLine {
  key: string;
  label: string;
  accessibilityLabel: string;
  accessibilityHint: string;
  onPress: () => void;
  isHeld?: boolean;
}

export function PageLines({ lines }: { lines: (PageLine | undefined)[] }) {
  const shown = lines.filter((line) => line !== undefined);
  if (shown.length === 0) return null;
  return (
    <View>
      {shown.map(({ key, isHeld = false, ...line }) => (
        <View key={key} aria-hidden={isHeld} style={isHeld && styles.held}>
          <LineButton type="small" {...line} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  held: {
    opacity: 0,
    pointerEvents: 'none',
  },
});
