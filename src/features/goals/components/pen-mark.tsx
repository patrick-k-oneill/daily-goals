import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';

import { PEN_MARK_MS, penStrokes, strokeBand, strokeReveal, type PenStroke } from './pen-stroke';

type Mark = 'done' | 'missed';
type GlyphSize = { width: number; height: number };

interface PenMarkProps {
  mark: Mark;
  pen: SharedValue<number>;
}

export function PenMark({ mark, pen }: PenMarkProps) {
  const glyph = useSharedValue<GlyphSize>({ width: 0, height: 0 });
  const restingStyle = useAnimatedStyle(() => ({ opacity: pen.get() < PEN_MARK_MS ? 0 : 1 }));
  const ink = <Glyph mark={mark} />;

  return (
    <View
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        glyph.set({ width, height });
      }}>
      <Animated.View style={restingStyle}>{ink}</Animated.View>
      {penStrokes(mark).map((stroke) => (
        <StrokeBand key={stroke.angleDeg} stroke={stroke} glyph={glyph} pen={pen}>
          {ink}
        </StrokeBand>
      ))}
    </View>
  );
}

function Glyph({ mark }: { mark: Mark }) {
  return mark === 'done' ? (
    <ThemedText type="checkMark">✓</ThemedText>
  ) : (
    <ThemedText type="checkMark" themeColor="missed">
      ✕
    </ThemedText>
  );
}

interface StrokeBandProps {
  stroke: PenStroke;
  glyph: SharedValue<GlyphSize>;
  pen: SharedValue<number>;
  children: ReactNode;
}

function StrokeBand({ stroke, glyph, pen, children }: StrokeBandProps) {
  const bandStyle = useAnimatedStyle(() => {
    const { width, height } = glyph.get();
    const { length, thickness } = strokeBand(stroke, glyph.get());
    return {
      opacity: pen.get() < PEN_MARK_MS ? 1 : 0,
      left: (width - length) / 2,
      top: (height - thickness) / 2,
      width: length,
      height: thickness,
      transform: [{ rotate: `${stroke.angleDeg}deg` }],
    };
  });
  const drawnStyle = useAnimatedStyle(() => ({
    width: strokeReveal(stroke, pen.get()) * strokeBand(stroke, glyph.get()).length,
  }));
  const inkStyle = useAnimatedStyle(() => {
    const { width, height } = glyph.get();
    const { length, thickness } = strokeBand(stroke, glyph.get());
    return {
      left: (length - width) / 2,
      top: (thickness - height) / 2,
      width,
      height,
      transform: [{ rotate: `${-stroke.angleDeg}deg` }],
    };
  });

  return (
    <Animated.View aria-hidden style={[styles.band, bandStyle]}>
      <Animated.View style={[styles.drawn, drawnStyle]}>
        <Animated.View style={[styles.ink, inkStyle]}>{children}</Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute' },
  drawn: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  ink: { position: 'absolute' },
});
