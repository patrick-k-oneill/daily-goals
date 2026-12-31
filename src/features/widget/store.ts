import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';

import { useGoalsStore } from '@/features/goals/store';
import { useToday } from '@/lib/clock';
import type { DayKey } from '@/lib/dates';

import { isWidgetLink, snapshotTimeline } from './logic';
import { hasWidget, publishTimeline, readWidgetTaps } from './publish';

/** How long the pad rests after a write before the widget is told. */
const PUBLISH_DELAY_MS = 500;

async function publishPad(today: DayKey) {
  const taps = await readWidgetTaps();
  if (taps.length > 0) useGoalsStore.getState().writeWidgetTaps(taps);
  const { templates, entries, tombstones } = useGoalsStore.getState();
  await publishTimeline(snapshotTimeline({ templates, entries, tombstones }, today, new Date()));
}

/** Publish the pad now, on each return to the foreground, and once each write has rested. Returns the way to stop. */
function keepWidgetCurrent(today: DayKey): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  void publishPad(today);
  const unsubscribe = useGoalsStore.subscribe(() => {
    clearTimeout(timer);
    timer = setTimeout(() => void publishPad(today), PUBLISH_DELAY_MS);
  });
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') void publishPad(today);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
    foreground.remove();
  };
}

/**
 * Keep the Home Screen widget's timeline true to the pad: published once the
 * pad has rehydrated, after each write to the goals, on each return to the
 * foreground and when the day turns, each time first writing the checks tapped
 * on the widget.
 */
export function useTodayWidget(ready: boolean) {
  const today = useToday();

  useEffect(() => {
    if (!ready || !hasWidget) return;
    return keepWidgetCurrent(today);
  }, [ready, today]);
}

/** Run `onTap` whenever the widget is tapped while the app is alive; a cold start opens on today as it is. */
export function useTodayWidgetTap(onTap: () => void) {
  useEffect(() => {
    if (!hasWidget) return;
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (isWidgetLink(url)) onTap();
    });
    return () => subscription.remove();
  }, [onTap]);
}
