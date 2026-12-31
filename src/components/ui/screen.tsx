import { useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedView } from '@/components/themed-view';
import { Layout, Spacing } from '@/constants/theme';
import { useTextScale } from '@/lib/text-size-store';
import { useKeyboardDock } from '@/hooks/use-keyboard-dock';
import { useTheme } from '@/hooks/use-theme';
import { isTextInputFocused } from '@/lib/focused-input';

import { PageContentContext, PageScrollContext } from './page-scroll';
import { PageTurnSwipe } from './page-turn-swipe';
import { isSpread } from './spread';

const MARGIN_LINE_WIDTH = 2;
const HEADER_SHADOW_FADE_DISTANCE = 12;

interface ScreenProps {
  header?: ReactNode;
  facing?: ReactNode;
  onTurnBack?: () => void;
  onTurnForward?: () => void;
  turnsWithArrows?: boolean;
  children: ReactNode;
}

/**
 * A legal-pad page: paper background, red margin line down the left, the
 * page column capped at pad width and centered on wider paper. A wide window
 * opens it into a spread, the facing side to the right with its own margin
 * line. The page scrolls under the bottom safe area and its last row ends
 * clear of it.
 */
export function Screen({
  header,
  facing,
  onTurnBack,
  onTurnForward,
  turnsWithArrows,
  children,
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const textScale = useTextScale();
  const spread =
    facing !== undefined && isSpread(windowSize.width - insets.left - insets.right, textScale);
  const column = [styles.column, spread && styles.spreadColumn];
  const side = [styles.columnPadding, styles.side, spread && styles.spreadSide];
  const keyboardDock = useKeyboardDock();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const [scroll] = useState(() => Gesture.Native());
  const pageRef = useRef<View>(null);
  const scrollOffset = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const viewportHeight = useRef(0);
  const headerShadow = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollOffset.get(),
      [0, HEADER_SHADOW_FADE_DISTANCE],
      [0, 1],
      Extrapolation.CLAMP,
    ),
  }));

  const holdPageWhereItRests = () => {
    const isAtRestWithoutKeyboard =
      scrollOffset.get() <= contentHeight.get() - viewportHeight.current;
    if (isAtRestWithoutKeyboard) keyboardDock.hold();
  };

  const letGoUnlessBlurred = () => {
    queueMicrotask(() => {
      if (isTextInputFocused()) keyboardDock.letGo();
    });
  };

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.flex} edges={['top', 'left', 'right']}>
        <View style={styles.flex}>
          <View
            style={[StyleSheet.absoluteFill, styles.centered, styles.fixedGutters, styles.inert]}>
            <View style={[column, styles.margins]}>
              <View style={[styles.marginLine, { borderLeftColor: theme.margin }]} />
              {spread && <View style={[styles.marginLine, { borderLeftColor: theme.margin }]} />}
            </View>
          </View>
          {header ? (
            <View style={styles.headerHost}>
              <Animated.View
                style={[
                  StyleSheet.absoluteFill,
                  styles.inert,
                  { boxShadow: `0px 6px 8px -6px ${theme.shadow}` },
                  headerShadow,
                ]}
              />
              <View style={[styles.centered, styles.fixedGutters]}>
                <View style={[column, styles.columnPadding, styles.header]}>{header}</View>
              </View>
            </View>
          ) : null}
          <KeyboardAvoidingView
            style={styles.flex}
            // A docked keyboard insets the ScrollView on iOS, which also brings
            // a focused input's caret above it; Android pads the page instead.
            behavior={Platform.OS === 'android' ? 'padding' : undefined}>
            <GestureDetector gesture={scroll}>
              <Animated.ScrollView
                ref={scrollRef}
                style={[styles.flex, styles.scrollGutters]}
                contentContainerStyle={[styles.centered, styles.scrollContent]}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets={keyboardDock.isDocked && !keyboardDock.isHeld}
                contentInset={{ bottom: keyboardDock.inset }}
                onLayout={(e) => {
                  viewportHeight.current = e.nativeEvent.layout.height;
                }}
                onResponderGrant={holdPageWhereItRests}
                onResponderRelease={letGoUnlessBlurred}
                onScrollBeginDrag={keyboardDock.letGo}
                scrollEventThrottle={16}
                onScroll={(e) => scrollOffset.set(e.nativeEvent.contentOffset.y)}
                onContentSizeChange={(_width, height) => contentHeight.set(height)}>
                <PageTurnSwipe
                  scroll={scroll}
                  onTurnBack={onTurnBack}
                  onTurnForward={onTurnForward}
                  turnsWithArrows={turnsWithArrows}
                  style={[column, styles.turnable]}>
                  <View
                    ref={pageRef}
                    style={[
                      styles.page,
                      spread && styles.spreadPage,
                      { paddingBottom: insets.bottom + Spacing.five },
                    ]}>
                    <PageScrollContext
                      value={{
                        ref: scrollRef,
                        offset: scrollOffset,
                        contentHeight,
                        insetBottom: insets.bottom,
                      }}>
                      <PageContentContext value={pageRef}>
                        <View style={side}>{children}</View>
                        {facing !== undefined && <View style={side}>{facing}</View>}
                      </PageContentContext>
                    </PageScrollContext>
                  </View>
                </PageTurnSwipe>
              </Animated.ScrollView>
            </GestureDetector>
          </KeyboardAvoidingView>
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const scrollbarGutters = { scrollbarGutter: 'stable both-edges' } as ViewStyle;
const fixedScrollbarGutters = { ...scrollbarGutters, overflow: 'hidden' } as ViewStyle;

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  inert: {
    pointerEvents: 'none',
  },
  centered: {
    alignItems: 'center',
  },
  scrollGutters: Platform.OS === 'web' ? scrollbarGutters : {},
  fixedGutters: Platform.OS === 'web' ? fixedScrollbarGutters : {},
  headerHost: {
    zIndex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  column: {
    width: '100%',
    maxWidth: Layout.padWidth,
    marginLeft: Spacing.three,
  },
  spreadColumn: {
    maxWidth: Layout.padWidth * 2,
  },
  margins: {
    flex: 1,
    flexDirection: 'row',
  },
  marginLine: {
    flex: 1,
    borderLeftWidth: MARGIN_LINE_WIDTH,
  },
  columnPadding: {
    paddingLeft: MARGIN_LINE_WIDTH + Spacing.three,
    paddingRight: Spacing.four,
  },
  header: {
    paddingVertical: Spacing.one,
  },
  turnable: {
    flexGrow: 1,
  },
  page: {
    flexGrow: 1,
    paddingTop: Spacing.four,
    gap: Spacing.four,
  },
  spreadPage: {
    flexDirection: 'row',
    gap: 0,
  },
  side: {
    gap: Spacing.four,
  },
  spreadSide: {
    width: '50%',
    minWidth: 0,
  },
});
