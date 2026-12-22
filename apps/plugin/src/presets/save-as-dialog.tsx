import { AlertDialog, Button, Dialog, TextField } from '@soundor/components';
import { useTheme } from '@soundor/components/theme';
import { View } from '@soundor/react';
import { useRef, useState, type Ref } from 'react';
import { presets, type PresetRef } from 'soundor:presets';
import type { UiNode } from 'soundor:ui';

import { dialogStyles } from './dialog-styles';
import { errorMessage, useSelectedPreset } from './library';
import { nameIssue, uniqueName } from './names';

/** The `md` dialog's 390, less its padding and edge. */
export const NAME_FIELD_WIDTH = 356;
/** The label, the field and one line under it, so that a message moves nothing. */
export const NAME_FIELD_HEIGHT = 62;

export function SaveAsDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: (ref: PresetRef) => void;
}) {
  const field = useRef<UiNode>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Content initialFocus={field} styles={dialogStyles}>
        <SaveAsForm
          fieldRef={field}
          onSaved={(ref) => {
            onClose();
            onSaved?.(ref);
          }}
        />
      </Dialog.Content>
    </Dialog>
  );
}

/** Mounted while the dialog is open, so each opening starts from a new name. */
function SaveAsForm({
  fieldRef,
  onSaved,
}: {
  fieldRef: Ref<UiNode>;
  onSaved: (ref: PresetRef) => void;
}) {
  const theme = useTheme();
  const { ref, source, name: current, modified } = useSelectedPreset();
  const [name, setName] = useState(() =>
    uniqueName(!source || ref?.id === 'init' ? 'Untitled' : `${current} copy`, presets.list()),
  );
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const saving = useRef(false);

  const issue = nameIssue(name, presets.list());
  const replaces = issue?.kind === 'replaces' ? issue : null;
  const error = failure ?? (issue?.kind === 'error' ? issue.message : undefined);

  const write = async () => {
    if (saving.current) return;
    saving.current = true;
    try {
      onSaved(
        await (replaces ? presets.overwrite(replaces.ref) : presets.save({ name: name.trim() })),
      );
    } catch (reason) {
      setFailure(`The preset could not be saved. ${errorMessage(reason)}`);
    } finally {
      saving.current = false;
    }
  };
  const submit = () => {
    if (issue?.kind === 'error') return;
    if (replaces) setConfirming(true);
    else void write();
  };

  return (
    <>
      <Dialog.Title>Save as new preset</Dialog.Title>
      <Dialog.Description>
        {source
          ? `Saves the current settings${modified ? ', including your edits to' : ' of'} “${current}”, to your user presets.`
          : 'Saves the current settings to your user presets.'}
      </Dialog.Description>
      <View style={{ minHeight: NAME_FIELD_HEIGHT, marginTop: theme.spacing.spaceSm }}>
        <TextField
          ref={fieldRef}
          label="Name"
          width={NAME_FIELD_WIDTH}
          selectOnFocus
          value={name}
          onChange={(text) => {
            setName(text);
            setFailure(null);
          }}
          onSubmit={submit}
          error={error}
          description={replaces?.message}
          styles={
            replaces && !error
              ? {
                  control: { borderColor: theme.color.warning },
                  message: { color: theme.color.warning },
                }
              : undefined
          }
        />
      </View>
      <Dialog.Actions>
        <Dialog.Cancel />
        <Button
          variant={replaces ? 'danger' : 'accent'}
          disabled={issue?.kind === 'error'}
          onPress={submit}
        >
          {replaces ? 'Replace…' : 'Save'}
        </Button>
      </Dialog.Actions>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialog.Content styles={dialogStyles}>
          <AlertDialog.Title>{`Replace “${replaces?.name ?? name}”?`}</AlertDialog.Title>
          <AlertDialog.Description>
            This user preset will be overwritten with the current settings. Its old settings can’t
            be recovered.
          </AlertDialog.Description>
          <AlertDialog.Actions>
            <AlertDialog.Cancel />
            <AlertDialog.Action variant="danger" onPress={() => void write()}>
              Replace
            </AlertDialog.Action>
          </AlertDialog.Actions>
        </AlertDialog.Content>
      </AlertDialog>
    </>
  );
}
