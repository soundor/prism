import { testParameters, testState } from '@soundor/testing-library';
import {
  act,
  publishStream,
  render,
  screen,
  userEvent,
  within,
} from '@soundor/testing-library/react';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { expect, test } from 'vitest';

import { App } from '../../app/app';
import { setTheme } from '../../app/theme';
import { audition, endAudition } from '../../presets/audition';
import { copyCompare, switchCompare } from '../../presets/compare';
import { loadPreset } from '../../presets/library';
import { captureSetup } from '../../presets/setup';

const toggle = () => screen.getByRole('togglebutton', { name: 'Auto Gain' });
const reading = () => screen.getByLabelText(/^Auto Gain compensation: /);
const vocalPresence = { source: 'factory', id: 'vocal-presence' } as const;

test('is a parameter hosts can automate, off by default', () => {
  expect(parameters.autoGain.info).toMatchObject({ label: 'Auto Gain', access: 'automatable' });
  expect(parameters.autoGain.get()).toBe(false);
});

test.each(['dark', 'light'] as const)(
  'the toggle sets the parameter, in the %s theme',
  async (theme) => {
    setTheme(theme);
    const user = userEvent.setup();
    await render(<App />);
    expect(within(toggle()).getByText('AUTO')).toBeTruthy();
    expect(toggle()).not.toBeChecked();
    await user.click(toggle());
    expect(parameters.autoGain.get()).toBe(true);
    expect(toggle()).toBeChecked();
    await user.click(toggle());
    expect(parameters.autoGain.get()).toBe(false);
  },
);

test('the keyboard reaches the toggle after the output gain, and presses it', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => screen.getByRole('adjustable', { name: 'Output gain' }).focus());
  await user.keyboard('{Tab}');
  expect(toggle()).toHaveFocus();
  await user.keyboard(' ');
  expect(parameters.autoGain.get()).toBe(true);
});

test('the host’s automation moves the toggle, and is no edit to undo', async () => {
  await render(<App />);
  await act(() => testParameters.set('autoGain', true));
  expect(toggle()).toBeChecked();
  expect(history.canUndo()).toBe(false);
  await act(() => testParameters.set('autoGain', false));
  expect(toggle()).not.toBeChecked();
});

test('shows the gain the processor applies, and none while off', async () => {
  await render(<App />);
  await act(() => publishStream('compensation', 0));
  expect(reading().text).toBe('— dB');
  expect(screen.getByLabelText('Auto Gain compensation: off')).toBeTruthy();

  await act(() => parameters.autoGain.set(true));
  expect(reading().text).toBe('0.0 dB');
  for (const [decibels, text] of [
    [-2.42, '−2.4 dB'],
    [3.06, '+3.1 dB'],
    [-0.04, '0.0 dB'],
    [-48, '−48.0 dB'],
  ] as const) {
    await act(() => publishStream('compensation', decibels));
    expect(reading().text).toBe(text);
  }
});

test('leaves the output gain as it is set', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => parameters.outputGain.set(-3));
  await user.click(toggle());
  await act(() => publishStream('compensation', -6));
  const output = screen.getByRole('adjustable', { name: 'Output gain' });
  expect(output).toHaveValueText('-3.0 dB');
  await act(() => output.focus());
  await user.keyboard('{ArrowUp}');
  expect(parameters.outputGain.get()).toBeGreaterThan(-3);
  expect(parameters.autoGain.get()).toBe(true);
});

test('undo and redo cover the toggle', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(toggle());
  await act(() => history.undo());
  expect(toggle()).not.toBeChecked();
  await act(() => history.redo());
  expect(toggle()).toBeChecked();
});

test('A and B each keep their own', () => {
  parameters.autoGain.set(true);
  switchCompare('b');
  expect(parameters.autoGain.get()).toBe(false);
  switchCompare('a');
  expect(parameters.autoGain.get()).toBe(true);
  copyCompare();
  switchCompare('b');
  expect(parameters.autoGain.get()).toBe(true);
});

test('presets hold it, and ones without it turn it off', async () => {
  parameters.autoGain.set(true);
  const ref = await presets.save({ name: 'Matched' });
  expect(presets.getSnapshot().modified).toBe(false);
  parameters.autoGain.set(false);
  expect(presets.getSnapshot().modified).toBe(true);
  presets.load(ref);
  expect(parameters.autoGain.get()).toBe(true);

  loadPreset({ ref: vocalPresence, name: 'Vocal Presence', metadata: {} });
  expect(parameters.autoGain.get()).toBe(false);
  expect(presets.getSnapshot().modified).toBe(false);

  // A file as Prism wrote it before Auto Gain.
  const file = JSON.parse(presets.export(ref).text) as { parameters: Record<string, unknown> };
  delete file.parameters['autoGain'];
  const old = await presets.import(JSON.stringify({ ...file, name: 'Old' }));
  parameters.autoGain.set(true);
  presets.load(old);
  expect(parameters.autoGain.get()).toBe(false);
});

test('an audition plays the preset’s own, then puts back yours', () => {
  parameters.autoGain.set(true);
  audition(vocalPresence);
  expect(parameters.autoGain.get()).toBe(false);
  endAudition();
  expect(parameters.autoGain.get()).toBe(true);
});

test('a project saved during an audition by an earlier release comes back with it off', () => {
  const { autoGain: _, ...setup } = captureSetup();
  testState.restore({
    version: 1,
    parameters: { band1Active: true },
    state: { audition: { setup, soloBand: 0 } },
  });
  expect(state.audition.get()?.setup.autoGain).toBe(false);
  endAudition();
  expect(parameters.autoGain.get()).toBe(false);
});
