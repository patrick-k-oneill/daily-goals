import { useEffect, useEffectEvent } from 'react';

import type { PageCommand } from '../../modules/page-menu';

import { isPageCovered } from './page-cover';

export type { PageCommand };

const arrowCommands: Partial<Record<string, PageCommand>> = {
  ArrowLeft: 'previousDay',
  ArrowRight: 'nextDay',
};

const hasModifier = (event: KeyboardEvent) =>
  event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));

export function usePageCommand(command: PageCommand, run: () => void, isListening = true) {
  const onCommand = useEffectEvent(run);

  useEffect(() => {
    if (!isListening) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || hasModifier(event) || isEditable(event.target)) return;
      if (arrowCommands[event.key] === command && !isPageCovered()) onCommand();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [command, isListening]);
}

export function usePageMenuForward(_canTurnForward: boolean) {}
