import { requireNativeView } from 'expo';
import { useState } from 'react';
import type { NativeSyntheticEvent, ViewProps } from 'react-native';

import type { HangingIndentViewProps } from './HangingIndentView';

interface NativeViewProps extends ViewProps {
  markers: readonly string[];
  onTextHeightChange: (event: NativeSyntheticEvent<{ height: number }>) => void;
}

const NativeView = requireNativeView<NativeViewProps>('HangingIndent');

export default function HangingIndentView({ markers, children }: HangingIndentViewProps) {
  const [textHeight, setTextHeight] = useState(0);
  return (
    <NativeView
      markers={markers}
      onTextHeightChange={(e) => setTextHeight(e.nativeEvent.height)}
      style={{ minHeight: textHeight }}>
      {children}
    </NativeView>
  );
}
