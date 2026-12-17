import type { ReactElement } from 'react';

export interface HangingIndentViewProps {
  markers: readonly string[];
  children: ReactElement;
}

export default function HangingIndentView({ children }: HangingIndentViewProps) {
  return children;
}
