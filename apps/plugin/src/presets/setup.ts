import { parameters } from 'soundor:parameters';
import { presets, type PresetRef } from 'soundor:presets';
import type { CompareSnapshot } from 'soundor:state';

import { bandParameter } from '../bands/band-parameters';
import {
  bandFields,
  bandParameterId,
  bandSlots,
  defaultBand,
  type BandSettings,
} from '../bands/catalog';
import { readSlot } from '../bands/use-bands';

/** What a preset, or one side of A/B, holds: every band slot, the two gains and Auto Gain. */
export interface Setup {
  /** By slot, from slot 1; a slot left out has the default band. */
  bands: readonly BandSettings[];
  inputGain: number;
  outputGain: number;
  autoGain: boolean;
}

export const defaultSetup: Setup = {
  bands: [],
  inputGain: 0,
  outputGain: 0,
  autoGain: false,
};

/** The current settings, as the state stores them: with a `solo` that is no longer read. */
export function captureSetup(): CompareSnapshot {
  return {
    bands: bandSlots.map((slot) => {
      const { slot: _, ...settings } = readSlot(slot);
      return { ...settings, solo: false };
    }),
    inputGain: parameters.inputGain.get(),
    outputGain: parameters.outputGain.get(),
    autoGain: parameters.autoGain.get(),
  };
}

/** Sets what differs, so that the host hears of nothing else. */
export function applySetup(setup: Setup) {
  for (const [i, slot] of bandSlots.entries()) {
    const settings = setup.bands[i] ?? defaultBand;
    for (const field of bandFields) {
      const parameter = bandParameter(slot, field);
      if (parameter.get() !== settings[field]) parameter.set(settings[field]);
    }
  }
  for (const gain of ['inputGain', 'outputGain'] as const)
    if (parameters[gain].get() !== setup[gain]) parameters[gain].set(setup[gain]);
  if (parameters.autoGain.get() !== setup.autoGain) parameters.autoGain.set(setup.autoGain);
}

/** A preset's own values, read without loading it. */
export function presetSetup(ref: PresetRef): Setup {
  const file = JSON.parse(presets.export(ref).text) as { parameters?: Record<string, unknown> };
  const values = file.parameters ?? {};
  const gain = (value: unknown) => (typeof value === 'number' ? value : 0);
  return {
    bands: bandSlots.map((slot) => {
      const saved = bandFields.flatMap((field) => {
        const value = values[bandParameterId(slot, field)];
        return value === undefined ? [] : [[field, value] as const];
      });
      return { ...defaultBand, ...Object.fromEntries(saved) };
    }),
    inputGain: gain(values['inputGain']),
    outputGain: gain(values['outputGain']),
    // A preset saved before Auto Gain has none, and plays with it off.
    autoGain: values['autoGain'] === true,
  };
}
