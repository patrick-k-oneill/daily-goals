import { useState, type ReactNode, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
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

export interface KeyDown {
  nativeEvent: { altKey: boolean; key: string; repeat?: boolean };
  preventDefault: () => void;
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
  onKeyDown?: (event: KeyDown) => void;
};

export function Tappable({ style, children, isDisabled = false, ref, ...props }: TappableProps) {
  const [hovered, setHovered] = useState(false);
  const tapState = (pressed: boolean): TapState => ({
    hovered: hovered && !isDisabled,
    pressed: pressed && !isDisabled,
  });
  return (
    <HoverDetector onHoverChange={setHovered}>
      {(hoverProps) => (
        <Pressable
          accessibilityRole="button"
          {...props}
          {...hoverProps}
          {...(isWeb
            ? { ...(isDisabled && ignoredPresses), ...(props.focusable === false && pointerOnly) }
            : { disabled: isDisabled, 'aria-disabled': isDisabled })}
          {...(isWeb &&
            isToggleRole(props.role ?? props.accessibilityRole) && {
              onKeyDown: pressOnSpace(props, isDisabled),
            })}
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
          {({ pressed }) =>
            typeof children === 'function' ? children(tapState(pressed)) : children
          }
        </Pressable>
      )}
    </HoverDetector>
  );
}

const isWeb = Platform.OS === 'web';

const ignoredPresses = {
  onPress: undefined,
  onPressIn: undefined,
  onPressOut: undefined,
  onLongPress: undefined,
};

const pointerOnly = {
  role: undefined,
  accessibilityRole: undefined,
  focusable: undefined,
  tabIndex: null as unknown as undefined,
  'aria-hidden': true,
};

function isToggleRole(role: PressableProps['role'] | PressableProps['accessibilityRole']) {
  return role === 'checkbox' || role === 'switch';
}

function pressOnSpace(
  { onKeyDown, onPress }: Pick<TappableProps, 'onKeyDown' | 'onPress'>,
  isDisabled: boolean,
) {
  return (event: KeyDown) => {
    onKeyDown?.(event);
    const { key, repeat } = event.nativeEvent;
    if (key !== ' ') return;
    event.preventDefault();
    if (!isDisabled && !repeat) onPress?.(event as unknown as GestureResponderEvent);
  };
}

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
