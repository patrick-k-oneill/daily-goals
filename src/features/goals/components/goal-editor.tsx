import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { TextButton } from '@/components/ui/text-button';
import { Spacing } from '@/constants/theme';
import { confirmAction } from '@/lib/confirm';

import type { GoalDraft } from '../logic';
import type { Cadence } from '../types';

import { GoalForm, type GoalFormState } from './goal-form';

interface GoalRemoval {
  label: string;
  message: string;
  onConfirm: () => void;
}

interface GoalEditorProps {
  initial: GoalDraft;
  cadence: Cadence;
  canRepeat: boolean;
  onSubmit: (draft: GoalDraft) => void;
  onCancel: () => void;
  remove: GoalRemoval;
  extraAction?: (state: GoalFormState) => ReactNode;
}

export function GoalEditor({
  initial,
  cadence,
  canRepeat,
  onSubmit,
  onCancel,
  remove,
  extraAction,
}: GoalEditorProps) {
  const confirmRemove = () => confirmAction('Remove goal', remove.message, remove.onConfirm);

  return (
    <GoalForm
      initial={initial}
      placeholder="Goal title…"
      submitLabel="Save"
      style={styles.editor}
      cadence={cadence}
      canRepeat={canRepeat}
      onSubmit={onSubmit}
      onCancel={onCancel}
      footer={(state) => (
        <View style={styles.footer}>
          <TextButton label={remove.label} themeColor="missed" onPress={confirmRemove} />
          {extraAction?.(state)}
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  editor: {
    marginVertical: Spacing.one,
  },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: Spacing.four,
    columnGap: Spacing.three,
  },
});
