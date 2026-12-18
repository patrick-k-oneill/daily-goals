import { useEffect, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  type KeyboardEvent,
  type KeyboardMetrics,
} from 'react-native';

interface KeyboardDock {
  /** False while an iPad keyboard floats or is split over the page. */
  isDocked: boolean;
  isHeld: boolean;
  /** The bottom inset the page takes on top of the one iOS gives a docked keyboard. */
  inset: number;
}

interface HoldableKeyboardDock extends KeyboardDock {
  hold: () => void;
  letGo: () => void;
}

const AT_REST: KeyboardDock = { isDocked: true, isHeld: false, inset: 0 };

const MAX_REST_INSET = 1;

/**
 * Whether the iOS keyboard sits docked at the foot of the window. A keyboard
 * that docks while it is showing reports its frame before the page can ask iOS
 * to inset for it, so the page carries that inset itself until it hides.
 * As the keyboard hides, iOS scrolls the page to a caret below the window;
 * while the dock is held it leaves the page where it is.
 */
export function useKeyboardDock(): HoldableKeyboardDock {
  const [dock, setDock] = useState(AT_REST);

  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', (event) =>
      setDock((prev) => nextDock(prev, event)),
    );
    return () => subscription.remove();
  }, []);

  return {
    ...dock,
    hold: () => {
      if (Platform.OS === 'ios' && Keyboard.isVisible()) {
        setDock((prev) => ({ ...prev, isHeld: true }));
      }
    },
    letGo: () => setDock((prev) => (prev.isHeld ? { ...prev, isHeld: false } : prev)),
  };
}

export function isKeyboardDocked({ screenY, width, height }: KeyboardMetrics): boolean {
  const window = windowSize();
  return screenY < window.height && width >= window.width && screenY + height >= window.height;
}

function nextDock(prev: KeyboardDock, { endCoordinates }: KeyboardEvent): KeyboardDock {
  const window = windowSize();
  const isHidden = endCoordinates.screenY >= window.height;
  if (!isHidden && !isKeyboardDocked(endCoordinates)) {
    return prev.isDocked
      ? { isDocked: false, isHeld: false, inset: replacementFor(prev.inset, 0) }
      : prev;
  }
  const keyboardInset = Math.max(window.height - endCoordinates.screenY, 0);
  if (prev.isHeld) return { ...AT_REST, inset: replacementFor(prev.inset, keyboardInset) };
  if (isHidden) return prev.isDocked && prev.inset <= MAX_REST_INSET ? prev : AT_REST;
  return prev.isDocked ? prev : { ...AT_REST, inset: keyboardInset };
}

// iOS only replaces an inset it took for the keyboard when the page's own
// inset changes, so the one that follows differs from the one before it.
function replacementFor(inset: number, next: number): number {
  return next === inset ? next + MAX_REST_INSET : next;
}

function windowSize() {
  // Read when the frame changes: a rendered window size can lag a rotation.
  // react-doctor-disable-next-line react-doctor/rn-no-dimensions-get
  return Dimensions.get('window');
}
