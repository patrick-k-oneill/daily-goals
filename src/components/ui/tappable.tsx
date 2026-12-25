import { useState, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type View,
  type ViewStyle,
} from 'react-native';

import { HoverDetector } from '@/components/ui/hover-detector';

export interface TapState {
  hovered: boolean;
  pressed: boolean;
}

type TappableProps = Omit<PressableProps, 'children' | 'style' | 'onHoverIn' | 'onHoverOut'> & {
  style?: StyleProp<ViewStyle> | ((state: TapState) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: TapState) => ReactNode);
  ref?: Ref<View>;
};

export function Tappable({ style, children, ...props }: TappableProps) {
  const [hovered, setHovered] = useState(false);
  return (
    <HoverDetector onHoverChange={setHovered}>
      {(hoverProps) => (
        <Pressable
          accessibilityRole="button"
          {...props}
          {...hoverProps}
          style={({ pressed }) => [
            pressed && styles.pressed,
            typeof style === 'function' ? style({ hovered, pressed }) : style,
          ]}>
          {({ pressed }) =>
            typeof children === 'function' ? children({ hovered, pressed }) : children
          }
        </Pressable>
      )}
    </HoverDetector>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
});
