import { msUntilNextHour } from './clock';

describe('msUntilNextHour', () => {
  it('counts down to the next local hour', () => {
    expect(msUntilNextHour(new Date(2026, 7, 21, 11, 59, 0))).toBe(60_000);
    expect(msUntilNextHour(new Date(2026, 7, 21, 9, 0, 0))).toBe(3_600_000);
  });

  it('spans midnight, month and year boundaries', () => {
    expect(msUntilNextHour(new Date(2026, 7, 21, 23, 30, 0))).toBe(1_800_000);
    expect(msUntilNextHour(new Date(2026, 11, 31, 23, 0, 0))).toBe(3_600_000);
  });
});
