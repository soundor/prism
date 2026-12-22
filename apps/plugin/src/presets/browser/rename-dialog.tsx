import { Button, Dialog, TextField } from '@soundor/components';
import { useTheme } from '@soundor/components/theme';
import { View } from '@soundor/react';
import { useRef, useState, type Ref } from 'react';
import { presets, type Preset } from 'soundor:presets';
import type { UiNode } from 'soundor:ui';

import { dialogStyles } from '../dialog-styles';
import { nameIssue } from '../names';
import { NAME_FIELD_HEIGHT, NAME_FIELD_WIDTH } from '../save-as-dialog';

export function RenameDialog({
  preset,
  onRename,
  onClose,
}: {
  /** The preset to rename; null keeps the dialog closed. */
  preset: Preset | null;
  onRename: (preset: Preset, name: string) => void;
  onClose: () => void;
}) {
  const field = useRef<UiNode>(null);
  return (
    <Dialog open={preset !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Content initialFocus={field} styles={dialogStyles}>
        {preset && <RenameForm fieldRef={field} preset={preset} onRename={onRename} />}
      </Dialog.Content>
    </Dialog>
  );
}

function RenameForm({
  fieldRef,
  preset,
  onRename,
}: {
  fieldRef: Ref<UiNode>;
  preset: Preset;
  onRename: (preset: Preset, name: string) => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState(preset.name);
  const issue = nameIssue(
    name,
    presets.list().filter((other) => other.ref.id !== preset.ref.id || other.ref.source !== 'user'),
  );
  const error =
    issue?.kind === 'replaces' ? 'Another user preset already has this name.' : issue?.message;
  const disabled = issue !== null || name.trim() === preset.name;
  const submit = () => {
    if (!disabled) onRename(preset, name.trim());
  };
  return (
    <>
      <Dialog.Title>Rename preset</Dialog.Title>
      <View style={{ minHeight: NAME_FIELD_HEIGHT, marginTop: theme.spacing.spaceSm }}>
        <TextField
          ref={fieldRef}
          label="Name"
          width={NAME_FIELD_WIDTH}
          selectOnFocus
          value={name}
          onChange={setName}
          onSubmit={submit}
          error={error}
        />
      </View>
      <Dialog.Actions>
        <Dialog.Cancel />
        <Button variant="accent" disabled={disabled} onPress={submit}>
          Rename
        </Button>
      </Dialog.Actions>
    </>
  );
}
