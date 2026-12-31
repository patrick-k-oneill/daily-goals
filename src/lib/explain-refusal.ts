import { Alert, Linking } from 'react-native';

/** How turning a setting on ended: on, or refused. */
export type EnableOutcome = 'on' | 'denied' | 'unavailable';

interface Words {
  title: string;
  message: string;
}

export interface RefusalWords {
  denied: Words;
  unavailable: Words;
}

/** Say why turning a setting on was refused; a denial offers the way to Settings. */
export function explainRefusal(outcome: EnableOutcome, words: RefusalWords) {
  switch (outcome) {
    case 'on':
      return;
    case 'denied':
      return Alert.alert(words.denied.title, words.denied.message, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings() },
      ]);
    case 'unavailable':
      return Alert.alert(words.unavailable.title, words.unavailable.message);
  }
}
