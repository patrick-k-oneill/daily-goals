import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PrimaryButton } from '@/components/ui/form';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { SettingsNotice, type Notice } from '@/components/ui/settings-list';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { useToday } from '@/lib/clock';
import { readSavedText, savedKeyOf, type HydratingStore } from '@/lib/persisted-store';

import { savedCopyFileName } from '../logic';
import { exportPadFile } from '../pad-file';

export type Attempt = (work: () => Promise<void>, failure: string) => Promise<void>;

interface SavedPadPageProps {
  message: string;
  stores: readonly HydratingStore[];
  actionLabel: string;
  onAction: (attempt: Attempt) => void;
}

/** A page that stands in for the pad, offering a copy of each store's saved text as it is. */
export function SavedPadPage({ message, stores, actionLabel, onAction }: SavedPadPageProps) {
  const today = useToday();
  const [notice, setNotice] = useState<Notice | null>(null);

  const attempt: Attempt = async (work, failure) => {
    setNotice(null);
    try {
      await work();
    } catch {
      setNotice({ tone: 'error', text: failure });
    }
  };

  const saveCopy = () =>
    attempt(async () => {
      for (const store of stores) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        const text = await readSavedText(store);
        if (text !== null) await exportPadFile(savedCopyFileName(savedKeyOf(store), today), text);
      }
    }, 'Couldn’t save a copy.');

  return (
    <Screen>
      <SectionHeader title="Daily Goals" />
      <ThemedText>{message}</ThemedText>
      <View style={styles.actions}>
        <PrimaryButton label="Save a copy" onPress={saveCopy} />
        <TextButton label={actionLabel} onPress={() => onAction(attempt)} />
      </View>
      {notice && <SettingsNotice {...notice} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.three,
  },
});
