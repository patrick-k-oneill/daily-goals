import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { SwitchTrack } from '@/components/ui/toggle-switch';
import { useTapTarget } from '@/components/ui/use-tap-target';
import { Spacing } from '@/constants/theme';
import { selectionTap } from '@/lib/haptics';

interface LabeledSwitchProps {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}

/** A switch with its name in small secondary type before it; the whole row answers a tap. */
export function LabeledSwitch({ label, value, onValueChange }: LabeledSwitchProps) {
  const { inset, onContentLayout } = useTapTarget();
  return (
    <Tappable
      accessibilityRole="switch"
      accessibilityLabel={label}
      aria-checked={value}
      onPress={() => {
        selectionTap();
        onValueChange(!value);
      }}
      style={inset}>
      {({ hovered }) => (
        <View style={styles.row} onLayout={onContentLayout}>
          <ThemedText type="small" themeColor="textSecondary">
            {label}
          </ThemedText>
          <SwitchTrack value={value} hovered={hovered} />
        </View>
      )}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
