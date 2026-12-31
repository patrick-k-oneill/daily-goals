import type { HydratingStore } from '@/lib/persisted-store';

import { SavedPadPage } from './saved-pad-page';

interface PageCrashedProps {
  stores: readonly HydratingStore[];
  onTryAgain: () => void;
}

export function PageCrashed({ stores, onTryAgain }: PageCrashedProps) {
  return (
    <SavedPadPage
      message="Something went wrong while drawing the page. Everything saved on this device is kept just as it was."
      stores={stores}
      actionLabel="Try again"
      onAction={onTryAgain}
    />
  );
}
