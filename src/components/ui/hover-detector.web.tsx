import type { ReactElement } from 'react';
import type { PressableProps } from 'react-native';

type HoverProps = Pick<PressableProps, 'onHoverIn' | 'onHoverOut'>;

export function HoverDetector({
  onHoverChange,
  children,
}: {
  onHoverChange: (hovered: boolean) => void;
  children: (hoverProps: HoverProps) => ReactElement;
}) {
  return children({
    onHoverIn: () => onHoverChange(true),
    onHoverOut: () => onHoverChange(false),
  });
}
