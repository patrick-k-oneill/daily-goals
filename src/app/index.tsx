import { useIsFocused, useRouter } from 'expo-router';
import { useRef, useState } from 'react';

import { PageHeader } from '@/components/ui/page-header';
import { PageLines } from '@/components/ui/page-lines';
import { Screen } from '@/components/ui/screen';
import { GoalList } from '@/features/goals/components/goal-list';
import { GoalSectionHeader } from '@/features/goals/components/goal-section-header';
import { WeekGlance } from '@/features/goals/components/week-glance';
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
import { addDays, formatDayLong, shownDay, type DayKey, type TurnedPage } from '@/lib/dates';
import { usePageCommand, usePageMenuForward } from '@/lib/page-commands';

/**
 * The whole pad page, top to bottom, the way it's written every morning;
 * on a wide window the gratitude entry faces the goals.
 * The ‹ chevron or a swipe right flips back to earlier pages, a swipe left
 * flips forward, and the date opens a date picker; none goes past today.
 */
export default function TodayScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const today = useToday();
  const [turned, setTurned] = useState<TurnedPage | null>(null);
  const day = shownDay(turned, today);
  const isToday = day === today;

  const showDay = (next: DayKey) => {
    setTurned(next === today ? null : { day: next, on: today });
    announce(next === today ? `Today, ${formatDayLong(next)}` : formatDayLong(next));
  };
  const leaveForPage = () => {
    if (router.canDismiss()) router.dismissAll();
  };
  const showToday = () => {
    setTurned(null);
    leaveForPage();
  };
  useMorningReminderTap(showToday);
  useTodayWidgetTap(showToday);
  usePageCommand('today', () => {
    showDay(today);
    leaveForPage();
  });
  usePageCommand('newGoal', leaveForPage);
  usePageMenuForward(!isToday);
  useHeldDeclinesWrittenOnLeave(day);
  useYesterdayAnswered(day, today);
  const yesterdayLine = useYesterdayLine(day, today, showDay);
  const gratitudeCard = useRef<GratitudeCard>(null);
  const gratitude = useGratitudeLine(day, today, gratitudeCard);

  return (
    <Screen
      onTurnBack={() => showDay(addDays(day, -1))}
      onTurnForward={isToday ? undefined : () => showDay(addDays(day, 1))}
      turnsWithArrows={isFocused}
      facing={
        <GratitudeEditor
          ref={gratitudeCard}
          reflectionDate={isToday ? reflectionDateFor(today) : day}
          onShowDay={isToday ? showDay : undefined}
          onFocus={gratitude.onFocus}
          onBlur={gratitude.onBlur}
        />
      }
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

      <GoalSectionHeader cadence="weekly" day={day}>
        <WeekGlance day={day} today={today} onShowDay={showDay} />
      </GoalSectionHeader>
      <GoalList cadence="weekly" day={day} />

      <GoalSectionHeader cadence="annual" day={day} />
      <GoalList cadence="annual" day={day} />
    </Screen>
  );
}
