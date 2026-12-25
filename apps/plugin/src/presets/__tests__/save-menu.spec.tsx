import {
  act,
  render,
  screen,
  testPresets,
  userEvent,
  waitFor,
} from '@soundor/testing-library/react';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { expect, test } from 'vitest';

import { App } from '../../app/app';
import { selectedSlots, selectOnly } from '../../bands/selection';
import { switchCompare } from '../compare';
import { revertPreset } from '../library';

const button = (name: string) => screen.getByRole('button', { name });
const item = (name: string) => screen.getByRole('menuitem', { name });

async function openSaveAs(user: ReturnType<typeof userEvent.setup>) {
  await user.click(button('Save preset'));
  await user.click(item('Save as new preset…'));
}

test('saves an edited factory preset as a new one, then saves over that', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(button('Next preset'));
  await act(() => parameters.inputGain.set(3));

  await user.click(button('Save preset'));
  expect(screen.getByText('Factory presets are read-only')).toBeTruthy();
  await user.click(item('Save as new preset…'));
  await user.keyboard('{Enter}');
  await waitFor(() => expect(button('Preset: Vocal Presence copy, user')).toBeTruthy());
  expect(screen.queryByText('Save as new preset')).toBeNull();

  await act(() => parameters.inputGain.set(-6));
  expect(button('Preset: Vocal Presence copy, user, modified')).toBeTruthy();
  await user.click(button('Save preset'));
  await user.click(item('Save'));
  await waitFor(() => expect(button('Preset: Vocal Presence copy, user')).toBeTruthy());

  await user.click(button('Next preset'));
  await user.click(button('Previous preset'));
  expect(parameters.inputGain.get()).toBe(-6);
});

test('asks before replacing a user preset of the same name', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(async () => {
    await presets.save({ name: 'Untitled' });
    presets.load({ source: 'factory', id: 'init' });
    parameters.outputGain.set(4);
  });
  await openSaveAs(user);
  await user.keyboard('untitled');
  await user.click(button('Replace…'));
  await user.click(button('Replace'));
  await waitFor(() => expect(button('Preset: Untitled, user')).toBeTruthy());
  expect(Object.keys(testPresets.files())).toEqual(['Untitled']);
  await act(() => parameters.outputGain.set(0));
  expect(button('Preset: Untitled, user, modified')).toBeTruthy();
});

test('Escape closes the dialog without saving, and keeps the band selection', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(() => {
    parameters.band1Active.set(true);
    selectOnly(1);
  });
  await openSaveAs(user);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByText('Save as new preset')).toBeNull());
  expect(selectedSlots()).toEqual([1]);
  expect(testPresets.files()).toEqual({});
});

test('a preset holds the side it was saved from, not A/B; reverting keeps the other side', async () => {
  parameters.inputGain.set(5);
  switchCompare('b');
  parameters.inputGain.set(2);
  await presets.save({ name: 'From B' });
  expect(JSON.stringify(testPresets.files())).not.toContain('compare');
  parameters.inputGain.set(8);
  revertPreset();
  expect(parameters.inputGain.get()).toBe(2);
  expect(state.compareSide.get()).toBe('b');
  expect(state.compareOther.get()?.parameters.inputGain).toBe(5);
});
