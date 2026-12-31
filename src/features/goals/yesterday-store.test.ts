import AsyncStorage from '@react-native-async-storage/async-storage';

import { useYesterdayStore } from './yesterday-store';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('useYesterdayStore', () => {
  beforeEach(() => useYesterdayStore.setState({ answeredOn: undefined }));

  it("saves the day yesterday's page was shown on, and rehydrates only a day", async () => {
    useYesterdayStore.getState().showPage('2026-08-21', '2026-08-21');
    expect(useYesterdayStore.getState().answeredOn).toBeUndefined();

    useYesterdayStore.getState().showPage('2026-08-20', '2026-08-21');
    expect(useYesterdayStore.getState().answeredOn).toBe('2026-08-21');

    const saved = await AsyncStorage.getItem('daily-goals/yesterday-line');
    expect(JSON.parse(saved ?? '{}').state).toEqual({ answeredOn: '2026-08-21' });
    await useYesterdayStore.persist.rehydrate();
    expect(useYesterdayStore.getState().answeredOn).toBe('2026-08-21');

    await AsyncStorage.setItem(
      'daily-goals/yesterday-line',
      JSON.stringify({ state: { answeredOn: 42 }, version: 1 }),
    );
    await useYesterdayStore.persist.rehydrate();
    expect(useYesterdayStore.getState().answeredOn).toBeUndefined();
  });
});
