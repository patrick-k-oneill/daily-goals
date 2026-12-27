import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { Spacing } from '@/constants/theme';
import { scaleTextStyle } from '@/features/text-size/logic';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { selectionTap } from '@/lib/haptics';

import type { CheckState } from '../types';

import { CHECK_BOX_SIZE } from './goal-row-layout';

/** The label's line box at 100%; a labelless box in a labeled row reserves the same. */
const LABEL_LINE_HEIGHT = 12;

interface CheckBoxProps {
  state: CheckState;
  onCycle: () => void;
  /** Tiny label above the box, like Fitness's Legs/Push/Pull. */
  label?: string;
  /** Hold the label line open without a label, so a row's boxes stay level. */
  reserveLabelLine?: boolean;
  accessibilityLabel: string;
}

/** One pad checkbox. Tap cycles blank → ✓ done → ✕ missed → blank. */
export function CheckBox({
  state,
  onCycle,
  label,
  reserveLabelLine,
  accessibilityLabel,
}: CheckBoxProps) {
  const theme = useTheme();
  const scale = useTextScale();
  // The box grows with its mark so the glyph never spills past the border.
  const boxSize = { width: CHECK_BOX_SIZE * scale, height: CHECK_BOX_SIZE * scale };
  const mark = scaleTextStyle(styles.mark, scale);

  return (
    <View style={styles.wrap}>
      {label ? (
        <ThemedText
          type="small"
          themeColor="textSecondary"
          style={scaleTextStyle(styles.label, scale)}>
          {label}
        </ThemedText>
      ) : null}
      {!label && reserveLabelLine ? <View style={{ height: LABEL_LINE_HEIGHT * scale }} /> : null}
      <Tappable
        accessibilityRole="checkbox"
        aria-checked={state === 'done'}
        accessibilityLabel={
          state === 'missed' ? `${accessibilityLabel}, missed` : accessibilityLabel
        }
        hitSlop={6}
        onPress={() => {
          selectionTap();
          onCycle();
        }}
        style={({ hovered }) => [
          styles.box,
          boxSize,
          { borderColor: hovered ? theme.text : theme.textSecondary },
          hovered && { backgroundColor: theme.backgroundElement },
        ]}>
        {state === 'done' && <ThemedText style={mark}>✓</ThemedText>}
        {state === 'missed' && (
          <ThemedText style={mark} themeColor="missed">
            ✕
          </ThemedText>
        )}
      </Tappable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: Spacing.half,
  },
  label: {
    fontSize: 10,
    lineHeight: LABEL_LINE_HEIGHT,
  },
  box: {
    borderWidth: 1.5,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: 700,
  },
});
