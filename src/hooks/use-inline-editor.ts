import { useEffect, useId, useRef, type RefObject } from 'react';
import type { View } from 'react-native';
import { create } from 'zustand';

import { focusForAccessibility } from '@/lib/accessibility-focus';

interface OpenLine {
  openId: string | null;
  putAway: (() => void) | null;
}

const useOpenLine = create<OpenLine>()(() => ({ openId: null, putAway: null }));

export function useInlineEditor(givenLineRef?: RefObject<View | null>) {
  const id = useId();
  const ownLineRef = useRef<View>(null);
  const lineRef = givenLineRef ?? ownLineRef;
  const isOpen = useOpenLine((s) => s.openId === id);

  const open = () => {
    const { openId, putAway } = useOpenLine.getState();
    if (openId === id) return;
    useOpenLine.setState({ openId: id, putAway: null });
    putAway?.();
  };
  const close = () => {
    if (useOpenLine.getState().openId !== id) return Promise.resolve();
    useOpenLine.setState({ openId: null, putAway: null });
    return focusForAccessibility(lineRef);
  };

  return { isOpen, open, close, lineRef };
}

export function usePutAway(putAway: () => void) {
  useEffect(() => {
    useOpenLine.setState({ putAway });
    return () => {
      if (useOpenLine.getState().putAway === putAway) useOpenLine.setState({ putAway: null });
    };
  }, [putAway]);
}
