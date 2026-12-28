import type { ReactElement } from 'react';
import type { PressableProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

type HoverProps = Pick<PressableProps, 'onHoverIn' | 'onHoverOut'>;

export function HoverDetector({
  onHoverChange,
  children,
}: {
  onHoverChange: (hovered: boolean) => void;
  children: (hoverProps: HoverProps) => ReactElement;
}) {
  const hover = Gesture.Hover()
    .manualActivation(true)
    .cancelsTouchesInView(false)
    .runOnJS(true)
    .onBegin(() => onHoverChange(true))
    .onFinalize(() => onHoverChange(false));
  return <GestureDetector gesture={hover}>{children({})}</GestureDetector>;
}
