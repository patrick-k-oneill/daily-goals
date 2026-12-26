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

export function Tappable({ style, children, isDisabled = false, ref, ...props }: TappableProps) {
  const { hovered, hoverProps } = useHover();
  const tapState = (pressed: boolean): TapState => ({
    hovered: hovered && !isDisabled,
    pressed: pressed && !isDisabled,
  });
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      {...hoverProps}
      {...(isWeb
        ? isDisabled && ignoredPresses
        : { disabled: isDisabled, 'aria-disabled': isDisabled })}
      ref={
        isWeb
          ? (node: View | null) => {
              markDisabled(node, isDisabled);
              if (typeof ref === 'function') return ref(node);
              if (ref) ref.current = node;
            }
          : ref
      }
      style={({ pressed }) => {
        const state = tapState(pressed);
        return [
          state.pressed && styles.pressed,
          isDisabled && styles.disabled,
          typeof style === 'function' ? style(state) : style,
        ];
      }}>
      {({ pressed }) => (typeof children === 'function' ? children(tapState(pressed)) : children)}
    </Pressable>
  );
}

const isWeb = Platform.OS === 'web';

const ignoredPresses = {
  onPress: undefined,
  onPressIn: undefined,
  onPressOut: undefined,
  onLongPress: undefined,
};

function markDisabled(node: View | null, isDisabled: boolean) {
  const element = node as unknown as HTMLElement | null;
  if (isDisabled) element?.setAttribute('aria-disabled', 'true');
  else element?.removeAttribute('aria-disabled');
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    cursor: 'auto',
    opacity: 0.4,
  },
});
