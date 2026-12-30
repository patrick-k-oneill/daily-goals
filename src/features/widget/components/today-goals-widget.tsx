import { Button, HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  buttonStyle,
  containerBackground,
  font,
  foregroundStyle,
  lineLimit,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { TodaySnapshot, WidgetLine } from '../types';

/**
 * The small Home Screen widget: today's date and its daily goals. A one-check
 * line is a button: its tap cycles the check on the widget and is kept in its
 * props, where the app reads it; any other tap opens the app. The function runs
 * in the widget's own runtime, so everything it uses is declared inside it or
 * arrives in its props; a widget placed before the app has published anything
 * gets no props at all.
 */
const TodayGoals = (props: Partial<TodaySnapshot>, environment: WidgetEnvironment) => {
  'widget';
  const isDark = environment.colorScheme === 'dark';
  const unpublished = isDark
    ? { paper: '#171410', ink: '#EDE5D0', faded: '#9E9581', accent: '#E07B72' }
    : { paper: '#FAF5E4', ink: '#26221B', faded: '#716A59', accent: '#C3362B' };
  const colors = props.colors?.[isDark ? 'dark' : 'light'] ?? unpublished;
  const lines = props.lines ?? [];
  const more = props.more ?? 0;
  const symbolOf = (line: WidgetLine) => {
    if (line.done >= line.total) return 'checkmark.circle.fill';
    if (line.total === 1 && line.missed === 1) return 'xmark.circle';
    return line.done > 0 ? 'circle.lefthalf.filled' : 'circle';
  };
  const tapped = (line: WidgetLine) => {
    const check = line.done > 0 ? 'missed' : line.missed > 0 ? 'empty' : 'done';
    return {
      lines: lines.map((l) =>
        l.id === line.id
          ? { ...l, done: check === 'done' ? 1 : 0, missed: check === 'missed' ? 1 : 0 }
          : l,
      ),
      taps: [...(props.taps ?? []), { entryId: line.id, day: props.day, check, atMs: Date.now() }],
    };
  };
  const row = (line: WidgetLine) => (
    <HStack key={line.id} spacing={5}>
      <Image systemName={symbolOf(line)} size={12} color={colors.ink} />
      <Text modifiers={[font({ size: 12 }), foregroundStyle(colors.ink), lineLimit(1)]}>
        {line.title}
      </Text>
      <Spacer minLength={0} />
      {line.total > 1 ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(colors.faded)]}>
          {line.done}/{line.total}
        </Text>
      ) : null}
    </HStack>
  );

  return (
    <VStack
      alignment="leading"
      spacing={5}
      modifiers={[
        containerBackground(colors.paper, 'widget'),
        widgetURL(props.url ?? 'dailygoals://?from=widget'),
      ]}>
      <Text modifiers={[font({ weight: 'bold', size: 13 }), foregroundStyle(colors.accent)]}>
        {props.dateLabel ?? 'Daily Goals'}
      </Text>
      {lines.map((line) =>
        line.total === 1 && props.day ? (
          <Button
            key={line.id}
            target={line.id}
            onPress={() => tapped(line)}
            modifiers={[buttonStyle('plain')]}>
            {row(line)}
          </Button>
        ) : (
          row(line)
        ),
      )}
      {more > 0 ? (
        <Text modifiers={[font({ size: 11 }), foregroundStyle(colors.faded)]}>+{more} more</Text>
      ) : null}
      {lines.length === 0 ? (
        <Text modifiers={[font({ size: 12 }), foregroundStyle(colors.faded)]}>
          {props.dateLabel ? 'No daily goals on this page.' : 'Open Daily Goals to see today.'}
        </Text>
      ) : null}
      <Spacer />
    </VStack>
  );
};

export default createWidget('TodayGoals', TodayGoals);
