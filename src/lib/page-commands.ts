import { useEffect, useEffectEvent } from 'react';

import PageMenu, { type PageCommand } from '../../modules/page-menu';

import { isPageCovered } from './page-cover';

export type { PageCommand };

const pageMenu = PageMenu?.isSupported() ? PageMenu : null;

export function usePageCommand(command: PageCommand, run: () => void, isListening = true) {
  const onCommand = useEffectEvent(run);

  useEffect(() => {
    if (!isListening || !pageMenu) return undefined;
    const subscription = pageMenu.addListener('command', (event) => {
      if (event.command === command && !isPageCovered()) onCommand();
    });
    return () => subscription.remove();
  }, [command, isListening]);
}

export function usePageMenuForward(canTurnForward: boolean) {
  useEffect(() => {
    pageMenu?.setCanTurnForward(canTurnForward);
  }, [canTurnForward]);
}
