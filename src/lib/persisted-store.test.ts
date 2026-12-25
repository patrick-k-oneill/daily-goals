import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { isRecord } from './guards';
import {
  discardSaved,
  hydrationOf,
  isUnreadable,
  persistOptions,
  readSavedText,
} from './persisted-store';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

interface Note {
  text: string;
}

function noteStore(name: string) {
  return create<Note>()(
    persist(() => ({ text: 'blank' }), {
      ...persistOptions<Note>(name, {
        isSaved: (value) => isRecord(value) && typeof value.text === 'string',
      }),
      skipHydration: true,
    }),
  );
}

let pad = noteStore('test-pad');
let device = noteStore('test-device');

async function saveRaw(name: string, text: string) {
  await AsyncStorage.setItem(`daily-goals/${name}`, text);
}

async function rehydrateBoth() {
  await Promise.all([pad.persist.rehydrate(), device.persist.rehydrate()]);
}

describe('hydrationOf', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    pad = noteStore('test-pad');
    device = noteStore('test-device');
  });

  it('is hydrating until every store has been read', () => {
    expect(hydrationOf([pad], [device])).toBe('hydrating');
  });

  it('opens a healthy pad', async () => {
    await saveRaw('test-pad', JSON.stringify({ state: { text: 'kept' }, version: 1 }));
    await rehydrateBoth();
    expect(hydrationOf([pad], [device])).toBe('hydrated');
    expect(pad.getState().text).toBe('kept');
  });

  it.each([
    ['broken JSON', '{"state":'],
    ['a wrong shape', JSON.stringify({ state: { text: null }, version: 1 })],
  ])('holds on a pad saved as %s, leaving the saved text as it was', async (_case, saved) => {
    await saveRaw('test-pad', saved);
    await rehydrateBoth();
    expect(hydrationOf([pad], [device])).toBe('unreadable');
    expect(isUnreadable(pad)).toBe(true);
    expect(pad.getState().text).toBe('blank');
    expect(await readSavedText(pad)).toBe(saved);
  });

  it('holds on a pad whose storage read rejects', async () => {
    const getItem = jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('io'));
    await rehydrateBoth();
    getItem.mockRestore();
    expect(hydrationOf([pad], [device])).toBe('unreadable');
  });

  it('lets a device store that cannot be read fall back to its defaults', async () => {
    await saveRaw('test-device', 'not json');
    await rehydrateBoth();
    expect(hydrationOf([pad], [device])).toBe('hydrated');
    expect(device.getState().text).toBe('blank');
  });

  it('starts an unreadable pad again from its initial state once discarded', async () => {
    await saveRaw('test-pad', '{"state":');
    await rehydrateBoth();
    await discardSaved(pad);
    expect(hydrationOf([pad], [device])).toBe('hydrated');
    expect(await readSavedText(pad)).toBeNull();
    expect(pad.getState().text).toBe('blank');
  });
});
