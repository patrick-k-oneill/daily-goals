import { pageTurnOf } from './page-turn';

const across = (distance: number, velocityX = 0) =>
  pageTurnOf({ across: distance, farthestDown: 0, velocityX });

describe('pageTurnOf', () => {
  it('turns back on a swipe to the right and forward on one to the left', () => {
    expect(across(80)).toBe('back');
    expect(across(-80)).toBe('forward');
  });

  it('turns nothing on a short, slow swipe', () => {
    expect(across(30, 100)).toBeNull();
    expect(across(-30, -100)).toBeNull();
  });

  it('turns on a short flick', () => {
    expect(across(30, 900)).toBe('back');
    expect(across(-30, -900)).toBe('forward');
  });

  it('turns nothing on a flick back toward where the swipe started', () => {
    expect(across(30, -900)).toBeNull();
    expect(across(-30, 900)).toBeNull();
  });

  it('turns on a swipe that arcs up or down on its way across', () => {
    expect(pageTurnOf({ across: 160, farthestDown: 40, velocityX: 0 })).toBe('back');
    expect(pageTurnOf({ across: -160, farthestDown: 100, velocityX: 0 })).toBe('forward');
  });

  it('turns nothing on a scroll that drifts sideways, however fast', () => {
    expect(pageTurnOf({ across: 80, farthestDown: 200, velocityX: 900 })).toBeNull();
    expect(pageTurnOf({ across: -80, farthestDown: 60, velocityX: -900 })).toBeNull();
  });
});
