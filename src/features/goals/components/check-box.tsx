import { Platform, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { Spacing, TextTypes } from '@/constants/theme';
import { useTextScale } from '@/features/text-size/store';
import { useTheme } from '@/hooks/use-theme';
import { selectionTap } from '@/lib/haptics';

import type { CheckState } from '../types';

import { CHECK_BOX_GAP, CHECK_BOX_SIZE, type CheckTapReach } from './goal-row-layout';

interface CheckBoxProps {
  state: CheckState;
  onCycle: () => void;
  /** Tiny label above the box, like Fitness's Legs/Push/Pull. */
  label?: string;
  /** Hold the label line open without a label, so a row's boxes stay level. */
  reserveLabelLine?: boolean;
  accessibilityLabel: string;
  tapReach: CheckTapReach;
}

/** One pad checkbox. Tap cycles blank → ✓ done → ✕ missed → blank. */
export function CheckBox({
  state,
  onCycle,
  label,
  reserveLabelLine,
  accessibilityLabel,
  tapReach,
}: CheckBoxProps) {
  const theme = useTheme();
  const scale = useTextScale();
  // The box grows with its mark so the glyph never spills past the border.
  const boxSide = CHECK_BOX_SIZE * scale;
  const boxSize = { width: boxSide, height: boxSide };
  const tapArea = {
    paddingTop: tapReach.above,
    marginTop: -tapReach.above,
    paddingBottom: tapReach.below,
    marginBottom: -tapReach.below,
    paddingHorizontal: CHECK_BOX_GAP / 2,
    marginHorizontal: -CHECK_BOX_GAP / 2,
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        <ThemedText aria-hidden type="checkLabel" themeColor="textSecondary">
          {label}
        </ThemedText>
      ) : null}
      {!label && reserveLabelLine ? (
        <View style={{ height: TextTypes.checkLabel.lineHeight * scale }} />
      ) : null}
      <Tappable
        accessibilityRole="checkbox"
        aria-checked={state === 'done'}
        accessibilityLabel={
          isWeb && state === 'missed' ? `${accessibilityLabel}, missed` : accessibilityLabel
        }
        aria-valuetext={!isWeb && state === 'missed' ? 'missed' : undefined}
        onPress={() => {
          selectionTap();
          onCycle();
        }}
        style={tapArea}>
        {({ hovered }) => (
          <View
            style={[
              styles.box,
              boxSize,
              { borderColor: hovered ? theme.text : theme.textSecondary },
              hovered && { backgroundColor: theme.backgroundElement },
            ]}>
            {state === 'done' && <ThemedText type="checkMark">✓</ThemedText>}
            {state === 'missed' && (
              <ThemedText type="checkMark" themeColor="missed">
                ✕
              </ThemedText>
            )}
          </View>
        )}
      </Tappable>
    </View>
  );
}

const isWeb = Platform.OS === 'web';

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: Spacing.half,
  },
  box: {
    borderWidth: 1.5,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
