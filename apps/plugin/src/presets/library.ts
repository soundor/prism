import { useParameter, usePresetSelection } from '@soundor/react';
import { useCallback, useSyncExternalStore } from 'react';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets, type Preset, type PresetRef } from 'soundor:presets';
import { state } from 'soundor:state';

import { factoryPresets } from '../../factory-presets';
import { bandFields, defaultBand, MAX_BANDS, type Band, type BandSettings } from '../bands/catalog';
import { clearSelection } from '../bands/selection';
import { allBandsSource } from '../bands/use-bands';
import { useSelector } from '../utils/store';

export function loadPreset(preset: Preset) {
  history.transaction(`Load ${preset.name}`, () => {
    presets.load(preset.ref);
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

type FactoryPreset = (typeof factoryPresets)[number];
const expected = new Map<FactoryPreset, readonly BandSettings[]>();

/** Each slot as the preset sets it, numbers rounded as the parameters store them. */
function expectedBands(factory: FactoryPreset): readonly BandSettings[] {
  let bands = expected.get(factory);
  if (!bands) {
    bands = Array.from({ length: MAX_BANDS }, (_, i) => {
      const spec = factory.bands[i];
      const band = spec ? { ...defaultBand, ...spec, active: true } : defaultBand;
      return Object.fromEntries(
        bandFields.map((field) => {
          const value = band[field];
          return [field, typeof value === 'number' ? Math.fround(value) : value];
        }),
      ) as unknown as BandSettings;
    });
    expected.set(factory, bands);
  }
  return bands;
}

/**
 * The selected preset, and whether it was changed since. It renders when that
 * changes, not at every edit.
 */
export function useSelectedPreset() {
  const selection = usePresetSelection(presets);
  const { selected: ref, missing } = selection;
  const inputGain = useParameter(parameters.inputGain);
  const outputGain = useParameter(parameters.outputGain);
  const factory =
    ref?.source === 'factory' ? factoryPresets.find((preset) => preset.id === ref.id) : undefined;
  // Compare only EQ and I/O gain values. Soundor also compares the saved A/B slots.
  const bandsChanged = useSelector(
    allBandsSource,
    useCallback(
      (bands: readonly Band[]) =>
        !!factory &&
        bands.some((band, i) => {
          const expected = expectedBands(factory)[i]!;
          return bandFields.some((field) => band[field] !== expected[field]);
        }),
      [factory],
    ),
  );
  return {
    ref,
    /** Null when there is no such preset to load again. */
    source: ref && !missing ? ref.source : null,
    name: selection.name ?? 'Untitled',
    // A user preset's values are only Soundor's to compare.
    modified: factory
      ? inputGain !== 0 || outputGain !== 0 || bandsChanged
      : !!ref && !missing && selection.modified,
  };
}
