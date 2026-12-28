import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

export function selectionTap() {
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
}

export function successBuzz() {
  if (Platform.OS !== 'web') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }
}

/** A row lifting off the page under a long press. */
export function liftTap() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
}

export function penLiftTap() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
  }
}

export type PenTick = 'land' | 'lift';

export interface PenBeat {
  atMs: number;
  tick: PenTick;
}

const PEN_TICKS: Record<PenTick, () => void> = { land: selectionTap, lift: penLiftTap };
let beatsToCome: ReturnType<typeof setTimeout>[] = [];

export function followPen(beats: readonly PenBeat[]) {
  beatsToCome.forEach(clearTimeout);
  beatsToCome = [];
  for (const { atMs, tick } of beats) {
    if (atMs <= 0) PEN_TICKS[tick]();
    else beatsToCome.push(setTimeout(PEN_TICKS[tick], atMs));
  }
}

/** A lifted row settling back onto the page. */
export function dropTap() {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}
