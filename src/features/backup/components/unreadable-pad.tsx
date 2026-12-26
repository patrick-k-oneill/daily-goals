import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { PrimaryButton } from '@/components/ui/form';
import { TextButton } from '@/components/ui/text-button';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { SettingsNotice, type Notice } from '@/components/ui/settings-list';
import { Spacing } from '@/constants/theme';
import { useToday } from '@/lib/clock';
import { confirmAction } from '@/lib/confirm';
import {
  discardSaved,
  isUnreadable,
  readSavedText,
  savedKeyOf,
  type HydratingStore,
} from '@/lib/persisted-store';

import { savedCopyFileName } from '../logic';
import { exportPadFile } from '../pad-file';

interface UnreadablePadProps {
  stores: readonly HydratingStore[];
}

export function UnreadablePad({ stores }: UnreadablePadProps) {
  const today = useToday();
  const [notice, setNotice] = useState<Notice | null>(null);
  const unreadable = stores.filter(isUnreadable);

  const saveCopy = async () => {
    setNotice(null);
    try {
      for (const store of unreadable) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        const text = await readSavedText(store);
        if (text !== null) await exportPadFile(savedCopyFileName(savedKeyOf(store), today), text);
      }
    } catch {
      setNotice({ tone: 'error', text: 'Couldn’t save a copy.' });
    }
  };

  const startOver = async () => {
    setNotice(null);
    try {
      await Promise.all(unreadable.map(discardSaved));
    } catch {
      setNotice({ tone: 'error', text: 'Couldn’t start a new pad.' });
      return;
    }
    if (stores.some(isUnreadable)) setNotice({ tone: 'error', text: 'Couldn’t start a new pad.' });
  };

  const confirmStartOver = () =>
    confirmAction(
      'Start a new pad?',
      'The saved pad is cleared and a fresh page opens. Save a copy first to keep it. This can’t be undone.',
      () => void startOver(),
      'Start New Pad',
    );

  return (
    <Screen>
      <SectionHeader title="Daily Goals" />
      <ThemedText>
        The pad saved on this device couldn’t be read, so it’s kept just as it was until you choose
        what to do with it.
      </ThemedText>
      <View style={styles.actions}>
        <PrimaryButton label="Save a copy" onPress={saveCopy} />
        <TextButton label="Start a new pad" onPress={confirmStartOver} />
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
