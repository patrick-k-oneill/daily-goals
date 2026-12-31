import { isSpread } from './spread';

describe('isSpread', () => {
  it('keeps a phone one column, upright or on its side', () => {
    expect(isSpread(430, 1)).toBe(false);
    expect(isSpread(932, 1)).toBe(false);
  });

  it('keeps the widest iPad upright one column', () => {
    expect(isSpread(1032, 1)).toBe(false);
  });

  it('opens the smallest iPad on its side into a spread', () => {
    expect(isSpread(1133, 1)).toBe(true);
  });

  it('counts the text size toward the width, so large text falls back to one column', () => {
    expect(isSpread(1366, 1.15)).toBe(true);
    expect(isSpread(1133, 1.15)).toBe(false);
    expect(isSpread(1366, 2)).toBe(false);
  });
});
