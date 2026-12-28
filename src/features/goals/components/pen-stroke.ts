import type { PenBeat } from '@/lib/haptics';

import type { CheckState } from '../types';

export const PEN_MARK_MS = 150;

const X_BAND_THICKNESS = 0.4;

export interface PenStroke {
  fromMs: number;
  toMs: number;
  angleDeg: number;
}

export interface StrokeBand {
  length: number;
  thickness: number;
}

export function penStrokes(mark: CheckState): PenStroke[] {
  switch (mark) {
    case 'done':
      return [{ fromMs: 0, toMs: PEN_MARK_MS, angleDeg: 0 }];
    case 'missed':
      return [
        { fromMs: 0, toMs: PEN_MARK_MS / 2, angleDeg: 45 },
        { fromMs: PEN_MARK_MS / 2, toMs: PEN_MARK_MS, angleDeg: 135 },
      ];
    case 'empty':
      return [];
  }
}

export function penBeats(mark: CheckState, isMotionReduced: boolean): PenBeat[] {
  const strokes = penStrokes(mark);
  if (isMotionReduced || strokes.length === 0) return [{ atMs: 0, tick: 'land' }];

  const landings = strokes.map((stroke): PenBeat => ({ atMs: stroke.fromMs, tick: 'land' }));
  return mark === 'done' ? [...landings, { atMs: PEN_MARK_MS, tick: 'lift' }] : landings;
}

export function strokeReveal(stroke: PenStroke, penMs: number): number {
  'worklet';
  const drawn = (penMs - stroke.fromMs) / (stroke.toMs - stroke.fromMs);
  return Math.min(1, Math.max(0, drawn));
}

export function strokeBand(
  stroke: PenStroke,
  glyph: { width: number; height: number },
): StrokeBand {
  'worklet';
  if (stroke.angleDeg === 0) return { length: glyph.width, thickness: glyph.height };
  const side = Math.max(glyph.width, glyph.height);
  return { length: Math.hypot(side, side), thickness: side * X_BAND_THICKNESS };
}
