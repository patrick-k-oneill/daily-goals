import { Text, type TextProps } from 'react-native';

import { ThemeColor, type TextType } from '@/constants/theme';
import { useTextType } from '@/hooks/use-text-type';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: TextType;
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  const textType = useTextType(type);

  return (
    <Text
      allowFontScaling={false}
      style={[{ color: theme[themeColor ?? 'text'] }, textType, style]}
      {...rest}
    />
  );
}
