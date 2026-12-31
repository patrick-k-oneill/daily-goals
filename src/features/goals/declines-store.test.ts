import { useDeclinesStore } from './declines-store';
import { DECLINE_UNDO_MS } from './logic';
import { useGoalsStore } from './store';
import type { Suggestion } from './types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const declined = () => useGoalsStore.getState().declinedSuggestions;

const suggestion = (sourceEntryId: string): Suggestion => ({
  kind: 'carryover',
  sourceEntryId,
  sourcePeriodKey: '2026-08-20',
  cadence: 'daily',
  title: 'One-off',
  targetCount: 1,
});

describe('useDeclinesStore', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    useGoalsStore.setState({ templates: [], entries: [], tombstones: {}, declinedSuggestions: [] });
    useDeclinesStore.setState({ held: {} });
  });

  afterEach(() => jest.useRealTimers());

  it('writes each held decline to the pad when its own undo time is up, and an undone one never', () => {
    const { holdDecline, undoDecline, writeHeldDeclines } = useDeclinesStore.getState();
    holdDecline(suggestion('a'));
    jest.advanceTimersByTime(DECLINE_UNDO_MS / 2);
    holdDecline(suggestion('b'));
    holdDecline(suggestion('c'));
    expect(declined()).toEqual([]);

    jest.advanceTimersByTime(DECLINE_UNDO_MS / 2);
    expect(declined()).toEqual(['a']);
    expect(Object.keys(useDeclinesStore.getState().held)).toEqual(['b', 'c']);

    undoDecline('b');
    writeHeldDeclines();
    expect(declined()).toEqual(['a', 'c']);
    expect(useDeclinesStore.getState().held).toEqual({});

    jest.advanceTimersByTime(DECLINE_UNDO_MS * 2);
    expect(declined()).toEqual(['a', 'c']);
  });
});
