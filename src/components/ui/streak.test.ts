import { streakHeadingLabel, streakLabel } from './streak';

describe('streakLabel', () => {
  it('names the streak in its unit', () => {
    expect(streakLabel(5, 'day')).toBe('5-day streak');
    expect(streakLabel(2, 'week')).toBe('2-week streak');
  });

  it('is nothing below two', () => {
    expect(streakLabel(1, 'day')).toBeUndefined();
    expect(streakLabel(0, 'week')).toBeUndefined();
  });
});

describe('streakHeadingLabel', () => {
  it('reads the title, then its streak', () => {
    expect(streakHeadingLabel('Daily Goals', '5-day streak')).toBe('Daily Goals, 5-day streak');
  });

  it('is the plain title without a streak', () => {
    expect(streakHeadingLabel('Weekly Goals', undefined)).toBe('Weekly Goals');
  });
});
