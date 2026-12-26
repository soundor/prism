import { act, render, screen, userEvent, waitFor, within } from '@soundor/testing-library/react';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { state } from 'soundor:state';
import { storage } from 'soundor:storage';
import { afterEach, expect, test } from 'vitest';

import { App } from '../../../app/app';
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
  expect(screen.getByText('Select a preset to see its EQ curve')).toBeTruthy();
  expect(within(list()).queryAllByRole('option', { selected: true })).toHaveLength(0);
  expect(screen.getByLabelText('Playing your settings · move to a preset to hear it')).toBeTruthy();
  expect(presets.audition.get()).toBeNull();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('image', { name: 'EQ curve of Vocal Presence' })).toBeTruthy();
  expect(screen.getByText('Factory preset · read-only · 5 bands')).toBeTruthy();
  expect(presets.getSnapshot().selected).not.toMatchObject({ id: 'vocal-presence' });

  await user.keyboard('{Enter}');
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'vocal-presence' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await user.click(button('Open preset browser'));
  expect(screen.getByText('Select a preset to see its EQ curve')).toBeTruthy();
  expect(within(list()).queryAllByRole('option', { selected: true })).toHaveLength(0);
  expect(screen.getByLabelText('Playing your settings · move to a preset to hear it')).toBeTruthy();
  expect(presets.audition.get()).toBeNull();
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'vocal-presence' });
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
  expect(within(list()).getAllByRole('option')).toHaveLength(25);
});

test('library tabs only highlight presets the user selected', async () => {
  await presets.save({ name: 'Mine' });
  const user = await open();
  await user.click(preset('User', 'Library'));
  expect(within(list('User')).queryAllByRole('option', { selected: true })).toHaveLength(0);
  expect(presets.audition.get()).toBeNull();

  await user.click(preset('Factory', 'Library'));
  await user.click(preset('Vocal Presence', 'Factory'));
  expect(presets.audition.get()?.ref?.id).toBe('vocal-presence');
  await user.click(preset('All presets', 'Library'));
  expect(
    within(list()).getByRole('option', { name: 'Vocal Presence', selected: true }),
  ).toBeTruthy();

  await user.click(preset('User', 'Library'));
  expect(within(list('User')).queryAllByRole('option', { selected: true })).toHaveLength(0);
  expect(presets.audition.get()).toBeNull();
  await user.click(preset('Factory', 'Library'));
  expect(
    within(list('Factory')).getByRole('option', { name: 'Vocal Presence', selected: true }),
  ).toBeTruthy();
  expect(presets.audition.get()?.ref?.id).toBe('vocal-presence');
});

test('a starred preset is listed under Favorites and in the preset menu, and is stored', async () => {
  const user = await open();
  await user.keyboard('{ArrowDown}f');
  await user.click(preset('Favorites', 'Library'));
  expect(within(list('Favorites')).getAllByRole('option')).toHaveLength(1);
  await waitFor(async () =>
    expect(await storage.get('favoritePresets')).toEqual(['factory:vocal-presence']),
  );
  await user.click(button('Cancel'));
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
  expect(screen.getByRole('image', { name: 'EQ curve of Talking Filter' })).toBeTruthy();
});

test("a rename cannot take another preset's name", async () => {
  await presets.save({ name: 'One' });
  await presets.save({ name: 'Two' });
  const user = await open();
  await user.click(preset('Two'));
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

test('audition follows browser selection without editing the sound, solo, or history', async () => {
  parameters.inputGain.set(3);
  state.soloBand.set(2);
  const user = await open();
  const original = presets.getSnapshot();
  const undoable = history.canUndo();
  expect(screen.getByLabelText('Playing your settings · move to a preset to hear it')).toBeTruthy();
  expect(presets.audition.get()).toBeNull();
  const toggle = screen.getByRole('switch', { name: 'Audition' });
  await user.click(toggle);
  await user.click(preset('Vocal Presence'));
  expect(presets.audition.get()).toBeNull();
  await user.click(toggle);
  await user.click(preset('Vocal Presence'));
  expect(
    screen.getByLabelText('Playing Vocal Presence · your edits are kept until you press Load'),
  ).toBeTruthy();
  expect(presets.audition.get()?.value.parameters.band5Active).toBe(true);
  expect(parameters.band5Active.get()).toBe(false);
  expect(parameters.inputGain.get()).toBe(3);
  expect(state.soloBand.get()).toBe(2);
  expect(presets.getSnapshot()).toEqual(original);

  await user.click(preset('Kick Tighten'));
  expect(presets.audition.get()?.ref?.id).toBe('kick-tighten');
  await user.click(preset('Init'));
  expect(presets.audition.get()).toBeNull();

  await user.click(preset('Vocal Presence'));
  await user.click(button('Cancel'));
  expect(presets.audition.get()).toBeNull();
  expect(state.soloBand.get()).toBe(2);
  expect(history.canUndo()).toBe(undoable);
});

test('loading what is auditioned undoes to the settings from before', async () => {
  parameters.inputGain.set(3);
  const user = await open();
  await user.click(preset('Vocal Presence'));
  await user.click(button('Load'));
  expect(presets.getSnapshot()).toMatchObject({
    selected: { source: 'factory', id: 'vocal-presence' },
    modified: false,
  });
  expect(presets.audition.get()).toBeNull();
  expect(history.undoLabel()).toBe('Load Vocal Presence');
  await act(() => history.undo());
  expect(parameters.inputGain.get()).toBe(3);
  expect(parameters.band5Active.get()).toBe(false);
});

test('saving during an audition saves the settings from before it', async () => {
  parameters.inputGain.set(3);
  const user = await open();
  await user.click(preset('Vocal Presence'));
  await user.click(button('Save current as…'));
  expect(presets.audition.get()?.ref?.id).toBe('vocal-presence');
  await user.keyboard('Mine{Enter}');
  await waitFor(() => expect(preset('Mine')).toBeTruthy());
  const saved = presets.list().find((p) => p.name === 'Mine')!;
  expect(JSON.parse(presets.export(saved.ref).text).parameters).toMatchObject({
    inputGain: 3,
    band5Active: false,
  });
});

test('global bypass takes precedence over the audition status', async () => {
  parameters.bypass.set(true);
  const user = await open();
  const bypass = 'Bypass is on, so you won’t hear a difference between presets';
  expect(screen.getByLabelText(bypass)).toBeTruthy();
  await user.click(preset('Vocal Presence'));
  expect(screen.getByLabelText(bypass)).toBeTruthy();
  expect(
    screen.queryByLabelText('Playing Vocal Presence · nothing changes until you press Load'),
  ).toBeNull();

  await act(() => parameters.bypass.set(false));
  expect(screen.queryByLabelText(bypass)).toBeNull();
  expect(
    screen.getByLabelText('Playing Vocal Presence · nothing changes until you press Load'),
  ).toBeTruthy();
});

test('the browser reflects a preview ended by the runtime', async () => {
  const user = await open();
  await user.click(preset('Vocal Presence'));
  expect(
    screen.getByLabelText('Playing Vocal Presence · nothing changes until you press Load'),
  ).toBeTruthy();
  await act(() => parameters.inputGain.set(3));
  expect(presets.audition.get()).toBeNull();
  expect(
    screen.queryByLabelText('Playing Vocal Presence · nothing changes until you press Load'),
  ).toBeNull();
  await user.click(preset('Kick Tighten'));
  expect(presets.audition.get()).toBeNull();
});

test('an unavailable audition target leaves the current preview and settings intact', () => {
  presets.audition.start({ source: 'factory', id: 'vocal-presence' });
  const original = presets.audition.get();
  expect(() => presets.audition.start({ source: 'user', id: 'missing' })).toThrow();
  expect(presets.audition.get()).toEqual(original);
  expect(parameters.band1Active.get()).toBe(false);
});

test('the line beside the switch says what is heard and what becomes of the settings', async () => {
  const user = await open();
  const line = (text: string) => screen.getByLabelText(text);
  const toggle = screen.getByRole('switch', { name: 'Audition' });
  line('Playing your settings · move to a preset to hear it');
  await user.click(preset('Vocal Presence'));
  line('Playing Vocal Presence · nothing changes until you press Load');
  expect(toggle.accessibility.hint).toBe(
    'Playing Vocal Presence · nothing changes until you press Load',
  );
  await user.click(toggle);
  line('Playing your settings · same as Init');

  await act(() => parameters.inputGain.set(3));
  line('Playing your settings · edited from Init');
  await user.click(toggle);
  line('Playing Vocal Presence · your edits are kept until you press Load');
  // The loaded preset is not auditioned: the settings stay as edited.
  await user.click(preset('Init'));
  line('Playing your settings · edited from Init');
});
