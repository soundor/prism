import { testParameters, testView } from '@soundor/testing-library';
import { act, render, screen, userEvent } from '@soundor/testing-library/react';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { afterEach, expect, test, vi } from 'vitest';

import { App } from '../app';
import { getSelection, setSelection } from '../../bands/selection';
import { browserOpen } from '../../presets/browser/open';

// The simulated runtime has one window. To it, an audition started while its
// own preset browser is closed is one from another window.

const start = (id: string) => act(() => presets.audition.start({ source: 'factory', id }));
const stop = () => screen.queryByRole('button', { name: /^Stop auditioning/ });

afterEach(() => {
  vi.useRealTimers();
  presets.audition.stop();
  browserOpen.set(false);
  setSelection([]);
});

test('an audition from another window shows by name, and Stop ends it', async () => {
  const user = userEvent.setup();
  await render(<App />);
  expect(stop()).toBeNull();
  await start('vocal-presence');
  expect(screen.getByText('AUDITION')).toBeTruthy();
  expect(screen.getByLabelText('Auditioning Vocal Presence')).toBeTruthy();
  await start('kick-tighten');
  expect(screen.getByLabelText('Auditioning Kick Tighten')).toBeTruthy();

  await user.click(stop()!);
  expect(presets.audition.get()).toBeNull();
  expect(stop()).toBeNull();
  expect(screen.getByLabelText('Equalizer graph')).toHaveFocus();
});

test('the window with the browser open has no badge', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(screen.getByRole('button', { name: 'Open preset browser' }));
  await start('vocal-presence');
  expect(screen.queryByText('AUDITION')).toBeNull();
});

test('it replaces solo and delta, which it pauses, and gives way to bypass', async () => {
  await render(<App />);
  await act(() => {
    parameters.band1Active.set(true);
    state.soloBand.set(1);
    state.deltaListening.set(true);
  });
  expect(screen.getByText('DELTA · BAND 1')).toBeTruthy();
  await start('vocal-presence');
  expect(screen.getByText('AUDITION')).toBeTruthy();
  expect(screen.queryByText('DELTA · BAND 1')).toBeNull();

  await act(() => testParameters.set('bypass', true));
  expect(screen.getByText('BYPASSED')).toBeTruthy();
  expect(stop()).toBeNull();
  await act(() => testParameters.set('bypass', false));
  expect(stop()).toBeTruthy();
  await act(() => presets.audition.stop());
  expect(screen.getByText('DELTA · BAND 1')).toBeTruthy();
});

test('Escape stops it first, and clears the band selection after', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => {
    parameters.band1Active.set(true);
    setSelection([1]);
  });
  await act(() => screen.getByLabelText('Equalizer graph').focus());
  await start('vocal-presence');
  await user.keyboard('{Escape}');
  expect(presets.audition.get()).toBeNull();
  expect(getSelection()).toHaveLength(1);
  await user.keyboard('{Escape}');
  expect(getSelection()).toHaveLength(0);

  await start('vocal-presence');
  await act(() => stop()!.focus());
  await user.keyboard('{Escape}');
  expect(presets.audition.get()).toBeNull();
  expect(screen.getByLabelText('Equalizer graph')).toHaveFocus();
});

test('a screen reader hears the preset settled on, then that it ended', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await render(<App />);
  const said = () => testView.announcements().map(({ message }) => message);
  await start('vocal-presence');
  await act(() => vi.advanceTimersByTime(300));
  await start('kick-tighten');
  await act(() => vi.advanceTimersByTime(300));
  expect(said()).toEqual([]);
  await act(() => vi.advanceTimersByTime(300));
  expect(said()).toEqual(['Auditioning Kick Tighten in the preset browser']);
  await act(() => presets.audition.stop());
  expect(said()).toEqual([
    'Auditioning Kick Tighten in the preset browser',
    'Playing your settings',
  ]);
});
