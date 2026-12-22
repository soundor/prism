import { Menu } from '@soundor/components';
import type { Preset } from 'soundor:presets';

export type PresetAction = 'load' | 'rename' | 'duplicate' | 'overwrite' | 'delete';

/** How the preset relates to the one loaded. */
export type LoadState = 'other' | 'loaded' | 'edited';

export const loadLabels: Record<LoadState, string> = {
  other: 'Load',
  loaded: 'Loaded',
  edited: 'Revert to saved',
};

/** A preset's menu: from its row, and from the button under its details. */
export function PresetActions({
  preset,
  loadState,
  onAction,
}: {
  preset: Preset;
  loadState: LoadState;
  onAction: (action: PresetAction, preset: Preset) => void;
}) {
  const user = preset.ref.source === 'user';
  const run = (action: PresetAction) => () => onAction(action, preset);
  return (
    <>
      <Menu.Item disabled={loadState === 'loaded'} onPress={run('load')}>
        {loadLabels[loadState]}
      </Menu.Item>
      <Menu.Divider />
      {user && <Menu.Item onPress={run('rename')}>Rename…</Menu.Item>}
      <Menu.Item onPress={run('duplicate')}>Duplicate</Menu.Item>
      {user ? (
        <>
          <Menu.Item onPress={run('overwrite')}>Overwrite with current settings…</Menu.Item>
          <Menu.Divider />
          <Menu.Item onPress={run('delete')}>Delete…</Menu.Item>
        </>
      ) : (
        <Menu.Item disabled>Factory presets are read-only</Menu.Item>
      )}
    </>
  );
}
