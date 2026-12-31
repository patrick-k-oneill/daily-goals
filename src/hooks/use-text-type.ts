import { TextTypes, type TextType } from '@/constants/theme';
import { scaleTextStyle } from '@/lib/text-size';
import { useTextScale } from '@/lib/text-size-store';

export function useTextType<T extends TextType>(type: T): (typeof TextTypes)[T] {
  return scaleTextStyle(TextTypes[type], useTextScale());
}
