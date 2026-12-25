import { suggestionRowLayout } from './suggestion-row-layout';

describe('suggestion row fit rule', () => {
  it('keeps the actions beside the title at the default text size', () => {
    expect(suggestionRowLayout(344, 1)).toBe('inline');
  });

  it('keeps the actions beside the title on a 375pt viewport', () => {
    expect(suggestionRowLayout(317, 1)).toBe('inline');
  });

  it('puts the actions under the title at the largest text size', () => {
    expect(suggestionRowLayout(344, 2)).toBe('stacked');
  });

  it('keeps the actions beside the title at the largest text size in the pad-width column', () => {
    expect(suggestionRowLayout(598, 2)).toBe('inline');
  });

  it('flips exactly where three actions, their gaps and the scaled minimum title stop fitting', () => {
    expect(suggestionRowLayout(402, 1.5)).toBe('inline');
    expect(suggestionRowLayout(401, 1.5)).toBe('stacked');
  });

  it('treats an unmeasured row as inline', () => {
    expect(suggestionRowLayout(0, 2)).toBe('inline');
  });
});
