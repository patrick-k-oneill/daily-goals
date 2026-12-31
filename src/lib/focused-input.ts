import { TextInput } from 'react-native';

export function isTextInputFocused(): boolean {
  const input = TextInput.State.currentlyFocusedInput() as { isConnected?: boolean } | null;
  return input?.isConnected === true;
}
