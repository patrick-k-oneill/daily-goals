import { TextInput } from 'react-native';

export function isTextInputFocused(): boolean {
  return TextInput.State.currentlyFocusedField() != null;
}
