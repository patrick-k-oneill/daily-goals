/**
 * Design tokens for the legal-pad aesthetic: warm paper, blue rule lines,
 * red margin, ink text, yellow controls. Every color exists in both schemes
 * under the same key.
 */

import type { TextStyle } from 'react-native';

export const Colors = {
  light: {
    text: '#26221B',
    textSecondary: '#716A59',
    background: '#FAF5E4',
    backgroundElement: '#F3ECD3',
    backgroundSelected: '#EAE1C0',
    rule: '#B9D8E2',
    margin: '#D95D53',
    // Marginalia (stars, asides, the not-today date); never a control.
    accent: '#D95D53',
    // Controls. The yellow fill carries ink at 4.5:1; primaryEdge, not the fill,
    // holds 3:1 against the page as the pill and selected-chip outline (theme.test.ts).
    primary: '#FFD23F',
    primaryPressed: '#F5C518',
    primaryEdge: '#A67C00',
    onPrimary: '#26221B',
    missed: '#B04A42',
    border: '#DCD3B4',
    shadow: '#26221B40',
  },
  dark: {
    text: '#EDE5D0',
    textSecondary: '#9E9581',
    background: '#171410',
    backgroundElement: '#211D15',
    backgroundSelected: '#2C271C',
    rule: '#3D5A69',
    margin: '#C96158',
    accent: '#E07B72',
    primary: '#F2C230',
    primaryPressed: '#D9AA20',
    primaryEdge: '#F2C230',
    onPrimary: '#26221B',
    missed: '#D98078',
    border: '#3A3426',
    shadow: '#00000099',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/** Handwriting face for headers; loaded in the root layout via expo-font. */
export const HandwritingFont = 'Caveat_700Bold';

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/**
 * Caveat's script glyphs reach up to 0.21 em past their advance width on the
 * right (the widest is a trailing "f"); the Text box is sized to advances
 * alone, so without this trailing padding the last glyph's edge is cut off.
 */
const HANDWRITING_OVERHANG_EM = 0.21;

function handwriting(fontSize: number, lineHeight: number) {
  return {
    fontFamily: HandwritingFont,
    fontSize,
    lineHeight,
    paddingRight: Math.ceil(fontSize * HANDWRITING_OVERHANG_EM),
    // Android only: the font's extra ascender/descender allowance would push
    // the glyphs off-center within the explicit lineHeight.
    includeFontPadding: false,
  } as const;
}

export const TextTypes = {
  default: { fontSize: 16, lineHeight: 24, fontWeight: 500 },
  subtitle: { fontSize: 22, lineHeight: 30, fontWeight: 600 },
  small: { fontSize: 14, lineHeight: 20, fontWeight: 500 },
  smallBold: { fontSize: 14, lineHeight: 20, fontWeight: 700 },
  checkMark: { fontSize: 18, lineHeight: 22, fontWeight: 700 },
  weekdayLetter: { fontSize: 11, lineHeight: 20, fontWeight: 500 },
  checkLabel: { fontSize: 10, lineHeight: 12, fontWeight: 500 },
  hand: handwriting(34, 42),
  handSmall: handwriting(24, 30),
  handGlyph: handwriting(31, 32),
  input: { fontSize: 16, lineHeight: 22, fontWeight: 400 },
  checkLabelInput: { fontSize: 14, lineHeight: 20, fontWeight: 400 },
  gratitudeEntry: { fontSize: 17, lineHeight: 26, fontWeight: 400 },
} as const satisfies Record<string, TextStyle & { fontSize: number; lineHeight: number }>;

export type TextType = keyof typeof TextTypes;

export const Layout = {
  /** A legal pad is 8.5" wide: the page column never grows past this, whatever the window. */
  padWidth: 640,
  primaryEdgeWidth: 1.5,
} as const;
