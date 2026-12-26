import { useEffect } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { isDayKey, type DayKey } from '@/lib/dates';
import { persistOptions } from '@/lib/persisted-store';

import * as logic from './logic';

interface YesterdayState {
  answeredOn?: DayKey;
  showPage: (day: DayKey, today: DayKey) => void;
}

export const useYesterdayStore = create<YesterdayState>()(
  persist(
    (set, get) => ({
      answeredOn: undefined,
      showPage: (day, today) => {
        const answeredOn = logic.yesterdayAnsweredOn(get().answeredOn, day, today);
        if (answeredOn !== get().answeredOn) set({ answeredOn });
      },
    }),
    persistOptions<YesterdayState, Pick<YesterdayState, 'answeredOn'>>('yesterday-line', {
      partialize: ({ answeredOn }) => ({ answeredOn }),
      merge: (persisted, current) => {
        const answeredOn = (persisted as Partial<YesterdayState> | undefined)?.answeredOn;
        return { ...current, answeredOn: isDayKey(answeredOn) ? answeredOn : undefined };
      },
    }),
  ),
);

export function useYesterdayAnswered(day: DayKey, today: DayKey) {
  const showPage = useYesterdayStore((s) => s.showPage);
  useEffect(() => showPage(day, today), [day, today, showPage]);
}
