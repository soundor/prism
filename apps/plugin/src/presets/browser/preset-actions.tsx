import { Menu } from '@soundor/components';
import { ThemeProvider, useTheme } from '@soundor/components/theme';
import { useMemo } from 'react';
import type { Preset } from 'soundor:presets';

import { setFavorite } from '../favorites';
import { exportLabel } from '../files';

export type PresetAction = 'load' | 'rename' | 'duplicate' | 'overwrite' | 'export' | 'delete';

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
  favorite,
  onAction,
}: {
  preset: Preset;
  loadState: LoadState;
  favorite: boolean;
  onAction: (action: PresetAction, preset: Preset) => void;
}) {
  const user = preset.ref.source === 'user';
  const run = (action: PresetAction) => () => onAction(action, preset);
  return (
    <>
      <Menu.Label>{user ? 'User preset' : 'Factory preset'}</Menu.Label>
      <Menu.Item disabled={loadState === 'loaded'} onPress={run('load')}>
        {loadLabels[loadState]}
      </Menu.Item>
      <Menu.Item onPress={() => setFavorite(preset.ref, !favorite)}>
        {favorite ? 'Remove from favorites' : 'Add to favorites'}
      </Menu.Item>
      <Menu.Divider />
      {user && <Menu.Item onPress={run('rename')}>Rename…</Menu.Item>}
      <Menu.Item onPress={run('duplicate')}>Duplicate</Menu.Item>
      {user && <Menu.Item onPress={run('overwrite')}>Overwrite with current settings…</Menu.Item>}
      <Menu.Item onPress={run('export')}>{exportLabel}</Menu.Item>
      <Menu.Divider />
      {user ? (
        <DeleteItem onPress={run('delete')} />
      ) : (
        <Menu.Item disabled>Factory presets are read-only</Menu.Item>
      )}
    </>
  );
}

/** In the danger colour, which a menu item takes from the theme's text. */
function DeleteItem({ onPress }: { onPress: () => void }) {
  const { danger } = useTheme().color;
  const theme = useMemo(() => ({ color: { text: danger } }), [danger]);
  return (
    <ThemeProvider theme={theme}>
      <Menu.Item onPress={onPress}>Delete…</Menu.Item>
    </ThemeProvider>
  );
}
