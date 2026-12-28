import { useRef, type ReactNode, type Ref } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Tappable } from '@/components/ui/tappable';
import { TextButton } from '@/components/ui/text-button';
import { useKeyboardReveal } from '@/components/ui/use-keyboard-reveal';
import { Layout, Spacing, type TextType } from '@/constants/theme';
import { useNativeText } from '@/hooks/use-native-text';
import { useTapTarget } from '@/components/ui/use-tap-target';
import { useTextType } from '@/hooks/use-text-type';
import { useTheme } from '@/hooks/use-theme';
import { useTextScale } from '@/lib/text-size-store';

/** The bordered card a pad line turns into while it's being written or edited. */
export function InlineForm({
  children,
  style,
  onCancel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onCancel?: () => void;
}) {
  const theme = useTheme();
  const form = useRef<View>(null);
  const revealAboveKeyboard = useKeyboardReveal(form);
  return (
    <View
      ref={form}
      onLayout={revealAboveKeyboard}
      onAccessibilityEscape={onCancel}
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
  type?: TextType;
};

/** One ruled input line: ink text over a blue rule, grey placeholder. */
export function FormInput({
  style,
  onEscape,
  onKeyPress,
  value,
  onChangeText,
  multiline,
  type = 'input',
  ...props
}: FormInputProps) {
  const theme = useTheme();
  const scale = useTextScale();
  const textType = useTextType(type);
  const { seed, report } = useNativeText(value, `${theme.text} ${scale}`);
  const isNativeHeld = Platform.OS === 'ios' && !multiline;
  const inputStyle = [
    textType,
    styles.input,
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
  const { inset, onContentLayout } = useTapTarget();
  return (
    <Tappable
      accessibilityLabel={accessibilityLabel}
      isDisabled={isDisabled}
      onPress={onPress}
      style={inset}>
      {({ hovered, pressed }) => (
        <View
          onLayout={onContentLayout}
          style={[
            styles.primaryButton,
            {
              backgroundColor: pressed || hovered ? theme.primaryPressed : theme.primary,
              borderColor: theme.primaryEdge,
            },
          ]}>
          <ThemedText type="smallBold" themeColor="onPrimary">
            {label}
          </ThemedText>
        </View>
      )}
    </Tappable>
  );
}

interface FormActionsProps {
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  onContinue?: () => void;
}

/** The yellow submit pill and a quiet Cancel, with an optional Continue before them. */
export function FormActions({
  submitLabel,
  canSubmit,
  onSubmit,
  onCancel,
  onContinue,
}: FormActionsProps) {
  return (
    <View style={styles.actions}>
      {onContinue && (
        <TextButton
          label="Continue"
          type="smallBold"
          themeColor="text"
          isDisabled={!canSubmit}
          onPress={onContinue}
        />
      )}
      <PrimaryButton label={submitLabel} isDisabled={!canSubmit} onPress={onSubmit} />
      <TextButton label="Cancel" onPress={onCancel} />
    </View>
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
    paddingVertical: Spacing.one,
    borderBottomWidth: 1,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: Spacing.three,
    columnGap: Spacing.four,
  },
  primaryButton: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
    borderWidth: Layout.primaryEdgeWidth,
  },
});
