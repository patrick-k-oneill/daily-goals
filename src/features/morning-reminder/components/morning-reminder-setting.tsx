import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform } from 'react-native';

import { TextButton } from '@/components/ui/text-button';
import { SettingsGroup, SettingsRow, SettingsSwitchRow } from '@/components/ui/settings-list';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { explainRefusal, type EnableOutcome, type RefusalWords } from '@/lib/explain-refusal';

import { dateAt, formatReminderTime, REMINDER_BODY, timeOfDay } from '../logic';
import { hasNotifications } from '../notifications';
import {
  disableMorningReminder,
  enableMorningReminder,
  moveMorningReminder,
  useMorningReminderStore,
} from '../store';
import type { ReminderTime } from '../types';

const TIME_LABEL = 'Remind me at';

const REFUSAL: RefusalWords = {
  denied: {
    title: 'Notifications are off',
    message: 'Allow Daily Goals to send notifications in Settings, then turn this on again.',
  },
  unavailable: {
    title: 'Reminders can’t be scheduled',
    message:
      'This build of Daily Goals can’t post notifications. Update the app, then turn this on again.',
  },
};

const explain = (outcome: EnableOutcome) => explainRefusal(outcome, REFUSAL);

/**
 * The morning reminder: a switch, and once it is on the time of day it goes
 * off. Turning it on asks to notify. Absent where nothing can be posted.
 */
export function MorningReminderSetting() {
  const isOn = useMorningReminderStore((s) => s.isOn);
  const time = useMorningReminderStore((s) => s.time);
  if (!hasNotifications) return null;

  const toggle = async (next: boolean) => {
    if (next) explain(await enableMorningReminder());
    else await disableMorningReminder();
  };

  return (
    <SettingsGroup title="Reminder">
      <SettingsSwitchRow
        label="Morning reminder"
        detail={`“${REMINDER_BODY}”, once a day.`}
        value={isOn}
        onValueChange={(next) => void toggle(next)}
      />
      {isOn ? (
        <SettingsRow label={TIME_LABEL}>
          <ReminderTimePicker time={time} />
        </SettingsRow>
      ) : null}
    </SettingsGroup>
  );
}

/**
 * The time of day, picked the platform's way: iOS draws a compact picker in
 * the row; Android's is a dialog, opened from the time shown.
 */
function ReminderTimePicker({ time }: { time: ReminderTime }) {
  const theme = useTheme();
  const dark = useColorScheme() === 'dark';
  const value = dateAt(time, new Date());
  const pick = (picked: Date) => void moveMorningReminder(timeOfDay(picked)).then(explain);
  const accessibilityLabel = `${TIME_LABEL} ${formatReminderTime(time)}`;

  if (Platform.OS === 'android') {
    return (
      <TextButton
        label={formatReminderTime(time)}
        themeColor="text"
        type="default"
        accessibilityLabel={accessibilityLabel}
        onPress={() =>
          DateTimePickerAndroid.open({
            mode: 'time',
            value,
            onValueChange: (_event, picked) => pick(picked),
          })
        }
      />
    );
  }

  return (
    <DateTimePicker
      mode="time"
      display="compact"
      value={value}
      onValueChange={(_event, picked) => pick(picked)}
      themeVariant={dark ? 'dark' : 'light'}
      accentColor={theme.primaryEdge}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
