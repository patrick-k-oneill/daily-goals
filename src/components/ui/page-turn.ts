export type PageTurn = 'back' | 'forward';

const TURN_DISTANCE = 64;
const TURN_VELOCITY = 500;
const SIDEWAYS_RATIO = 1.5;

export interface Stroke {
  across: number;
  farthestDown: number;
  velocityX: number;
}

export function pageTurnOf({ across, farthestDown, velocityX }: Stroke): PageTurn | null {
  const isScroll = Math.abs(across) < farthestDown * SIDEWAYS_RATIO;
  const isFlung = Math.abs(velocityX) > TURN_VELOCITY && Math.sign(velocityX) === Math.sign(across);
  if (isScroll || (Math.abs(across) < TURN_DISTANCE && !isFlung)) return null;
  return across > 0 ? 'back' : 'forward';
}
