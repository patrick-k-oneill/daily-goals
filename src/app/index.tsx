import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';

import { PageHeader } from '@/components/ui/page-header';
import { PageLines } from '@/components/ui/page-lines';
import { Screen } from '@/components/ui/screen';
import { GoalList } from '@/features/goals/components/goal-list';
import { GoalSectionHeader } from '@/features/goals/components/goal-section-header';
import { useYesterdayLine } from '@/features/goals/components/yesterday-line';
import { useHeldDeclinesWrittenOnLeave } from '@/features/goals/declines-store';
import { useYesterdayAnswered } from '@/features/goals/yesterday-store';
import {
  GratitudeEditor,
  type GratitudeCard,
} from '@/features/gratitude/components/gratitude-editor';
import { useGratitudeLine } from '@/features/gratitude/components/gratitude-line';
import { reflectionDateFor } from '@/features/gratitude/logic';
import { useMorningReminderTap } from '@/features/morning-reminder/store';
import { useTodayWidgetTap } from '@/features/widget/store';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';
import { formatDayLong, shownDay, type DayKey, type TurnedPage } from '@/lib/dates';

/**
 * The whole pad page, top to bottom, the way it's written every morning.
 * The ‹ chevron flips back to earlier pages and the date opens a date picker;
 * neither goes past today.
 */
export default function TodayScreen() {
  const router = useRouter();
  const today = useToday();
  const [turned, setTurned] = useState<TurnedPage | null>(null);
  const day = shownDay(turned, today);
  const isToday = day === today;

  const showDay = (next: DayKey) => {
    setTurned(next === today ? null : { day: next, on: today });
    announce(next === today ? `Today, ${formatDayLong(next)}` : formatDayLong(next));
  };
  const showToday = () => {
    setTurned(null);
    if (router.canDismiss()) router.dismissAll();
  };
  useMorningReminderTap(showToday);
  useTodayWidgetTap(showToday);
  useHeldDeclinesWrittenOnLeave(day);
  useYesterdayAnswered(day, today);
  const yesterdayLine = useYesterdayLine(day, today, showDay);
  const gratitudeCard = useRef<GratitudeCard>(null);
  const gratitude = useGratitudeLine(day, today, gratitudeCard);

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
      <PageLines lines={[yesterdayLine, gratitude.line]} />

      <GoalSectionHeader cadence="daily" day={day} />
      <GoalList cadence="daily" day={day} />

      <GoalSectionHeader cadence="weekly" day={day} />
      <GoalList cadence="weekly" day={day} />

      <GoalSectionHeader cadence="annual" day={day} />
      <GoalList cadence="annual" day={day} />

      <GratitudeEditor
        ref={gratitudeCard}
        reflectionDate={isToday ? reflectionDateFor(today) : day}
        onFocus={gratitude.onFocus}
        onBlur={gratitude.onBlur}
      />
    </Screen>
  );
}
