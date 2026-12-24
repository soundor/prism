import { act, render, screen, userEvent, waitFor, within } from '@soundor/testing-library/react';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { storage } from 'soundor:storage';
import { afterEach, expect, test } from 'vitest';

import { App } from '../../../app/app';
import { audition, recoverAudition } from '../../audition';
import { loadFavorites } from '../../favorites';
import { browserOpen } from '../open';

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const item = (name: string) => screen.getByRole('menuitem', { name });
const list = (name = 'All presets') => screen.getByRole('listbox', { name });
const preset = (name: string, library?: string) =>
  within(list(library)).getByRole('option', { name });
afterEach(async () => {
  browserOpen.set(false);
  await loadFavorites();
});

async function open() {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(button('Open preset browser'));
  return user;
}

test('selecting shows a preset, Enter loads it and closes the browser', async () => {
  const user = await open();
  expect(screen.getByText('no bands', { exact: false })).toBeTruthy();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('image', { name: 'EQ curve of Vocal Presence' })).toBeTruthy();
  expect(screen.getByText('Factory preset · read-only · 5 bands')).toBeTruthy();
  expect(presets.getSnapshot().selected).not.toMatchObject({ id: 'vocal-presence' });

  await user.keyboard('{Enter}');
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'vocal-presence' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});

test('search narrows the list and says where else there are matches', async () => {
  const user = await open();
  await user.click(screen.getByRole('textinput', { name: 'Search presets' }));
  await user.keyboard('KICK');
  expect(within(list()).getAllByRole('option')).toHaveLength(1);

  await user.click(preset('User', 'Library'));
  expect(screen.getByText('No matches in User')).toBeTruthy();
  await user.click(button('Search all presets'));
  expect(preset('Kick Tighten')).toBeTruthy();
  await user.click(screen.getByRole('textinput', { name: 'Search presets' }));
  await user.keyboard('zzz');
  await user.click(button('Clear search'));
  expect(within(list()).getAllByRole('option')).toHaveLength(5);
});

test('a starred preset is listed under Favorites and in the preset menu, and is stored', async () => {
  const user = await open();
  await user.keyboard('{ArrowDown}f');
  await user.click(preset('Favorites', 'Library'));
  expect(within(list('Favorites')).getAllByRole('option')).toHaveLength(1);
  await waitFor(async () =>
    expect(await storage.get('favoritePresets')).toEqual(['factory:vocal-presence']),
  );
  await user.click(button('Close'));
  await user.click(button(/^Preset:/));
  expect(screen.getAllByRole('menuitem', { name: 'Vocal Presence' })).toHaveLength(2);
});

test('duplicates, renames and deletes a preset, whose star follows it', async () => {
  const user = await open();
  await user.click(preset('Kick Tighten'));
  await user.click(button('More actions'));
  await user.click(item('Duplicate'));
  await waitFor(() => expect(screen.getByText('User preset · 3 bands')).toBeTruthy());
  expect(presets.getSnapshot().selected).not.toMatchObject({ source: 'user' });

  await user.keyboard('f{F2}');
  await user.keyboard('Thump{Enter}');
  await waitFor(() => expect(preset('Thump')).toBeTruthy());
  expect(button('Favorite')).toBeTruthy();

  await user.keyboard('{Delete}');
  await user.click(button('Delete'));
  await waitFor(() => expect(presets.list().some((p) => p.ref.source === 'user')).toBe(false));
  await waitFor(async () => expect(await storage.get('favoritePresets')).toEqual([]));
  // The one before it.
  expect(screen.getByRole('image', { name: 'EQ curve of Rumble Cleanup' })).toBeTruthy();
});

test("a rename cannot take another preset's name", async () => {
  await presets.save({ name: 'One' });
  await presets.save({ name: 'Two' });
  const user = await open();
  await user.keyboard('{F2}');
  await user.keyboard('one');
  expect(screen.getByText(/already has this name/)).toBeTruthy();
  await user.keyboard('{Enter}');
  expect(
    presets
      .list()
      .filter((p) => p.ref.source === 'user')
      .map((p) => p.name)
      .sort(),
  ).toEqual(['One', 'Two']);
});

test('an audition plays the selected preset, and Cancel brings back the edits', async () => {
  parameters.inputGain.set(3);
  state.soloBand.set(2);
  const user = await open();
  const undoable = history.canUndo();
  await user.click(screen.getByRole('switch', { name: 'Audition' }));
  expect(parameters.inputGain.get()).toBe(3);
  await user.click(preset('Vocal Presence'));
  expect(parameters.band5Active.get()).toBe(true);
  expect(parameters.inputGain.get()).toBe(0);
  expect(state.soloBand.get()).toBe(0);
  // The loaded preset plays as edited.
  await user.click(preset('Init'));
  expect(parameters.inputGain.get()).toBe(3);

  await user.click(preset('Vocal Presence'));
  await user.click(button('Cancel'));
  expect(parameters.band5Active.get()).toBe(false);
  expect(parameters.inputGain.get()).toBe(3);
  // A solo does not come back.
  expect(state.soloBand.get()).toBe(0);
  expect(state.audition.get()).toBeNull();
  expect(history.canUndo()).toBe(undoable);
});

test('loading what is auditioned undoes to the settings from before', async () => {
  parameters.inputGain.set(3);
  const user = await open();
  await user.click(screen.getByRole('switch', { name: 'Audition' }));
  await user.click(preset('Vocal Presence'));
  await user.click(button('Load'));
  expect(presets.getSnapshot()).toMatchObject({
    selected: { source: 'factory', id: 'vocal-presence' },
    modified: false,
  });
  expect(state.audition.get()).toBeNull();
  await act(() => history.undo());
  expect(parameters.inputGain.get()).toBe(3);
  expect(parameters.band5Active.get()).toBe(false);
});

test('saving during an audition saves the settings from before it', async () => {
  parameters.inputGain.set(3);
  const user = await open();
  await user.click(screen.getByRole('switch', { name: 'Audition' }));
  await user.click(preset('Vocal Presence'));
  await user.click(button('Save current as…'));
  await user.keyboard('Mine{Enter}');
  await waitFor(() => expect(preset('Mine')).toBeTruthy());
  const saved = presets.list().find((p) => p.name === 'Mine')!;
  expect(JSON.parse(presets.export(saved.ref).text).parameters).toMatchObject({
    inputGain: 3,
    band5Active: false,
  });
});

test('the next editor puts back the settings an audition left', () => {
  parameters.inputGain.set(3);
  audition({ source: 'factory', id: 'vocal-presence' });
  expect(parameters.inputGain.get()).toBe(0);
  recoverAudition();
  expect(parameters.inputGain.get()).toBe(3);
  expect(state.audition.get()).toBeNull();
});
