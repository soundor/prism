import { Button, Dialog, DropdownMenu, Menu } from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import { Save } from '@soundor/icons/lucide';
import { Text } from '@soundor/react';
import { useState } from 'react';
import { presets } from 'soundor:presets';

import { IconButton } from '../app/icon-button';
import { errorMessage, revertPreset, useSelectedPreset } from './library';
import { SaveAsDialog } from './save-as-dialog';

const MENU_WIDTH = 244;

/** Save, Save as and Revert, behind the toolbar's save button. */
export function SaveMenu() {
  const [open, setOpen] = useState(false);
  const [savingAs, setSavingAs] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenu.Trigger>
          <SaveButton active={open} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content accessibilityLabel="Save" styles={{ root: { width: MENU_WIDTH } }}>
          <SaveMenuItems onSaveAs={() => setSavingAs(true)} onFailure={setFailure} />
        </DropdownMenu.Content>
      </DropdownMenu>
      <SaveAsDialog open={savingAs} onClose={() => setSavingAs(false)} />
      <Dialog open={failure !== null} onOpenChange={() => setFailure(null)}>
        <Dialog.Content size="sm">
          <Dialog.Title>The preset could not be saved</Dialog.Title>
          <Dialog.Description>{failure}</Dialog.Description>
          <Dialog.Actions>
            <Button onPress={() => setFailure(null)}>OK</Button>
          </Dialog.Actions>
        </Dialog.Content>
      </Dialog>
    </>
  );
}

/** The menu's trigger gives it the props it passes on. */
function SaveButton({ active, ...trigger }: { active: boolean }) {
  const { modified } = useSelectedPreset();
  return (
    <IconButton
      {...trigger}
      icon={Save}
      label="Save preset"
      tip={modified ? 'Save preset · unsaved changes' : 'Save preset'}
      active={active}
    />
  );
}

function SaveMenuItems({
  onSaveAs,
  onFailure,
}: {
  onSaveAs: () => void;
  onFailure: (message: string) => void;
}) {
  const theme = useTheme();
  const { ref, source, name, modified } = useSelectedPreset();
  const effect =
    source === null
      ? 'Not saved yet. Use Save as new preset.'
      : source === 'factory'
        ? 'Factory presets are read-only'
        : modified
          ? `Overwrites “${name}”`
          : 'No unsaved changes';
  const save = () => {
    if (ref) presets.overwrite(ref).catch((reason) => onFailure(errorMessage(reason)));
  };
  return (
    <>
      <Menu.Item disabled={source !== 'user' || !modified} hint={effect} onPress={save}>
        Save
      </Menu.Item>
      <Text
        accessible={false}
        numberOfLines={1}
        style={[
          textStyle(theme, 'caption', theme.color.textMuted),
          { paddingHorizontal: theme.spacing.spaceMd, paddingBottom: theme.spacing.spaceXs },
        ]}
      >
        {effect}
      </Text>
      <Menu.Item onPress={onSaveAs}>Save as new preset…</Menu.Item>
      {source !== null && modified && (
        <>
          <Menu.Divider />
          <Menu.Item onPress={revertPreset}>Revert to saved</Menu.Item>
        </>
      )}
    </>
  );
}
