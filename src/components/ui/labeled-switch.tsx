import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { SwitchPress } from '@/components/ui/toggle-switch';
import { useTapTarget } from '@/components/ui/use-tap-target';
import { Spacing } from '@/constants/theme';

interface LabeledSwitchProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}

/** A switch with its name in small secondary type before it; the whole row answers a tap. */
export function LabeledSwitch({ label, value, onValueChange }: LabeledSwitchProps) {
  const { inset, onContentLayout } = useTapTarget();
  return (
    <SwitchPress
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={label}
      style={inset}>
      {(track) => (
        <View style={styles.row} onLayout={onContentLayout}>
          <ThemedText type="small" themeColor="textSecondary">
            {label}
          </ThemedText>
          {track}
        </View>
      )}
    </SwitchPress>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
