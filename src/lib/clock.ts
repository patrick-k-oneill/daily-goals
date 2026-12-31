import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { todayKey, type DayKey } from './dates';

export function msUntilNextHour(now: Date): number {
  const nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
  return nextHour.getTime() - now.getTime();
}

const listeners = new Set<() => void>();
let hourTimer: ReturnType<typeof setTimeout> | undefined;
let foregroundSubscription: { remove(): void } | undefined;

function notify() {
  armHourTimer();
  listeners.forEach((listener) => listener());
}

function armHourTimer() {
  clearTimeout(hourTimer);
  // A few ms past the hour so the snapshot never lands on the old hour or day.
  hourTimer = setTimeout(notify, msUntilNextHour(new Date()) + 50);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    armHourTimer();
    foregroundSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') notify();
    });
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearTimeout(hourTimer);
      foregroundSubscription?.remove();
    }
  };
}

/**
 * The current pad day key, kept live: re-renders when the day turns and whenever
 * the app returns to the foreground, so "today" never goes stale on screen.
 */
export function useToday(): DayKey {
  return useSyncExternalStore(subscribe, todayKey, todayKey);
}

const currentHour = () => new Date().getHours();

export function useHour(): number {
  return useSyncExternalStore(subscribe, currentHour, currentHour);
}

/** The current moment as an ISO stamp, for stamping a write; never read at render time. */
export function nowStamp(): string {
  return new Date().toISOString();
}
