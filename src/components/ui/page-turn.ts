export type PageTurn = 'back' | 'forward';

const TURN_DISTANCE = 64;
const TURN_VELOCITY = 500;

export function pageTurnOf(translationX: number, velocityX: number): PageTurn | null {
  const isFlung =
    Math.abs(velocityX) > TURN_VELOCITY && Math.sign(velocityX) === Math.sign(translationX);
  if (Math.abs(translationX) < TURN_DISTANCE && !isFlung) return null;
  return translationX > 0 ? 'back' : 'forward';
}
