import type { RefObject } from 'react';
import type { View } from 'react-native';

export function focusForAccessibility(ref: RefObject<View | null>): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      const element = ref.current as unknown as HTMLElement | null;
      if (element) {
        if (!element.hasAttribute('tabindex')) element.tabIndex = -1;
        element.focus();
      }
      resolve();
    });
  });
}
