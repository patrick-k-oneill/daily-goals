import { SettingsGroup, SettingsSwitchRow } from '@/components/ui/settings-list';
import { explainRefusal, type RefusalWords } from '@/lib/explain-refusal';

import { hasReminders } from '../reminders';
import { disableReminders, enableReminders, useRemindersStore } from '../reminders-store';

const REFUSAL: RefusalWords = {
  denied: {
    title: 'Reminders access is off',
    message: 'Allow Daily Goals to read Reminders in Settings, then turn this on again.',
  },
  unavailable: {
    title: 'Reminders can’t be read',
    message:
      'This build of Daily Goals has no access to Reminders. Update the app, then turn this on again.',
  },
};

/**
 * The switch that lets due reminders suggest goals on today's
 * page. Turning it on asks for access. Absent where there is no Reminders app.
 */
export function RemindersSetting() {
  const isEnabled = useRemindersStore((s) => s.isEnabled);
  if (!hasReminders) return null;

  const toggle = async (isOn: boolean) => {
    if (isOn) explainRefusal(await enableReminders(), REFUSAL);
    else disableReminders();
  };

  return (
    <SettingsGroup title="Suggestions">
      <SettingsSwitchRow
        label="Suggest iOS Reminders due Today"
        value={isEnabled}
        onValueChange={(isOn) => void toggle(isOn)}
      />
    </SettingsGroup>
  );
}
