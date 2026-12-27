import { useRef, useState } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { FormActions, FormField, FormInput, InlineForm } from '@/components/ui/form';
import { MIN_TAP_TARGET } from '@/components/ui/tap-target';
import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { announce } from '@/lib/announce';
import { useToday } from '@/lib/clock';
import { confirmAction } from '@/lib/confirm';

import { canSend } from '../logic';
import { sendFeedback } from '../send';
import { forgetToken, readToken, saveToken } from '../token';
import type { FeedbackDraft, SendOutcome } from '../types';

const REMOVAL_FAILED = 'Couldn’t remove the token.';
const SAVE_FAILED = 'Couldn’t save the token on this device.';

interface FeedbackFormProps {
  draft: FeedbackDraft;
  onChangeDraft: (draft: FeedbackDraft) => void;
  onSending: () => void;
  onSettled: (outcome: SendOutcome) => void;
  onCancel: () => void;
}

/**
 * The inline note form under the Settings row; adding a GitHub token
 * takes the form over until it is saved or cancelled. The draft belongs to
 * the caller, so it outlives Cancel, the token form and leaving Settings.
 */
export function FeedbackForm({
  draft,
  onChangeDraft,
  onSending,
  onSettled,
  onCancel,
}: FeedbackFormProps) {
  const today = useToday();
  const description = useRef<TextInput>(null);
  const [hasToken, setHasToken] = useState(() => readToken() !== null);
  const [isAddingToken, setIsAddingToken] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [hasRemovalFailed, setHasRemovalFailed] = useState(false);

  const send = () => {
    setIsSending(true);
    onSending();
    sendFeedback(draft, today)
      .then(onSettled)
      .finally(() => setIsSending(false));
  };

  const forget = async () => {
    try {
      await forgetToken();
      setHasToken(false);
      setHasRemovalFailed(false);
    } catch {
      setHasRemovalFailed(true);
      announce(REMOVAL_FAILED);
    }
  };

  const confirmForget = () =>
    confirmAction(
      'Remove the GitHub token?',
      'Send will open GitHub in the browser until a token is added again.',
      forget,
    );

  if (isAddingToken) {
    return (
      <TokenForm
        onSaved={() => {
          setHasToken(true);
          setIsAddingToken(false);
        }}
        onCancel={() => setIsAddingToken(false)}
      />
    );
  }

  return (
    <InlineForm onCancel={onCancel}>
      <FormField label="Title">
        <FormInput
          value={draft.title}
          onChangeText={(title) => onChangeDraft({ ...draft, title })}
          placeholder="What did you notice?"
          accessibilityLabel="Feedback title"
          autoFocus
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => description.current?.focus()}
          onEscape={onCancel}
        />
      </FormField>
      <FormField label="Description">
        <FormInput
          ref={description}
          value={draft.description}
          onChangeText={(text) => onChangeDraft({ ...draft, description: text })}
          placeholder="More about it, if that helps"
          accessibilityLabel="Feedback description"
          multiline
          onEscape={onCancel}
          style={styles.description}
        />
      </FormField>
      <FormActions
        submitLabel="Send"
        canSubmit={canSend(draft) && !isSending}
        onSubmit={send}
        onCancel={onCancel}
      />
      <View style={styles.tokenRow}>
        {hasToken && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.tokenHint}>
            Send files the note on GitHub with the saved token.
          </ThemedText>
        )}
        <View style={styles.tokenAction}>
          <TextButton
            label={hasToken ? 'Remove token' : 'Add a GitHub token'}
            themeColor="text"
            onPress={hasToken ? confirmForget : () => setIsAddingToken(true)}
          />
        </View>
      </View>
      {hasRemovalFailed && (
        <ThemedText type="small" themeColor="missed">
          {REMOVAL_FAILED}
        </ThemedText>
      )}
    </InlineForm>
  );
}

/** Takes the GitHub token and saves it on this device. */
function TokenForm({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) {
  const [tokenDraft, setTokenDraft] = useState('');
  const [hasSaveFailed, setHasSaveFailed] = useState(false);

  const token = tokenDraft.trim();

  const save = () => {
    if (!token) return;
    try {
      saveToken(token);
      onSaved();
    } catch {
      setHasSaveFailed(true);
      announce(SAVE_FAILED);
    }
  };

  return (
    <InlineForm onCancel={onCancel}>
      <FormInput
        value={tokenDraft}
        onChangeText={setTokenDraft}
        placeholder="GitHub token"
        accessibilityLabel="GitHub token"
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        onEscape={onCancel}
      />
      <ThemedText type="small" themeColor="textSecondary">
        Generate one on GitHub: Settings → Developer settings → Personal access tokens →
        Fine-grained tokens. Give it the daily-goals repository, with Issues set to Read and write.
      </ThemedText>
      <FormActions
        submitLabel="Save token"
        canSubmit={Boolean(token)}
        onSubmit={save}
        onCancel={onCancel}
      />
      {hasSaveFailed && (
        <ThemedText type="small" themeColor="missed">
          {SAVE_FAILED}
        </ThemedText>
      )}
    </InlineForm>
  );
}

const styles = StyleSheet.create({
  description: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  tokenRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: Spacing.three,
  },
  tokenHint: {
    flexShrink: 1,
  },
  tokenAction: {
    minHeight: MIN_TAP_TARGET,
    justifyContent: 'center',
  },
});
