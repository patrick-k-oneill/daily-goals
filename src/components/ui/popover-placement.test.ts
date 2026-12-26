import { placePopover, type PopoverPlacement, type SafeInsets } from './popover-placement';

const WINDOW = { width: 800, height: 600 };

describe('placePopover', () => {
  it('opens just under its anchor, flush with the anchor’s left edge', () => {
    expect(placePopover({ x: 120, y: 60, height: 30 }, 300, WINDOW)).toEqual({
      left: 120,
      top: 94,
      width: 300,
      maxHeight: 498,
    });
  });

  it('slides left to stay inside the window’s right edge', () => {
    expect(placePopover({ x: 700, y: 60, height: 30 }, 300, WINDOW).left).toBe(492);
  });

  it('never starts left of the window’s margin', () => {
    expect(placePopover({ x: 2, y: 60, height: 30 }, 300, WINDOW).left).toBe(8);
  });

  it('narrows to a window that is narrower than it', () => {
    const placement = placePopover({ x: 40, y: 60, height: 30 }, 500, { width: 390, height: 844 });
    expect(placement).toMatchObject({ left: 8, width: 374 });
  });

  it('is no taller than the room under its anchor', () => {
    expect(placePopover({ x: 40, y: 400, height: 30 }, 300, WINDOW).maxHeight).toBe(158);
    expect(placePopover({ x: 40, y: 590, height: 30 }, 300, WINDOW).maxHeight).toBe(0);
  });

  it('places the same with zero insets as with none', () => {
    const anchor = { x: 700, y: 60, height: 30 };
    const zero = { top: 0, right: 0, bottom: 0, left: 0 };
    expect(placePopover(anchor, 300, WINDOW, zero)).toEqual(placePopover(anchor, 300, WINDOW));
  });

  it('keeps a margin inside the safe area on all four sides', () => {
    const insets = { top: 47, right: 30, bottom: 34, left: 20 };
    expect(placePopover({ x: 0, y: 0, height: 30 }, 1000, WINDOW, insets)).toEqual({
      left: 28,
      top: 55,
      width: 734,
      maxHeight: 503,
    });
  });
});

const CALENDAR_WIDTH = 304;
const STRIP = 84;
const DATE = { x: 59, y: 12, height: 44 };

const DUO_WINDOWS: { name: string; width: number; height: number; insets: SafeInsets }[] = [
  { name: 'outer display', width: 466, height: 678, insets: strip('right') },
  { name: 'outer display, turned, strip left', width: 678, height: 466, insets: strip('left') },
  { name: 'outer display, turned, strip right', width: 678, height: 466, insets: strip('right') },
  { name: 'inner display, landscape', width: 951, height: 669, insets: strip('right') },
  { name: 'inner display, portrait', width: 669, height: 951, insets: strip(null) },
  { name: 'Split View, left half', width: 469, height: 669, insets: strip('left') },
  { name: 'Split View, right half', width: 482, height: 669, insets: strip('right') },
];

function strip(side: 'left' | 'right' | null): SafeInsets {
  return {
    top: 0,
    bottom: 0,
    left: side === 'left' ? STRIP : 0,
    right: side === 'right' ? STRIP : 0,
  };
}

function isInsideSafeArea(
  panel: PopoverPlacement,
  window: { width: number; height: number },
  insets: SafeInsets,
): boolean {
  return (
    panel.left >= insets.left + 8 &&
    panel.left + panel.width <= window.width - insets.right - 8 &&
    panel.top >= insets.top + 8 &&
    panel.top + panel.maxHeight <= window.height - insets.bottom - 8
  );
}

describe('placePopover on iPhone Duo', () => {
  describe.each(DUO_WINDOWS)('$name', ({ width, height, insets }) => {
    const window = { width, height };
    const date = { ...DATE, x: insets.left + DATE.x };

    it.each([1, 1.35, 2])('keeps the calendar inside the safe area at text size %d', (scale) => {
      const panel = placePopover(date, CALENDAR_WIDTH * scale, window, insets);
      expect(isInsideSafeArea(panel, window, insets)).toBe(true);
    });

    it.each([1, 1.35, 2])(
      'narrows the calendar no further than the safe area at text size %d',
      (scale) => {
        const panel = placePopover(date, CALENDAR_WIDTH * scale, window, insets);
        const safeWidth = width - insets.left - insets.right - 16;
        expect(panel.width).toBe(Math.min(CALENDAR_WIDTH * scale, safeWidth));
        expect(panel.width).toBeGreaterThanOrEqual(CALENDAR_WIDTH);
        expect(panel.maxHeight).toBeGreaterThan(0);
      },
    );
  });

  it('keeps the last days of the week clear of the strip at text size 1.35', () => {
    const outer = DUO_WINDOWS[0];
    const panel = placePopover(DATE, CALENDAR_WIDTH * 1.35, outer, outer.insets);
    expect(panel).toMatchObject({ left: 8, width: 366 });
    expect(panel.left + panel.width).toBeLessThanOrEqual(outer.width - STRIP);
  });
});
