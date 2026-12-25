import { useRouter } from 'expo-router';
import { useState } from 'react';

import { PageHeader } from '@/components/ui/page-header';
import { Screen } from '@/components/ui/screen';
import { GoalList } from '@/features/goals/components/goal-list';
import { GoalSectionHeader } from '@/features/goals/components/goal-section-header';
import { YesterdayLine } from '@/features/goals/components/yesterday-line';
import { useHeldDeclinesWrittenOnLeave } from '@/features/goals/declines-store';
import { useYesterdayAnswered } from '@/features/goals/yesterday-store';
import { GratitudeEditor } from '@/features/gratitude/components/gratitude-editor';
import { reflectionDateFor } from '@/features/gratitude/logic';
import { useMorningReminderTap } from '@/features/morning-reminder/store';
import { useTodayWidgetTap } from '@/features/widget/store';
import { useToday } from '@/lib/clock';
import type { DayKey } from '@/lib/dates';

/**
 * The whole pad page, top to bottom, the way it's written every morning.
 * The ‹ chevron flips back to earlier pages and the date opens a date picker;
 * neither goes past today.
 */
export default function TodayScreen() {
  const router = useRouter();
  const today = useToday();
  // null means today's page, so the page turns with the clock at midnight.
  const [pinnedDay, setPinnedDay] = useState<DayKey | null>(null);
  const day = pinnedDay ?? today;
  const isToday = day === today;

  const showDay = (next: DayKey) => setPinnedDay(next === today ? null : next);
  const showToday = () => {
    setPinnedDay(null);
    if (router.canDismiss()) router.dismissAll();
  };
  useMorningReminderTap(showToday);
  useTodayWidgetTap(showToday);
  useHeldDeclinesWrittenOnLeave(day);
  useYesterdayAnswered(day, today);

  return (
    <Screen
      header={
        <PageHeader
          day={day}
          today={today}
          onShowDay={showDay}
          onOpenSettings={() => router.navigate('/settings')}
        />
      }>
      <YesterdayLine day={day} today={today} onShowDay={showDay} />

      <GoalSectionHeader cadence="daily" day={day} />
      <GoalList cadence="daily" day={day} />

      <GoalSectionHeader cadence="weekly" day={day} />
      <GoalList cadence="weekly" day={day} />

      <GoalSectionHeader cadence="annual" day={day} />
      <GoalList cadence="annual" day={day} />

      <GratitudeEditor reflectionDate={isToday ? reflectionDateFor(today) : day} />
    </Screen>
  );
}
