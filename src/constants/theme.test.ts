import { Colors } from './theme';

/** WCAG 2.x relative luminance of a #RRGGBB color. Test-only math. */
function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const [darker, lighter] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => x - y);
  return (lighter + 0.05) / (darker + 0.05);
}

const schemes = [
  ['light', Colors.light],
  ['dark', Colors.dark],
] as const;

describe('schemes', () => {
  it('define the same tokens', () => {
    expect(Object.keys(Colors.dark)).toEqual(Object.keys(Colors.light));
  });
});

describe('dark-mode rule lines', () => {
  it('keeps the rule visible at ≥2.5:1 against the dark background', () => {
    expect(contrastRatio(Colors.dark.rule, Colors.dark.background)).toBeGreaterThanOrEqual(2.5);
  });
});

describe.each(schemes)('%s small text', (_, scheme) => {
  it.each(['textSecondary', 'accent'] as const)(
    'sets %s at ≥4.5:1 on the page and the card (WCAG AA text)',
    (token) => {
      expect(contrastRatio(scheme[token], scheme.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(scheme[token], scheme.backgroundElement)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('keeps textSecondary quieter than the ink', () => {
    expect(contrastRatio(scheme.textSecondary, scheme.background)).toBeLessThan(
      contrastRatio(scheme.text, scheme.background),
    );
  });
});

describe.each(schemes)('%s primary', (_, scheme) => {
  it('carries onPrimary at ≥4.5:1 at rest (WCAG AA for the pill label)', () => {
    expect(contrastRatio(scheme.onPrimary, scheme.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it('carries onPrimary at ≥4.5:1 when pressed', () => {
    expect(contrastRatio(scheme.onPrimary, scheme.primaryPressed)).toBeGreaterThanOrEqual(4.5);
  });

  it('outlines controls with primaryEdge at ≥3:1 against the page (WCAG AA non-text)', () => {
    expect(contrastRatio(scheme.primaryEdge, scheme.background)).toBeGreaterThanOrEqual(3);
  });

  it('darkens when pressed', () => {
    expect(relativeLuminance(scheme.primaryPressed)).toBeLessThan(
      relativeLuminance(scheme.primary),
    );
  });
});

describe.each(schemes)('%s secondary text', (_, scheme) => {
  it('reads at ≥4.5:1 on the page (WCAG AA text)', () => {
    expect(contrastRatio(scheme.textSecondary, scheme.background)).toBeGreaterThanOrEqual(4.5);
  });

  it('reads at ≥4.5:1 on the card (backgroundElement)', () => {
    expect(contrastRatio(scheme.textSecondary, scheme.backgroundElement)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('stays quieter than the ink', () => {
    expect(contrastRatio(scheme.textSecondary, scheme.background)).toBeLessThan(
      contrastRatio(scheme.text, scheme.background),
    );
  });
});

describe.each(schemes)('%s ink', (_, scheme) => {
  it('reads at ≥4.5:1 on the selected fill (WCAG AA text)', () => {
    expect(contrastRatio(scheme.text, scheme.backgroundSelected)).toBeGreaterThanOrEqual(4.5);
  });
});
