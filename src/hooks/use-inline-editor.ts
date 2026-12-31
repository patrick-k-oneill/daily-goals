import { useRef, useState, type RefObject } from 'react';
import type { View } from 'react-native';

import { focusForAccessibility } from '@/lib/accessibility-focus';

export function useInlineEditor(givenLineRef?: RefObject<View | null>) {
  const ownLineRef = useRef<View>(null);
  const lineRef = givenLineRef ?? ownLineRef;
  const [isOpen, setIsOpen] = useState(false);

  const open = () => setIsOpen(true);
  const close = () => {
    setIsOpen(false);
    return focusForAccessibility(lineRef);
  };

  return { isOpen, open, close, lineRef };
}
