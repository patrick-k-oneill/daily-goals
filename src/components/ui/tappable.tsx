import type { ReactNode, Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type View,
  type ViewStyle,
} from 'react-native';

import { useHover } from '@/hooks/use-hover';

export interface TapState {
  hovered: boolean;
  pressed: boolean;
}

type TappableProps = Omit<
  PressableProps,
  | 'children'
  | 'style'
  | 'onHoverIn'
  | 'onHoverOut'
  | 'disabled'
  | 'accessibilityState'
  | 'aria-disabled'
> & {
  style?: StyleProp<ViewStyle> | ((state: TapState) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: TapState) => ReactNode);
  isDisabled?: boolean;
  ref?: Ref<View>;
};

export function Tappable({ style, children, isDisabled = false, ...props }: TappableProps) {
  const { hovered, hoverProps } = useHover();
  const tapState = (pressed: boolean): TapState => ({
    hovered: hovered && !isDisabled,
    pressed: pressed && !isDisabled,
  });
  return (
    <Pressable
      accessibilityRole="button"
      {...Platform.select({ web: { tabIndex: 0 as const }, default: {} })}
      {...props}
      {...hoverProps}
      disabled={isDisabled}
      aria-disabled={isDisabled}
      style={({ pressed }) => {
        const state = tapState(pressed);
        return [
          state.pressed && styles.pressed,
          typeof style === 'function' ? style(state) : style,
        ];
      }}>
      {({ pressed }) => (typeof children === 'function' ? children(tapState(pressed)) : children)}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
});
