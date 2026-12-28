import { useState, type RefObject } from 'react';

import type { PageLine } from '@/components/ui/page-lines';
import { useHour } from '@/lib/clock';
import type { DayKey } from '@/lib/dates';

import { isGratitudeLineDue } from '../logic';
import { useGratitudeStore } from '../store';

import type { GratitudeCard } from './gratitude-editor';

export function useGratitudeLine(
  day: DayKey,
  today: DayKey,
  card: RefObject<GratitudeCard | null>,
) {
  const hour = useHour();
  const isDue = useGratitudeStore((s) => isGratitudeLineDue(s.entries, { day, today, hour }));
  const [isShownWhileWriting, setIsShownWhileWriting] = useState<boolean>();
  const isShown = day === today && (isShownWhileWriting ?? isDue);

  const line: PageLine | undefined = isShown
    ? {
        key: 'gratitude',
        label: 'Write about yesterday ⌄',
        accessibilityLabel: 'Write about yesterday',
        accessibilityHint: 'Moves to the gratitude entry',
        isHeld: !isDue,
        onPress: () => card.current?.write(),
      }
    : undefined;

  return {
    line,
    onFocus: () => setIsShownWhileWriting(isDue),
    onBlur: () => setIsShownWhileWriting(undefined),
  };
}
