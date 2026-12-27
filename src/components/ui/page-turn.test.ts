import { pageTurnOf } from './page-turn';

describe('pageTurnOf', () => {
  it('turns back on a swipe to the right and forward on one to the left', () => {
    expect(pageTurnOf(80, 0)).toBe('back');
    expect(pageTurnOf(-80, 0)).toBe('forward');
  });

  it('turns nothing on a short, slow swipe', () => {
    expect(pageTurnOf(30, 100)).toBeNull();
    expect(pageTurnOf(-30, -100)).toBeNull();
  });

  it('turns on a short flick', () => {
    expect(pageTurnOf(30, 900)).toBe('back');
    expect(pageTurnOf(-30, -900)).toBe('forward');
  });

  it('turns nothing on a flick back toward where the swipe started', () => {
    expect(pageTurnOf(30, -900)).toBeNull();
    expect(pageTurnOf(-30, 900)).toBeNull();
  });
});
