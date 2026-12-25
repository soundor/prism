import { darkTheme, lightTheme } from '@soundor/components/theme';
import { testParameters, testState } from '@soundor/testing-library';
import { act, render, screen, userEvent } from '@soundor/testing-library/react';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { expect, test } from 'vitest';

import { App } from '../app';
import { setTheme } from '../theme';
import { toggleSolo } from '../../bands/edit';
import { copyCompare, switchCompare } from '../../presets/compare';
import { loadPreset, revertPreset } from '../../presets/library';

const toggle = () => screen.getByRole('togglebutton', { name: 'Delta Listening' });
const badge = () => screen.queryByText('DELTA LISTENING');
const vocalPresence = {
  ref: { source: 'factory', id: 'vocal-presence' },
  name: 'Vocal Presence',
  metadata: {},
} as const;

/** Moves the pointer off the toggle, whose edge otherwise shows the hover. */
const leave = (user: ReturnType<typeof userEvent.setup>) =>
  user.pointer({ target: screen.getByLabelText('Equalizer graph') });

/** The toggle, the graph and the state the processor reads all agree. */
function expectDelta(on: boolean) {
  expect(state.deltaListening.get()).toBe(on);
  if (on) expect(toggle()).toBeChecked();
  else expect(toggle()).not.toBeChecked();
  expect(badge() !== null).toBe(on);
}

test.each([
  ['dark', darkTheme],
  ['light', lightTheme],
] as const)(
  'the toggle turns it on, plainly to be seen, and off, in the %s theme',
  async (name, theme) => {
    setTheme(name);
    const user = userEvent.setup();
    await render(<App />);
    expectDelta(false);
    await user.click(toggle());
    await leave(user);
    expectDelta(true);
    expect(badge()!.style.color).toBe(theme.color.displayWarning);
    expect(toggle().style.borderColor).toBe(theme.color.displayWarning);
    // The post trace is of the output, which is now the delta.
    expect(screen.queryByText('Post EQ')).toBeNull();
    expect(screen.getByText('Delta')).toBeTruthy();
    await user.click(toggle());
    expectDelta(false);
    expect(screen.getByText('Post EQ')).toBeTruthy();
  },
);

test('a tooltip says what it does', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await user.pointer({ target: toggle() });
  expect(await screen.findByText('Hear what the EQ changes.')).toBeTruthy();
});

test('the keyboard reaches it right before bypass, and presses it', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => toggle().focus());
  await user.keyboard(' ');
  expectDelta(true);
  await user.keyboard('{Enter}');
  expectDelta(false);
  await user.keyboard('{Tab}');
  expect(screen.getByRole('togglebutton', { name: 'Global bypass' })).toHaveFocus();
});

test('while bypassed, by hand or by the host, it stays lit and says it is paused', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(toggle());
  await leave(user);
  const lit = toggle().style.borderColor;

  await act(() => testParameters.set('bypass', true));
  expect(badge()).toBeNull();
  expect(screen.getByText('BYPASSED')).toBeTruthy();
  expect(toggle()).toBeChecked();
  expect(toggle().style.borderColor).toBe(lit);
  expect(toggle().accessibility.hint).toBe('Delta Listening is paused while Prism is bypassed.');

  await act(() => testParameters.set('bypass', false));
  expectDelta(true);
  expect(toggle().style.borderColor).toBe(lit);
  // Delta never moves the bypass.
  await user.click(toggle());
  expect(parameters.bypass.get()).toBe(false);
});

test('with a solo it is that band’s, and either goes on when the other ends', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => parameters.band1Active.set(true));
  await act(() => toggleSolo(1));
  expect(screen.getByText('SOLO · BAND 1')).toBeTruthy();
  await user.click(toggle());
  expect(state.soloBand.get()).toBe(1);
  expect(toggle()).toBeChecked();
  expect(screen.getByText('DELTA · BAND 1')).toBeTruthy();
  expect(screen.queryByText('SOLO · BAND 1')).toBeNull();

  await act(() => toggleSolo(1));
  expectDelta(true);
  await act(() => toggleSolo(1));
  await user.click(toggle());
  expect(state.soloBand.get()).toBe(1);
  expect(screen.getByText('SOLO · BAND 1')).toBeTruthy();
});

test('is no parameter, no edit to undo, and in nothing that is saved', async () => {
  await render(<App />);
  await act(() => {
    parameters.band1Active.set(true);
    parameters.autoGain.set(true);
    parameters.inputGain.set(3, { history: { label: 'Input gain' } });
    history.undo();
  });
  const before = presets.capture();
  const { modified } = presets.getSnapshot();
  await act(() => state.deltaListening.set(true));
  expect(presets.capture()).toEqual(before);
  expect(presets.getSnapshot().modified).toBe(modified);
  expect(history.canUndo()).toBe(false);
  expect(history.canRedo()).toBe(true);
  expect(parameters.autoGain.get()).toBe(true);
  expect(Object.keys(parameters).filter((id) => /delta/i.test(id))).toEqual([]);
});

test('a preset loaded or reverted, and A/B switched, end it', async () => {
  await render(<App />);
  const endings: [string, () => void][] = [
    ['load', () => loadPreset(vocalPresence)],
    ['revert', revertPreset],
    ['switch', () => switchCompare('b')],
  ];
  for (const [what, end] of endings) {
    await act(() => state.deltaListening.set(true));
    expect(state.deltaListening.get(), what).toBe(true);
    await act(end);
    expectDelta(false);
  }
  expect(state.compareOther.get()?.state).not.toHaveProperty('deltaListening');
});

test('copying A to B and opening the preset browser leave it on', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => state.deltaListening.set(true));
  await act(copyCompare);
  expectDelta(true);
  await user.click(screen.getByRole('button', { name: 'Open preset browser' }));
  expect(state.deltaListening.get()).toBe(true);
  await user.click(screen.getByLabelText('Close preset browser'));
  expectDelta(true);
});

test('an audition leaves the choice in place, for the runtime to pause and resume', async () => {
  await render(<App />);
  await act(() => state.deltaListening.set(true));
  await act(() => presets.audition.start(vocalPresence.ref));
  await act(() => presets.audition.stop());
  expectDelta(true);
});

test('undoing a preset load leaves it off', async () => {
  await render(<App />);
  await act(() => state.deltaListening.set(true));
  await act(() => loadPreset(vocalPresence));
  await act(() => history.undo());
  expectDelta(false);
});

test('a restored project ends it', async () => {
  await render(<App />);
  await act(() => state.deltaListening.set(true));
  await act(() => testState.restore({ version: 1, parameters: {}, state: {} }));
  expectDelta(false);
});
