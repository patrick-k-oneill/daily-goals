import { Caveat_700Bold, useFonts } from '@expo-google-fonts/caveat';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  type ErrorBoundaryProps,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { PageCrashed } from '@/features/backup/components/page-crashed';
import { UnreadablePad } from '@/features/backup/components/unreadable-pad';
import { useRemindersRefresh, useRemindersStore } from '@/features/goals/reminders-store';
import { useGoalsStore, useMaterializeToday } from '@/features/goals/store';
import { useYesterdayStore } from '@/features/goals/yesterday-store';
import { useGratitudeStore } from '@/features/gratitude/store';
import {
  useMorningReminderSchedule,
  useMorningReminderStore,
} from '@/features/morning-reminder/store';
import { useBackgroundSync } from '@/features/sync/background';
import { useSyncEngine } from '@/features/sync/store';
import { useTodayWidget } from '@/features/widget/store';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { useHydration } from '@/lib/persisted-store';
import { useTextSizeStore, useZoomMenu } from '@/lib/text-size-store';

SplashScreen.preventAutoHideAsync();

const padStores = [useGoalsStore, useGratitudeStore];
const deviceStores = [
  useRemindersStore,
  useTextSizeStore,
  useMorningReminderStore,
  useYesterdayStore,
];

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <GestureHandlerRootView style={styles.root}>
      <PageCrashed stores={padStores} onTryAgain={() => void retry()} />
    </GestureHandlerRootView>
  );
}

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const palette = useTheme();
  const [fontsLoaded, fontError] = useFonts({ Caveat_700Bold });
  const hydration = useHydration(padStores, deviceStores);
  const storesHydrated = hydration === 'hydrated';
  useMaterializeToday();
  useRemindersRefresh();
  useSyncEngine(storesHydrated);
  useBackgroundSync();
  useTodayWidget(storesHydrated);
  useMorningReminderSchedule(storesHydrated);
  useZoomMenu();
  const ready = (fontsLoaded || Boolean(fontError)) && hydration !== 'hydrating';

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Nothing paints until the handwriting font registers (native Fabric won't
  // re-resolve a font family on re-render) and every store has rehydrated, so
  // no page renders empty and then pops.
  if (!ready) return null;

  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: palette.primary,
      background: palette.background,
      card: palette.background,
      text: palette.text,
      border: palette.border,
    },
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={navTheme}>
        {hydration === 'unreadable' ? (
          <UnreadablePad stores={padStores} />
        ) : (
          <Stack screenOptions={{ headerShown: false }} />
        )}
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
