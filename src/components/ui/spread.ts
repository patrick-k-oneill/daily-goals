export const SPREAD_MIN_WIDTH = 1080;

export function isSpread(pageWidth: number, textScale: number): boolean {
  return pageWidth / textScale >= SPREAD_MIN_WIDTH;
}
