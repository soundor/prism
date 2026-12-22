import { usePresetSelection } from '@soundor/react';
import { useSyncExternalStore } from 'react';
import { history } from 'soundor:history';
import { presets, type Preset, type PresetRef } from 'soundor:presets';
import { state } from 'soundor:state';

import { clearSelection } from '../bands/selection';

export function loadPreset(preset: Preset) {
  history.transaction(`Load ${preset.name}`, () => {
    presets.load(preset.ref);
    state.soloBand.set(0);
    // Presets don't carry A/B: a preset starts on A, with B at its defaults.
    state.compareSide.set('a');
    state.compareOther.set(null);
  });
  clearSelection();
}

/** Puts the selected preset's own values back, leaving the other A/B side alone. */
export function revertPreset() {
  const { selected, name } = presets.getSnapshot();
  if (!selected) return;
  history.transaction(`Revert ${name}`, () => {
    presets.load(selected);
    state.soloBand.set(0);
  });
  clearSelection();
}

export const samePreset = (a: PresetRef, b: PresetRef | null) =>
  a.source === b?.source && a.id === b.id;

interface PresetList {
  factory: readonly Preset[];
  user: readonly Preset[];
}

let cache: { all: readonly Preset[]; list: PresetList } | null = null;

/** The factory presets in the config's order, and the user's by name. */
function presetList(): PresetList {
  const all = presets.list();
  if (cache?.all !== all) {
    const from = (source: PresetRef['source']) => all.filter((p) => p.ref.source === source);
    cache = {
      all,
      list: {
        factory: from('factory'),
        user: from('user').sort((a, b) => a.name.localeCompare(b.name)),
      },
    };
  }
  return cache.list;
}

const subscribe = (listener: () => void) => presets.subscribe(listener);

export const usePresetList = () => useSyncExternalStore(subscribe, presetList);

/**
 * Loads the preset after or before the selected one, in the menu's order and
 * around its ends. With none selected, it starts from the end it steps from.
 */
export function stepPreset(delta: -1 | 1) {
  const { factory, user } = presetList();
  const all = [...factory, ...user];
  const { selected } = presets.getSnapshot();
  const index = all.findIndex((preset) => samePreset(preset.ref, selected));
  const from = index < 0 && delta < 0 ? 0 : index;
  const preset = all[(from + delta + all.length) % all.length];
  if (preset) loadPreset(preset);
}

/** The selected preset, and whether its bands or gains were changed since. */
export function useSelectedPreset() {
  const { selected: ref, name, modified, missing } = usePresetSelection(presets);
  return {
    ref,
    /** Null when there is no such preset to load again. */
    source: ref && !missing ? ref.source : null,
    name: name ?? 'Untitled',
    modified,
  };
}

export const errorMessage = (reason: unknown) =>
  reason instanceof Error ? reason.message : String(reason);
