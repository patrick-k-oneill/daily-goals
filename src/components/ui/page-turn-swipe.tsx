import { useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Gesture, GestureDetector, PointerType } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Spacing } from '@/constants/theme';
import { isTextInputFocused } from '@/lib/focused-input';
import { usePageCommand } from '@/lib/page-commands';

import { pageTurnOf, type PageTurn } from './page-turn';

const SWIPE_START = 24;
const SCROLL_START = 16;
const SLIDE = Spacing.five;
const LEAVE_MS = 90;
const ARRIVE_MS = 160;

interface PageTurnSwipeProps {
  onTurnBack?: () => void;
  onTurnForward?: () => void;
  turnsWithArrows?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}

export function PageTurnSwipe({
  onTurnBack,
  onTurnForward,
  turnsWithArrows = false,
  style,
  children,
}: PageTurnSwipeProps) {
  const isMotionReduced = useReducedMotion();
  const slide = useSharedValue(0);
  const [arrival, setArrival] = useState<{ side: number } | null>(null);
  const slideStyle = useAnimatedStyle(() => ({
    opacity: 1 - Math.abs(slide.get()),
    transform: [{ translateX: slide.get() * SLIDE }],
  }));

  useEffect(() => {
    if (!arrival) return;
    slide.set(arrival.side);
    slide.set(withTiming(0, { duration: ARRIVE_MS }));
  }, [arrival, slide]);

  const turnerOf = (turn: PageTurn) => (turn === 'back' ? onTurnBack : onTurnForward);

  const arrive = (turn: PageTurn) => {
    turnerOf(turn)?.();
    setArrival({ side: turn === 'back' ? -1 : 1 });
  };

  const turn = (to: PageTurn) => {
    const turner = turnerOf(to);
    if (!turner || isTextInputFocused()) return;
    if (isMotionReduced) {
      turner();
      return;
    }
    slide.set(
      withTiming(to === 'back' ? 1 : -1, { duration: LEAVE_MS }, () => {
        'worklet';
        scheduleOnRN(arrive, to);
      }),
    );
  };

  usePageCommand('previousDay', () => turn('back'), turnsWithArrows);
  usePageCommand('nextDay', () => turn('forward'), turnsWithArrows);

  const swipe = Gesture.Pan()
    .enabled(!!onTurnBack || !!onTurnForward)
    .activeOffsetX([-SWIPE_START, SWIPE_START])
    .failOffsetY([-SCROLL_START, SCROLL_START])
    .runOnJS(true)
    .onEnd((event, success) => {
      if (!success || event.pointerType === PointerType.MOUSE) return;
      const to = pageTurnOf(event.translationX, event.velocityX);
      if (to) turn(to);
    });

  return (
    <GestureDetector gesture={swipe} touchAction="pan-y" userSelect="auto">
      <Animated.View style={[style, slideStyle]}>{children}</Animated.View>
    </GestureDetector>
  );
}
