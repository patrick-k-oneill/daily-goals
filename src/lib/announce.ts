import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Speak a change to the screen reader: VoiceOver after whatever it is
 * already saying, TalkBack at once. The web writes it into a status region.
 */
export function announce(message: string) {
  if (Platform.OS === 'ios') {
    AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
  } else {
    AccessibilityInfo.announceForAccessibility(message);
  }
}
