import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { createJSONStorage, type PersistOptions } from 'zustand/middleware';

/**
 * The one place persistence is configured: AsyncStorage (localStorage on web,
 * native storage on iOS/Android) under a namespaced key. Swapping the storage
 * engine or adding a migration happens here or in the caller's `migrate`.
 */
export function persistOptions<S, P = S>(
  name: string,
  {
    isSaved,
    ...options
  }: Pick<PersistOptions<S, P>, 'version' | 'migrate' | 'merge' | 'partialize'> & {
    isSaved?: (value: unknown) => boolean;
  } = {},
): PersistOptions<S, P> {
  const key = `daily-goals/${name}`;
  const merge = options.merge ?? ((persisted, current) => ({ ...current, ...(persisted as P) }));
  return {
    name: key,
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    ...options,
    merge: (persisted, current) => {
      if (persisted !== undefined && isSaved && !isSaved(persisted)) {
        throw new Error(`${key} is not in the expected shape`);
      }
      return merge(persisted, current);
    },
    onRehydrateStorage: () => (state) => markReadable(key, state !== undefined),
  };
}

const unreadableKeys = new Set<string>();
const readabilityListeners = new Set<() => void>();

function markReadable(key: string, isReadable: boolean) {
  if (isReadable) {
    unreadableKeys.delete(key);
    return;
  }
  unreadableKeys.add(key);
  readabilityListeners.forEach((listener) => listener());
}

export interface HydratingStore {
  persist: {
    hasHydrated(): boolean;
    onFinishHydration(listener: () => void): () => void;
    rehydrate(): Promise<void>;
    getOptions(): { name?: string };
  };
}

export function savedKeyOf(store: HydratingStore): string {
  return store.persist.getOptions().name ?? '';
}

export function isUnreadable(store: HydratingStore): boolean {
  return unreadableKeys.has(savedKeyOf(store));
}

export async function readSavedText(store: HydratingStore): Promise<string | null> {
  return (await AsyncStorage.getItem(savedKeyOf(store))) ?? null;
}

export async function discardSaved(store: HydratingStore): Promise<void> {
  await AsyncStorage.removeItem(savedKeyOf(store));
  await store.persist.rehydrate();
}

/** Settles like `hydrationOf` for code outside a render: resolves once read, rejects if unreadable. */
export function whenHydrated(stores: readonly HydratingStore[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const settle = () => {
      const hydration = hydrationOf(stores, []);
      if (hydration === 'unreadable') reject(unreadableError(stores));
      if (hydration === 'hydrated') resolve();
      return hydration !== 'hydrating';
    };
    if (settle()) return;
    const onChange = () => {
      if (!settle()) return;
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      readabilityListeners.delete(onChange);
    };
    const unsubscribes = stores.map((store) => store.persist.onFinishHydration(onChange));
    readabilityListeners.add(onChange);
  });
}

function unreadableError(stores: readonly HydratingStore[]): Error {
  const keys = stores.filter(isUnreadable).map(savedKeyOf);
  return new Error(`${keys.join(', ')} could not be read`);
}

export type Hydration = 'hydrating' | 'hydrated' | 'unreadable';

export function hydrationOf(
  padStores: readonly HydratingStore[],
  deviceStores: readonly HydratingStore[],
): Hydration {
  const isSettled = (store: HydratingStore) => store.persist.hasHydrated() || isUnreadable(store);
  if (![...padStores, ...deviceStores].every(isSettled)) return 'hydrating';
  return padStores.some(isUnreadable) ? 'unreadable' : 'hydrated';
}

export function useHydration(
  padStores: readonly HydratingStore[],
  deviceStores: readonly HydratingStore[],
): Hydration {
  return useSyncExternalStore(
    (onChange) => {
      const unsubscribes = [...padStores, ...deviceStores].map((store) =>
        store.persist.onFinishHydration(onChange),
      );
      readabilityListeners.add(onChange);
      return () => {
        unsubscribes.forEach((unsubscribe) => unsubscribe());
        readabilityListeners.delete(onChange);
      };
    },
    () => hydrationOf(padStores, deviceStores),
    () => 'hydrating',
  );
}
