import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { nowStamp, useToday } from '@/lib/clock';
import { todayKey, type DayKey } from '@/lib/dates';
import type { Stamp } from '@/lib/merge';
import { persistOptions } from '@/lib/persisted-store';

import { useRewardsStore } from './rewards-store';
import * as logic from './logic';
import type { Goals, LegacyGoals, StarredGoals, Suggestion, WidgetTap } from './types';

interface GoalsState extends Goals {
  /** Write today's page: every active template's line on its current period. */
  materializeToday: (today: DayKey) => void;
  addGoal: (input: logic.AddGoalInput) => void;
  cycleCheck: (entryId: string, checkIndex: number) => void;
  writeWidgetTaps: (taps: WidgetTap[]) => void;
  /** Save a line's edit; a goal it starts repeating lands with today written. */
  updateGoal: (entryId: string, patch: logic.GoalEditPatch) => void;
  removeGoal: (entryId: string) => void;
  /** Save a waiting goal's edit; one its weekdays now start today lands with today written. */
  updateWaitingGoal: (templateId: string, patch: logic.GoalEditPatch) => void;
  removeWaitingGoal: (templateId: string) => void;
  saveForLater: (entryId: string, patch: logic.GoalEditPatch) => void;
  pauseGoal: (entryId: string, patch: logic.GoalEditPatch) => void;
  retireGoal: (templateId: string) => void;
  acceptSuggestion: (suggestion: Suggestion, periodKey: string) => void;
  acceptSuggestions: (suggestions: Suggestion[], periodKey: string) => void;
  declineSuggestions: (sourceIds: string[]) => void;
  putOffSuggestion: (sourceId: string, periodKey: string) => void;
  moveEntry: (entryId: string, toIndex: number) => void;
  /** Replace every template and entry with an imported pad's; it lands with today written. */
  replaceGoals: (goals: Goals) => void;
  /** Reconcile with another device's copy; it lands with today written. */
  mergeGoals: (remote: Goals) => void;
}

function thenWriteToday(transition: (goals: Goals, today: DayKey, now: Stamp) => Goals) {
  return (goals: Goals) => {
    const today = todayKey();
    return logic.materializeToday(transition(goals, today, nowStamp()), today);
  };
}

/**
 * The goals feature's React binding: every action is one pure transition from
 * ./logic applied to the persisted state, stamped with the moment it happens.
 * Today's page is always written — on first run, on rehydration, on import and
 * after a merge — so a section only reads. A check tap is also handed to the
 * rewards store: nothing else starts a section settling.
 */
export const useGoalsStore = create<GoalsState>()(
  persist(
    (set, get) => ({
      ...logic.materializeToday(logic.seedGoals(), todayKey()),

      materializeToday: (today) => set((goals) => logic.materializeToday(goals, today)),
      addGoal: (input) => set((goals) => logic.addGoal(goals, input, todayKey(), nowStamp())),
      cycleCheck: (entryId, checkIndex) => {
        set((goals) => logic.cycleCheck(goals, entryId, checkIndex, nowStamp()));
        useRewardsStore.getState().settleAfterTap(get().entries, entryId);
      },
      writeWidgetTaps: (taps) => set((goals) => logic.writeWidgetTaps(goals, taps, todayKey())),
      updateGoal: (entryId, patch) =>
        set(
          thenWriteToday((goals, today, now) =>
            logic.updateGoal(goals, entryId, patch, today, now),
          ),
        ),
      removeGoal: (entryId) =>
        set((goals) => logic.removeGoal(goals, entryId, todayKey(), nowStamp())),
      updateWaitingGoal: (templateId, patch) =>
        set(
          thenWriteToday((goals, today, now) =>
            logic.updateWaitingGoal(goals, templateId, patch, today, now),
          ),
        ),
      removeWaitingGoal: (templateId) =>
        set(
          thenWriteToday((goals, today, now) =>
            logic.removeWaitingGoal(goals, templateId, today, now),
          ),
        ),
      saveForLater: (entryId, patch) =>
        set((goals) => logic.saveForLater(goals, entryId, patch, todayKey(), nowStamp())),
      pauseGoal: (entryId, patch) =>
        set((goals) => logic.pauseGoal(goals, entryId, patch, todayKey(), nowStamp())),
      retireGoal: (templateId) =>
        set((goals) => logic.retireGoal(goals, templateId, todayKey(), nowStamp())),
      acceptSuggestion: (suggestion, periodKey) =>
        set((goals) => logic.acceptSuggestion(goals, suggestion, periodKey, nowStamp())),
      acceptSuggestions: (suggestions, periodKey) =>
        set((goals) => logic.acceptSuggestions(goals, suggestions, periodKey, nowStamp())),
      declineSuggestions: (sourceIds) => set((goals) => logic.writeDeclines(goals, sourceIds)),
      putOffSuggestion: (sourceId, periodKey) =>
        set((goals) => logic.putOffSuggestion(goals, sourceId, periodKey)),
      moveEntry: (entryId, toIndex) =>
        set((goals) => logic.moveEntry(goals, entryId, toIndex, todayKey(), nowStamp())),
      // `set` merges, so a pad without declined or put-off suggestions has to clear the ones held.
      replaceGoals: (goals) =>
        set({
          declinedSuggestions: undefined,
          putOffSuggestions: undefined,
          ...logic.materializeToday(goals, todayKey()),
        }),
      mergeGoals: (remote) => set(thenWriteToday((goals) => logic.mergeGoals(goals, remote))),
    }),
    persistOptions<GoalsState>('goals', {
      version: 7,
      isSaved: logic.isGoals,
      migrate: (persisted, version) => {
        if (version >= 5) return persisted as GoalsState;
        // v1 persisted a `seeded` flag alongside the data; the seed is now the initial state.
        const { seeded: _seeded, ...legacy } = persisted as LegacyGoals & { seeded?: boolean };
        // v2 had no stamps, tombstones or shared ids (ADR 0005).
        if (version < 3) return logic.upgradeLegacyGoals(legacy) as GoalsState;
        // v3 ranked a starred line first; v4 held no stamp for a check count.
        const unstarred =
          version < 4 ? logic.retireStars(persisted as StarredGoals) : (persisted as Goals);
        return logic.stampCounts(unstarred) as GoalsState;
      },
      // The saved pad may be from an earlier day; today is written before the first render.
      merge: (persisted, current) => ({
        ...current,
        ...logic.materializeToday((persisted as Goals | undefined) ?? current, todayKey()),
      }),
    }),
  ),
);

/** Keep today's page written as the clock turns: the day's turn and each return to the foreground. */
export function useMaterializeToday() {
  const today = useToday();
  const materializeToday = useGoalsStore((s) => s.materializeToday);

  useEffect(() => {
    // Before hydration the store holds only the seed; rehydration writes today itself.
    if (useGoalsStore.persist.hasHydrated()) materializeToday(today);
  }, [today, materializeToday]);
}
