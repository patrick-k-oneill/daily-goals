import { requireNativeView } from 'expo';
import { StyleSheet, View, type ViewProps } from 'react-native';

import type { TextPointerViewProps } from './TextPointerView';

const NativeView = requireNativeView<ViewProps & TextPointerViewProps>('TextPointer');

export default function TextPointerView({ beamLength }: TextPointerViewProps) {
  return (
    <View collapsable={false} style={StyleSheet.absoluteFill}>
      <NativeView beamLength={beamLength} style={styles.inert} />
    </View>
  );
}

const styles = StyleSheet.create({
  inert: {
    position: 'absolute',
    pointerEvents: 'none',
  },
});
