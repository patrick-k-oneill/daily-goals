export const MIN_TAP_TARGET = 44;

export type TapTargetGrowth = 'evenly' | 'up';

export interface ContentSize {
  width: number;
  height: number;
}

export interface TapTargetInset {
  paddingHorizontal: number;
  paddingTop: number;
  paddingBottom: number;
  marginHorizontal: number;
  marginTop: number;
  marginBottom: number;
}

export function tapTargetInset(
  { width, height }: ContentSize,
  growth: TapTargetGrowth = 'evenly',
): TapTargetInset {
  const across = Math.max(0, MIN_TAP_TARGET - width) / 2;
  const tall = Math.max(0, MIN_TAP_TARGET - height);
  const above = growth === 'up' ? tall : tall / 2;
  const below = tall - above;
  return {
    paddingHorizontal: across,
    paddingTop: above,
    paddingBottom: below,
    marginHorizontal: 0 - across,
    marginTop: 0 - above,
    marginBottom: 0 - below,
  };
}
