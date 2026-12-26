import { confirmAction } from '@/lib/confirm';
import { discardSaved, isUnreadable, type HydratingStore } from '@/lib/persisted-store';

import { SavedPadPage, type Attempt } from './saved-pad-page';

interface UnreadablePadProps {
  stores: readonly HydratingStore[];
}

export function UnreadablePad({ stores }: UnreadablePadProps) {
  const unreadable = stores.filter(isUnreadable);

  const startOver = async () => {
    await Promise.all(unreadable.map(discardSaved));
    if (stores.some(isUnreadable)) throw new Error('The saved pad is still unreadable.');
  };

  const confirmStartOver = (attempt: Attempt) =>
    confirmAction(
      'Start a new pad?',
      'The saved pad is cleared and a fresh page opens. Save a copy first to keep it. This can’t be undone.',
      () => void attempt(startOver, 'Couldn’t start a new pad.'),
      'Start New Pad',
    );

  return (
    <SavedPadPage
      message="The pad saved on this device couldn’t be read, so it’s kept just as it was until you choose what to do with it."
      stores={unreadable}
      actionLabel="Start a new pad"
      onAction={confirmStartOver}
    />
  );
}
