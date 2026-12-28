import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { tapTargetInset, type ContentSize, type TapTargetGrowth } from '@/components/ui/tap-target';

export function useTapTarget(growth?: TapTargetGrowth) {
  const [content, setContent] = useState<ContentSize>();
  const onContentLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setContent((last) =>
      last?.width === width && last.height === height ? last : { width, height },
    );
  };
  return { inset: content && tapTargetInset(content, growth), onContentLayout };
}
