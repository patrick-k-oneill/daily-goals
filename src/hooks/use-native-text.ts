import { useState } from 'react';

interface NativeText {
  seed: string | undefined;
  reported: string | undefined;
  look: string;
}

export function useNativeText(value: string | undefined, look: string) {
  const [text, setText] = useState<NativeText>({ seed: value, reported: value, look });
  if (value !== text.reported || look !== text.look) {
    setText({ seed: value, reported: value, look });
  }
  const report = (reported: string) => setText((current) => ({ ...current, reported }));
  return { seed: text.seed, report };
}
