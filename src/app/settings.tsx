import { useRouter } from 'expo-router';

import { HeaderBar } from '@/components/ui/header-bar';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { TextButton } from '@/components/ui/text-button';
import { BackupSettings } from '@/features/backup/components/backup-settings';
import { FeedbackSettings } from '@/features/feedback/components/feedback-settings';
import { RemindersSetting } from '@/features/goals/components/reminders-setting';
import { MorningReminderSetting } from '@/features/morning-reminder/components/morning-reminder-setting';
import { SyncSetting } from '@/features/sync/components/sync-setting';

export default function SettingsScreen() {
  const router = useRouter();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen
      header={
        <HeaderBar>
          <TextButton
            label="‹ Back"
            type="handSmall"
            accessibilityLabel="Back to the pad"
            onPress={goBack}
          />
        </HeaderBar>
      }>
      <SectionHeader title="Settings" />
      <RemindersSetting />
      <MorningReminderSetting />
      <SyncSetting />
      <BackupSettings />
      <FeedbackSettings />
    </Screen>
  );
}
