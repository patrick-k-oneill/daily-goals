import type { RefObject } from 'react';
import { AccessibilityInfo, type View } from 'react-native';

export function focusForAccessibility(ref: RefObject<View | null>): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      if (ref.current) AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
      resolve();
    });
  });
}
