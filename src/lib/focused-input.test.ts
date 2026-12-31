import { TextInput } from 'react-native';

import { isTextInputFocused } from '@/lib/focused-input';

type FocusedInput = ReturnType<typeof TextInput.State.currentlyFocusedInput>;

function reportFocused(input: { isConnected: boolean } | null) {
  jest
    .spyOn(TextInput.State, 'currentlyFocusedInput')
    .mockReturnValue(input as unknown as FocusedInput);
}

afterEach(() => jest.restoreAllMocks());

it('is focused while the focused input is on the page', () => {
  reportFocused({ isConnected: true });
  expect(isTextInputFocused()).toBe(true);
});

it('is not focused once the focused input has left the page', () => {
  reportFocused({ isConnected: false });
  expect(isTextInputFocused()).toBe(false);
});

it('is not focused when no input is', () => {
  reportFocused(null);
  expect(isTextInputFocused()).toBe(false);
});
