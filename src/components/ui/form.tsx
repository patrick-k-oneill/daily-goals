import { useRef, type ReactNode, type Ref } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { ThemedText, type ThemedTextProps } from '@/components/themed-text';
import type { TapTargetGrowth } from '@/components/ui/tap-target';
import { Layout, Spacing, type ThemeColor } from '@/constants/theme';
import { scaleTextStyle } from '@/features/text-size/logic';
import { useTextScale } from '@/features/text-size/store';
import { useHover } from '@/hooks/use-hover';
import { useKeyboardReveal } from '@/hooks/use-keyboard-reveal';
import { useTapTarget } from '@/hooks/use-tap-target';
import { useNativeText } from '@/hooks/use-native-text';
import { useTheme } from '@/hooks/use-theme';

/** The bordered card a pad line turns into while it's being written or edited. */
export function InlineForm({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const form = useRef<View>(null);
  const revealAboveKeyboard = useKeyboardReveal(form);
  return (
    <View
      ref={form}
      onLayout={revealAboveKeyboard}
      style={[styles.form, { borderColor: theme.border }, style]}>
      {children}
    </View>
  );
}

export function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.field}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      {children}
    </View>
  );
}

type FormInputProps = TextInputProps & {
  /** Esc from a hardware keyboard; pair with `onSubmitEditing` so Return submits. */
  onEscape?: () => void;
  /** Reaches the underlying TextInput, e.g. to move focus between inputs. */
  ref?: Ref<TextInput>;
};

/** One ruled input line: ink text over a blue rule, grey placeholder. */
export function FormInput({
  style,
  onEscape,
  onKeyPress,
  value,
  onChangeText,
  multiline,
  ...props
}: FormInputProps) {
  const theme = useTheme();
  const scale = useTextScale();
  const { seed, report } = useNativeText(value, `${theme.text} ${scale}`);
  const isNativeHeld = Platform.OS === 'ios' && !multiline;
  const inputStyle = [
    scaleTextStyle(styles.input, scale),
    { color: theme.text, borderBottomColor: theme.rule },
    style,
  ];
  return (
    <TextInput
      allowFontScaling={false}
      placeholderTextColor={theme.textSecondary}
      multiline={multiline}
      style={isNativeHeld ? withoutLineHeight(inputStyle) : inputStyle}
      onKeyPress={(e) => {
        if (e.nativeEvent.key === 'Escape') onEscape?.();
        onKeyPress?.(e);
      }}
      {...(isNativeHeld ? { defaultValue: seed } : { value })}
      onChangeText={(text) => {
        report(text);
        onChangeText?.(text);
      }}
      {...props}
    />
  );
}

function withoutLineHeight(style: StyleProp<TextStyle>): TextStyle {
  const { lineHeight = 0, ...rest } = StyleSheet.flatten(style);
  const edges = styles.input.paddingVertical * 2 + styles.input.borderBottomWidth;
  return { ...rest, minHeight: lineHeight + edges };
}

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  accessibilityLabel?: string;
}

export function PrimaryButton({
  label,
  onPress,
  isDisabled = false,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const theme = useTheme();
  const { hovered, hoverProps } = useHover();
  return (
    <Pressable
      {...hoverProps}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        {
          backgroundColor:
            !isDisabled && (pressed || hovered) ? theme.primaryPressed : theme.primary,
          borderColor: theme.primaryEdge,
        },
        isDisabled && styles.disabled,
      ]}>
      <ThemedText type="smallBold" themeColor="onPrimary">
        {label}
      </ThemedText>
    </Pressable>
  );
}

interface FormActionsProps {
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}

/** The yellow submit pill and a quiet Cancel. */
export function FormActions({ submitLabel, canSubmit, onSubmit, onCancel }: FormActionsProps) {
  return (
    <View style={styles.actions}>
      <PrimaryButton label={submitLabel} isDisabled={!canSubmit} onPress={onSubmit} />
      <TextButton label="Cancel" onPress={onCancel} />
    </View>
  );
}

interface TextButtonProps {
  label: string;
  onPress: () => void;
  themeColor?: ThemeColor;
  type?: ThemedTextProps['type'];
  accessibilityLabel?: string;
  targetGrowth?: TapTargetGrowth;
  style?: StyleProp<ViewStyle>;
}

/**
 * A control drawn as text alone. Under the pointer a grey one darkens, like
 * the add line; one whose color carries meaning keeps it and underlines.
 */
export function TextButton({
  label,
  onPress,
  themeColor = 'textSecondary',
  type = 'small',
  accessibilityLabel,
  targetGrowth,
  style,
}: TextButtonProps) {
  const { hovered, hoverProps } = useHover();
  const { inset, onContentLayout } = useTapTarget(targetGrowth);
  const isQuiet = themeColor === 'textSecondary';
  return (
    <Pressable
      {...hoverProps}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[style, inset]}>
      <ThemedText
        type={type}
        onLayout={onContentLayout}
        themeColor={hovered && isQuiet ? 'text' : themeColor}
        style={hovered && !isQuiet && styles.underlined}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

interface AddLineProps {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}

/** The next blank line on the page — "+ Add …" — that opens a form when tapped. */
export function AddLine({ label, accessibilityLabel, onPress }: AddLineProps) {
  const { hovered, hoverProps } = useHover();
  return (
    <Pressable
      {...hoverProps}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={styles.addLine}>
      <ThemedText themeColor={hovered ? 'text' : 'textSecondary'}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
    padding: Spacing.three,
    borderWidth: 1,
    borderRadius: Spacing.two,
  },
  field: {
    gap: Spacing.one,
  },
  input: {
    fontSize: 16,
    lineHeight: 22,
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.four,
  },
  primaryButton: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
    borderWidth: Layout.primaryEdgeWidth,
  },
  disabled: {
    opacity: 0.4,
  },
  addLine: {
    paddingVertical: Spacing.two,
  },
  underlined: {
    textDecorationLine: 'underline',
  },
});
