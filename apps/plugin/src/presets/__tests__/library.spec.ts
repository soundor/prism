import { testState } from '@soundor/testing-library';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { expect, test } from 'vitest';

import { copyCompare, switchCompare } from '../compare';
import { loadPreset } from '../library';

test('loading a factory preset preserves the view and bypass, resets A/B, and undoes as one edit', () => {
  state.displayRange.set('db24');
  state.analyzerMode.set('off');
  state.showKeyboard.set(true);
  parameters.inputGain.set(3);
  switchCompare('b');
  parameters.outputGain.set(-4);
  parameters.band1Active.set(true);
  state.soloBand.set(1);
  parameters.bypass.set(true);

  loadPreset({
    ref: { source: 'factory', id: 'vocal-presence' },
    name: 'Vocal Presence',
    metadata: {},
  });
  expect(state.displayRange.get()).toBe('db24');
  expect(state.analyzerMode.get()).toBe('off');
  expect(state.showKeyboard.get()).toBe(true);
  expect(state.compareSide.get()).toBe('a');
  expect(state.compareOther.get()).toBeNull();
  expect(state.soloBand.get()).toBe(0);
  expect(parameters.band1Frequency.get()).toBe(85);
  expect(parameters.outputGain.get()).toBe(0);
  expect(parameters.bypass.get()).toBe(true);
  expect(history.undoLabel()).toBe('Load Vocal Presence');

  history.undo();
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'init' });
  expect(state.compareSide.get()).toBe('b');
  expect(state.compareOther.get()?.parameters.inputGain).toBe(3);
  // Solo is no part of the undo history.
  expect(state.soloBand.get()).toBe(0);
  expect(parameters.outputGain.get()).toBe(-4);

  history.redo();
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'vocal-presence' });
  expect(state.displayRange.get()).toBe('db24');
  expect(state.compareOther.get()).toBeNull();
  expect(state.soloBand.get()).toBe(0);
});

test('switching A/B clears solo instead of storing it with the other setup', () => {
  parameters.band1Active.set(true);
  state.soloBand.set(1);
  switchCompare('b');
  expect(state.soloBand.get()).toBe(0);
  expect(state.compareOther.get()?.parameters.band1Active).toBe(true);
  expect(state.compareOther.get()?.state).not.toHaveProperty('soloBand');

  switchCompare('a');
  expect(parameters.band1Active.get()).toBe(true);
  expect(state.soloBand.get()).toBe(0);
});

test('A/B preserves separate preset identities through switching and undo/redo', async () => {
  const factory = { source: 'factory', id: 'vocal-presence' } as const;
  presets.load(factory);
  parameters.inputGain.set(3);
  switchCompare('b');
  expect(presets.getSnapshot()).toMatchObject({ name: 'Init', modified: false });
  expect(parameters.inputGain.get()).toBe(0);
  parameters.outputGain.set(-4);
  const user = await presets.save({ name: 'Side B' });

  switchCompare('a');
  expect(history.undoLabel()).toBe('Switch to A');
  expect(presets.getSnapshot()).toMatchObject({
    selected: factory,
    name: 'Vocal Presence',
    modified: true,
  });
  expect(parameters.inputGain.get()).toBe(3);
  history.undo();
  expect(state.compareSide.get()).toBe('b');
  expect(presets.getSnapshot()).toMatchObject({ selected: user, name: 'Side B', modified: false });
  expect(parameters.outputGain.get()).toBe(-4);
  history.redo();
  expect(state.compareSide.get()).toBe('a');
  expect(presets.getSnapshot().selected).toEqual(factory);

  await presets.delete(user);
  switchCompare('b');
  expect(presets.getSnapshot()).toMatchObject({ selected: user, name: 'Side B', missing: true });
  expect(parameters.outputGain.get()).toBe(-4);
});

test('copy is undoable without changing playback, side, or solo', () => {
  parameters.inputGain.set(3);
  parameters.band1Active.set(true);
  state.soloBand.set(1);
  copyCompare();
  expect(state.compareOther.get()?.parameters.inputGain).toBe(3);
  expect(parameters.inputGain.get()).toBe(3);
  expect(state.compareSide.get()).toBe('a');
  expect(state.soloBand.get()).toBe(1);
  expect(history.undoLabel()).toBe('Copy A to B');
  history.undo();
  expect(state.compareOther.get()).toBeNull();
  history.redo();
  expect(state.compareOther.get()?.parameters.inputGain).toBe(3);
  expect(state.soloBand.get()).toBe(1);
});

test('applying a comparison ends audition and captures the committed side', () => {
  parameters.inputGain.set(3);
  presets.audition.start({ source: 'factory', id: 'vocal-presence' });
  switchCompare('b');
  expect(presets.audition.get()).toBeNull();
  expect(state.compareOther.get()?.parameters.inputGain).toBe(3);
});

test('the simulated runtime restores a current project with native comparison state', () => {
  parameters.inputGain.set(3);
  const other = presets.capture();
  presets.audition.start({ source: 'factory', id: 'vocal-presence' });
  const report = testState.restore({
    version: 1,
    schema: 2,
    parameters: { band1Active: true, band1Frequency: 240 },
    state: { compareSide: 'b', compareOther: other, displayRange: 'db24', showKeyboard: true },
  });

  expect(report).toMatchObject({ savedVersion: 2, currentVersion: 2, ignored: [] });
  expect(presets.audition.get()).toBeNull();
  expect(parameters.band1Active.get()).toBe(true);
  expect(parameters.band1Frequency.get()).toBe(240);
  expect(state.compareSide.get()).toBe('b');
  expect(state.compareOther.get()).toEqual(other);
  expect(state.displayRange.get()).toBe('db24');
  expect(state.showKeyboard.get()).toBe(true);
  switchCompare('a');
  expect(parameters.inputGain.get()).toBe(3);
});

test('a preset file has the .prism extension', () => {
  const { fileName } = presets.export({ source: 'factory', id: 'vocal-presence' });
  expect(fileName).toBe('Vocal Presence.prism');
});

test('factory presets recall dynamics and Auto Gain without carrying them into the next preset', () => {
  presets.load({ source: 'factory', id: 'drum-bus-punch' });
  expect(parameters.autoGain.get()).toBe(true);
  expect(parameters.band1Dynamic.get()).toBe(true);
  expect(parameters.band1Gain.get()).toBe(2.5);
  expect(parameters.band1Range.get()).toBe(-3);
  expect(parameters.band1Attack.get()).toBe(35);

  presets.load({ source: 'factory', id: 'snare-crack' });
  expect(parameters.autoGain.get()).toBe(false);
  expect(parameters.band1Dynamic.get()).toBe(false);
  expect(parameters.band3Dynamic.get()).toBe(true);
  expect(parameters.band3Range.get()).toBe(3);

  presets.load({ source: 'factory', id: 'init' });
  expect(parameters.band3Active.get()).toBe(false);
  expect(parameters.band3Dynamic.get()).toBe(false);
});
