import { TextTypes, type TextType } from '@/constants/theme';
import { scaleTextStyle } from '@/features/text-size/logic';
import { useTextScale } from '@/features/text-size/store';

export function useTextType<T extends TextType>(type: T): (typeof TextTypes)[T] {
  return scaleTextStyle(TextTypes[type], useTextScale());
}
