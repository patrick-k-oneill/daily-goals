import { DAY_MARK_SIZE, dayMarkSize } from './date-picker-layout';

describe('dayMarkSize', () => {
  it('is full size at 100% in the picker’s own width', () => {
    expect(dayMarkSize(1, 296)).toBe(DAY_MARK_SIZE);
  });

  it('grows with the text size while it still fits its cell', () => {
    expect(dayMarkSize(1.25, 400)).toBe(DAY_MARK_SIZE * 1.25);
  });

  it('stops short of its cell when the text size outgrows the row', () => {
    expect(dayMarkSize(2, 364)).toBe(50);
    expect(dayMarkSize(1.75, 337)).toBeLessThan(337 / 7);
  });

  it('is full size before the row has been measured', () => {
    expect(dayMarkSize(2)).toBe(DAY_MARK_SIZE * 2);
  });
});
