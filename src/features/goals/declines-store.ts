import { useFocusEffect } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { nowStamp } from '@/lib/clock';
import type { DayKey } from '@/lib/dates';

import * as logic from './logic';
import { useGoalsStore } from './store';
import type { HeldDeclines, Suggestion } from './types';

interface DeclinesState {
  held: HeldDeclines;
  holdDecline: (suggestion: Suggestion) => void;
  undoDecline: (sourceId: string) => void;
  writeHeldDeclines: () => void;
}

let dueTimer: ReturnType<typeof setTimeout> | undefined;

export const useDeclinesStore = create<DeclinesState>()((set, get) => {
  const write = (sourceIds: string[]) => {
    if (sourceIds.length === 0) return;
    useGoalsStore.getState().declineSuggestions(logic.heldSourceIds(get().held, sourceIds));
    set(({ held }) => ({ held: sourceIds.reduce(logic.undoDecline, held) }));
  };

  const armDueTimer = () => {
    clearTimeout(dueTimer);
    const wait = logic.msUntilNextDecline(get().held, nowStamp());
    if (wait !== undefined) dueTimer = setTimeout(writeDue, wait);
  };

  const writeDue = () => {
    write(logic.declinesDue(get().held, nowStamp()));
    armDueTimer();
  };

  return {
    held: {},
    holdDecline: (suggestion) => {
      set(({ held }) => ({ held: logic.holdDecline(held, suggestion, nowStamp()) }));
      armDueTimer();
    },
    undoDecline: (sourceId) => {
      set(({ held }) => ({ held: logic.undoDecline(held, sourceId) }));
      armDueTimer();
    },
    writeHeldDeclines: () => {
      write(Object.keys(get().held).sort());
      armDueTimer();
    },
  };
});

const writeHeldDeclines = () => useDeclinesStore.getState().writeHeldDeclines();
const writeHeldDeclinesOnBlur = () => writeHeldDeclines;

export function useHeldDeclinesWrittenOnLeave(day: DayKey) {
  useEffect(() => writeHeldDeclines, [day]);
  useFocusEffect(writeHeldDeclinesOnBlur);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') writeHeldDeclines();
    });
    return () => subscription.remove();
  }, []);
}
