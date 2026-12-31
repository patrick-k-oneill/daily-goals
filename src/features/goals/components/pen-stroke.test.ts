import { PEN_MARK_MS, penBeats, penStrokes, strokeBand, strokeReveal } from './pen-stroke';

describe('penStrokes', () => {
  it('draws a ✓ as one stroke over the whole mark', () => {
    expect(penStrokes('done')).toEqual([{ fromMs: 0, toMs: PEN_MARK_MS, angleDeg: 0 }]);
  });

  it('draws a ✕ as two strokes, one after the other', () => {
    const [first, second] = penStrokes('missed');
    expect(first.fromMs).toBe(0);
    expect(second.fromMs).toBe(first.toMs);
    expect(second.toMs).toBe(PEN_MARK_MS);
  });

  it('draws nothing for a cleared check', () => {
    expect(penStrokes('empty')).toEqual([]);
  });
});

describe('penBeats', () => {
  it('ticks as the pen lands on a ✓ and firmer as its upstroke ends', () => {
    expect(penBeats('done', false)).toEqual([
      { atMs: 0, tick: 'land' },
      { atMs: PEN_MARK_MS, tick: 'lift' },
    ]);
  });

  it('ticks once as each stroke of a ✕ lands', () => {
    expect(penBeats('missed', false)).toEqual(
      penStrokes('missed').map((stroke) => ({ atMs: stroke.fromMs, tick: 'land' })),
    );
  });

  it('ticks once on clearing a check', () => {
    expect(penBeats('empty', false)).toEqual([{ atMs: 0, tick: 'land' }]);
  });

  it('ticks once with reduced motion, whatever the mark', () => {
    expect(penBeats('done', true)).toEqual([{ atMs: 0, tick: 'land' }]);
    expect(penBeats('missed', true)).toEqual([{ atMs: 0, tick: 'land' }]);
  });
});

describe('strokeReveal', () => {
  const stroke = { fromMs: 50, toMs: 150, angleDeg: 0 };

  it('has drawn none of a stroke the pen has not reached', () => {
    expect(strokeReveal(stroke, 20)).toBe(0);
  });

  it('has drawn the part of a stroke the pen has covered', () => {
    expect(strokeReveal(stroke, 75)).toBeCloseTo(0.25);
  });

  it('has drawn all of a stroke the pen has finished', () => {
    expect(strokeReveal(stroke, 200)).toBe(1);
  });
});

describe('strokeBand', () => {
  const glyph = { width: 14, height: 22 };

  it('sweeps a ✓ across its whole glyph, left to right', () => {
    expect(strokeBand(penStrokes('done')[0], glyph)).toEqual({ length: 14, thickness: 22 });
  });

  it('runs each stroke of a ✕ corner to corner across the glyph', () => {
    for (const stroke of penStrokes('missed')) {
      const band = strokeBand(stroke, glyph);
      expect(band.length).toBeCloseTo(Math.hypot(22, 22));
      expect(band.thickness).toBeLessThan(22);
    }
  });

  it('starts the ✕ at its top-left corner, then its top-right', () => {
    expect(penStrokes('missed').map((stroke) => stroke.angleDeg)).toEqual([45, 135]);
  });
});
