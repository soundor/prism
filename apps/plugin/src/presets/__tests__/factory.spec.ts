import { testState } from '@soundor/testing-library';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { expect, test } from 'vitest';

import { switchCompare } from '../compare';
import { loadFactoryPreset } from '../factory';

test('loading a factory preset preserves the view and bypass, resets A/B, and undoes as one edit', () => {
  state.displayRange.set('db24');
  state.analyzerMode.set('off');
  state.showKeyboard.set(true);
  parameters.inputGain.set(3);
  switchCompare('b');
  parameters.outputGain.set(-4);
  parameters.bypass.set(true);

  loadFactoryPreset({
    ref: { source: 'factory', id: 'vocal-presence' },
    name: 'Vocal Presence',
    metadata: {},
  });
  expect(state.displayRange.get()).toBe('db24');
  expect(state.analyzerMode.get()).toBe('off');
  expect(state.showKeyboard.get()).toBe(true);
  expect(state.compareSide.get()).toBe('a');
  expect(state.compareOther.get()).toBeNull();
  expect(parameters.band1Frequency.get()).toBe(85);
  expect(parameters.outputGain.get()).toBe(0);
  expect(parameters.bypass.get()).toBe(true);
  expect(history.undoLabel()).toBe('Load Vocal Presence');

  history.undo();
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'init' });
  expect(state.compareSide.get()).toBe('b');
  expect(state.compareOther.get()?.inputGain).toBe(3);
  expect(parameters.outputGain.get()).toBe(-4);

  history.redo();
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'vocal-presence' });
  expect(state.displayRange.get()).toBe('db24');
  expect(state.compareOther.get()).toBeNull();
});

test('a project saved before schema versions restores its EQ, A/B and view settings', () => {
  const other = { bands: [], inputGain: -3, outputGain: 2 };
  const report = testState.restore({
    version: 1,
    parameters: { band1Active: true, band1Frequency: 240 },
    state: { compareSide: 'b', compareOther: other, displayRange: 'db24', showKeyboard: true },
  });

  expect(report).toMatchObject({ savedVersion: 1, currentVersion: 1, ignored: [] });
  expect(parameters.band1Active.get()).toBe(true);
  expect(parameters.band1Frequency.get()).toBe(240);
  expect(state.compareSide.get()).toBe('b');
  expect(state.compareOther.get()).toEqual(other);
  expect(state.displayRange.get()).toBe('db24');
  expect(state.showKeyboard.get()).toBe(true);
});
