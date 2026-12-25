import { MIN_TAP_TARGET, tapTargetInset } from './tap-target';

describe('tapTargetInset', () => {
  it('pads a narrow glyph out to a full target on every side', () => {
    const inset = tapTargetInset({ width: 17, height: 30 });
    expect(17 + inset.paddingHorizontal * 2).toBe(MIN_TAP_TARGET);
    expect(30 + inset.paddingTop + inset.paddingBottom).toBe(MIN_TAP_TARGET);
    expect(inset.paddingTop).toBe(inset.paddingBottom);
  });

  it('takes the padding back in margins so the layout keeps the content’s footprint', () => {
    const inset = tapTargetInset({ width: 17, height: 20 });
    expect(inset.marginHorizontal).toBe(-inset.paddingHorizontal);
    expect(inset.marginTop).toBe(-inset.paddingTop);
    expect(inset.marginBottom).toBe(-inset.paddingBottom);
  });

  it('adds nothing along a side the content already fills, as text grows', () => {
    expect(tapTargetInset({ width: 120, height: 60 })).toEqual({
      paddingHorizontal: 0,
      paddingTop: 0,
      paddingBottom: 0,
      marginHorizontal: 0,
      marginTop: 0,
      marginBottom: 0,
    });
  });

  it('pads only the short side of a wide line of text', () => {
    const inset = tapTargetInset({ width: 96, height: 20 });
    expect(inset.paddingHorizontal).toBe(0);
    expect(inset.paddingTop).toBe(12);
    expect(inset.paddingBottom).toBe(12);
  });

  it('can grow upward alone, leaving the line below the content clear', () => {
    const inset = tapTargetInset({ width: 13, height: 30 }, 'up');
    expect(inset.paddingTop).toBe(14);
    expect(inset.paddingBottom).toBe(0);
    expect(inset.marginTop).toBe(-14);
    expect(inset.marginBottom).toBe(0);
    expect(inset.paddingHorizontal).toBe(15.5);
  });
});
