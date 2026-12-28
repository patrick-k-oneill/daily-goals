import { AppState, type AppStateStatus } from 'react-native';

import type { PadData } from '@/features/backup/types';
import { materializeToday, seedGoals } from '@/features/goals/logic';
import { useGoalsStore } from '@/features/goals/store';
import { useGratitudeStore } from '@/features/gratitude/store';
import { todayKey } from '@/lib/dates';

import { startSync, type SyncReporter } from './engine';
import { splitPad } from './logic';
import type { CloudBinding, CloudEvent, CloudFiles, SyncPhase } from './types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

const NOW = '2026-08-21T09:00:00.000Z';
const YEAR = todayKey().slice(0, 4);

function fakeCloud(files: CloudFiles = {}) {
  const listeners = new Set<(event: CloudEvent) => void>();
  const device = {
    files,
    available: true,
    writes: [] as string[],
    nextWriteWaitsFor: null as Promise<void> | null,
    failNextWriteOf: null as string | null,
  };
  const binding: CloudBinding = {
    isAvailable: async () => device.available,
    start: async () => {},
    stop: () => {},
    readAll: async () => ({ files: { ...device.files }, skipped: [] }),
    write: async (path, text) => {
      const gate = device.nextWriteWaitsFor;
      device.nextWriteWaitsFor = null;
      await gate;
      if (device.failNextWriteOf === path) {
        device.failNextWriteOf = null;
        throw new Error('The write failed');
      }
      device.files[path] = text;
      device.writes.push(path);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  const emit = (event: CloudEvent) => listeners.forEach((listener) => listener(event));
  return Object.assign(device, { binding, emit });
}

function recorder() {
  const phases: SyncPhase[] = [];
  const reporter: SyncReporter = {
    syncing: () => phases.push('syncing'),
    synced: () => phases.push('synced'),
    unavailable: () => phases.push('unavailable'),
    failed: () => phases.push('error'),
  };
  return { phases, reporter };
}

function padWith(overrides: Partial<PadData>): PadData {
  return {
    goals: { templates: [], entries: [], tombstones: {} },
    gratitude: { entries: {}, tombstones: {} },
    ...overrides,
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

const afterEachUnsubscribe: (() => void)[] = [];

function watchStores() {
  let changes = 0;
  const unsubscribes = [useGoalsStore, useGratitudeStore].map((store) =>
    store.subscribe(() => void changes++),
  );
  afterEachUnsubscribe.push(...unsubscribes);
  return {
    goals: useGoalsStore.getState(),
    gratitude: useGratitudeStore.getState(),
    changes: () => changes,
  };
}

const ENTRIES = `goals/entries-${YEAR}.json`;
const FIRST_DAILY = () => `seed:daily:1:${todayKey()}`;

function checksInCloud(cloud: { files: CloudFiles }): string[] | undefined {
  const file = cloud.files[ENTRIES];
  if (!file) return undefined;
  const { entries } = JSON.parse(file) as { entries: { id: string; checks: string[] }[] };
  return entries.find((entry) => entry.id === FIRST_DAILY())?.checks;
}

// The layout is covered in logic.test.ts; this checks the wiring to the stores and the device.
describe('startSync', () => {
  let stop = () => {};

  beforeEach(() => {
    useGoalsStore.setState(materializeToday(seedGoals(), todayKey()));
    useGratitudeStore.setState({ entries: {}, tombstones: {} });
  });

  afterEach(() => {
    stop();
    afterEachUnsubscribe.splice(0).forEach((unsubscribe) => unsubscribe());
    jest.restoreAllMocks();
  });

  it('pulls the cloud pad into the stores at start, then pushes what the cloud lacks', async () => {
    const cloud = fakeCloud(
      splitPad(
        padWith({
          goals: {
            templates: [
              {
                id: 'c1',
                cadence: 'daily',
                title: 'Cloud',
                targetCount: 1,
                sortOrder: 9,
                updatedAt: NOW,
              },
            ],
            entries: [],
            tombstones: {},
          },
        }),
      ),
    );
    const { phases, reporter } = recorder();
    stop = startSync(cloud.binding, reporter, { pushDelayMs: 5, pullDelayMs: 5 }).stop;
    await settle();

    expect(useGoalsStore.getState().templates.map((t) => t.title)).toContain('Cloud');
    expect(cloud.writes.sort()).toEqual([`goals/entries-${YEAR}.json`, 'goals/index.json']);
    expect(phases.at(-1)).toBe('synced');
  });

  it('pushes a local write after a pause, and only the file it changed', async () => {
    const cloud = fakeCloud();
    stop = startSync(cloud.binding, recorder().reporter, {
      pushDelayMs: 5,
      pullDelayMs: 5,
    }).stop;
    await settle();
    cloud.writes.length = 0;

    useGoalsStore.getState().cycleCheck(`seed:daily:1:${todayKey()}`, 0);
    await settle();
    expect(cloud.writes).toEqual([`goals/entries-${YEAR}.json`]);
  });

  it("pulls another device's write when the cloud says something changed", async () => {
    const cloud = fakeCloud();
    stop = startSync(cloud.binding, recorder().reporter, {
      pushDelayMs: 5,
      pullDelayMs: 5,
    }).stop;
    await settle();

    Object.assign(
      cloud.files,
      splitPad(
        padWith({
          gratitude: {
            entries: { '2026-08-20': { forDate: '2026-08-20', writtenAt: NOW, text: 'Amy' } },
            tombstones: {},
          },
        }),
      ),
    );
    cloud.emit('changed');
    await settle();
    expect(useGratitudeStore.getState().entries['2026-08-20']?.text).toBe('Amy');
  });

  it('pulls when asked, and says so only once the write it found is merged in', async () => {
    const cloud = fakeCloud();
    const engine = startSync(cloud.binding, recorder().reporter, {
      pushDelayMs: 5,
      pullDelayMs: 5,
    });
    stop = engine.stop;
    await engine.pull();

    Object.assign(
      cloud.files,
      splitPad(
        padWith({
          gratitude: {
            entries: { '2026-08-20': { forDate: '2026-08-20', writtenAt: NOW, text: 'A walk' } },
            tombstones: {},
          },
        }),
      ),
    );
    await engine.pull();
    expect(useGratitudeStore.getState().entries['2026-08-20']?.text).toBe('A walk');
  });

  it('changes nothing when the cloud says something changed but holds what this device wrote', async () => {
    const cloud = fakeCloud();
    stop = startSync(cloud.binding, recorder().reporter, {
      pushDelayMs: 5,
      pullDelayMs: 5,
    }).stop;
    await settle();
    cloud.writes.length = 0;
    const watched = watchStores();

    cloud.emit('changed');
    await settle();
    expect(watched.changes()).toBe(0);
    expect(useGoalsStore.getState()).toBe(watched.goals);
    expect(useGratitudeStore.getState()).toBe(watched.gratitude);
    expect(cloud.writes).toEqual([]);
  });

  it('changes nothing on return to the foreground when the cloud is as this device left it', async () => {
    const foreground: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      foreground.push(listener);
      return { remove: () => {} };
    });
    const cloud = fakeCloud();
    const { phases, reporter } = recorder();
    stop = startSync(cloud.binding, reporter, { pushDelayMs: 5, pullDelayMs: 5 }).stop;
    await settle();
    cloud.writes.length = 0;
    const watched = watchStores();

    foreground.forEach((listener) => listener('active'));
    await settle();
    expect(watched.changes()).toBe(0);
    expect(useGoalsStore.getState()).toBe(watched.goals);
    expect(useGratitudeStore.getState()).toBe(watched.gratitude);
    expect(cloud.writes).toEqual([]);
    expect(phases.at(-1)).toBe('synced');
  });

  it("merges another device's change to one file and writes nothing back that the cloud holds", async () => {
    const cloud = fakeCloud();
    stop = startSync(cloud.binding, recorder().reporter, {
      pushDelayMs: 5,
      pullDelayMs: 5,
    }).stop;
    await settle();
    cloud.writes.length = 0;

    const path = 'gratitude/entries-2026.json';
    cloud.files[path] = splitPad(
      padWith({
        gratitude: {
          entries: { '2026-08-20': { forDate: '2026-08-20', writtenAt: NOW, text: 'A swim' } },
          tombstones: {},
        },
      }),
    )[path];
    cloud.emit('changed');
    await settle();
    expect(useGratitudeStore.getState().entries['2026-08-20']?.text).toBe('A swim');
    expect(cloud.writes).toEqual([]);
  });

  it('pushes a check ticked while a run is under way once that run ends', async () => {
    const cloud = fakeCloud();
    let release = () => {};
    cloud.nextWriteWaitsFor = new Promise((resolve) => (release = resolve));
    stop = startSync(cloud.binding, recorder().reporter, { pushDelayMs: 5, pullDelayMs: 5 }).stop;
    await settle();

    useGoalsStore.getState().cycleCheck(FIRST_DAILY(), 0);
    await settle();
    release();
    await settle();

    expect(checksInCloud(cloud)?.[0]).toBe('done');
  });

  it('retries a write that failed on the next push', async () => {
    const cloud = fakeCloud();
    const { phases, reporter } = recorder();
    stop = startSync(cloud.binding, reporter, { pushDelayMs: 5, pullDelayMs: 5 }).stop;
    await settle();

    cloud.failNextWriteOf = ENTRIES;
    useGoalsStore.getState().cycleCheck(FIRST_DAILY(), 0);
    await settle();
    expect(phases.at(-1)).toBe('error');
    expect(checksInCloud(cloud)?.[0]).toBe('empty');

    useGratitudeStore.getState().saveEntry('2026-08-20', 'A walk');
    await settle();
    expect(checksInCloud(cloud)?.[0]).toBe('done');
  });

  it('pulls when iCloud availability changes', async () => {
    const cloud = fakeCloud();
    stop = startSync(cloud.binding, recorder().reporter, { pushDelayMs: 5, pullDelayMs: 5 }).stop;
    await settle();

    Object.assign(
      cloud.files,
      splitPad(
        padWith({
          gratitude: {
            entries: { '2026-08-20': { forDate: '2026-08-20', writtenAt: NOW, text: 'A walk' } },
            tombstones: {},
          },
        }),
      ),
    );
    cloud.emit('availability');
    await settle();
    expect(useGratitudeStore.getState().entries['2026-08-20']?.text).toBe('A walk');
  });

  it('rests without writing while iCloud is unavailable', async () => {
    const cloud = fakeCloud();
    cloud.available = false;
    const { phases, reporter } = recorder();
    stop = startSync(cloud.binding, reporter, { pushDelayMs: 5, pullDelayMs: 5 }).stop;
    await settle();
    useGoalsStore.getState().cycleCheck(`seed:daily:1:${todayKey()}`, 0);
    await settle();

    expect(phases).toEqual(['unavailable', 'unavailable']);
    expect(cloud.writes).toEqual([]);
  });
});
