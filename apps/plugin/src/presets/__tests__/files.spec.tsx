import {
  render,
  screen,
  testHost,
  userEvent,
  waitFor,
  within,
} from '@soundor/testing-library/react';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { afterEach, expect, test } from 'vitest';

import { App } from '../../app/app';
import { browserOpen } from '../browser/open';

const button = (name: string) => screen.getByRole('button', { name });
const item = (name: RegExp) => screen.getByRole('menuitem', { name });
const vocal = { source: 'factory', id: 'vocal-presence' } as const;
const userNames = () =>
  presets
    .list()
    .filter((preset) => preset.ref.source === 'user')
    .map((preset) => preset.name);
const file = (name: string) =>
  JSON.stringify({ ...(JSON.parse(presets.export(vocal).text) as object), name });

afterEach(() => browserOpen.set(false));

async function openBrowser() {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(button('Open preset browser'));
  return user;
}

test('the save menu exports the loaded preset as it was saved', async () => {
  const user = userEvent.setup();
  presets.load(vocal);
  parameters.inputGain.set(3);
  await render(<App />);
  await user.click(button('Save preset'));
  await user.click(item(/^(Export…|Download preset file)$/));
  await waitFor(() => expect(testHost.savedFiles()).toHaveLength(1));
  const [saved] = testHost.savedFiles();
  expect(saved!.name).toBe('Vocal Presence.prism');
  expect(new TextDecoder().decode(saved!.data)).toBe(presets.export(vocal).text);
});

test('a preset’s menu exports it, and says when that fails', async () => {
  const user = await openBrowser();
  await user.click(screen.getByRole('option', { name: 'Init' }));
  testHost.answerSaveFile(new Error('The disk is full'));
  await user.click(button('More actions'));
  await user.click(item(/^(Export…|Download preset file)$/));
  await waitFor(() => expect(screen.getByText('The preset could not be exported')).toBeTruthy());
  expect(screen.getByText('The disk is full')).toBeTruthy();
});

test('imports several files, numbers taken names and selects the last', async () => {
  const user = await openBrowser();
  testHost.answerOpenFiles([
    { name: 'a.prism', data: file('Warm') },
    { name: 'b.prism', data: file('Warm') },
    { name: 'c.PRISM', data: file('Kick Tighten') },
  ]);
  await user.click(button('Import…'));
  await waitFor(() =>
    expect(screen.getByRole('image', { name: 'EQ curve of Kick Tighten 2' })).toBeTruthy(),
  );
  expect(userNames().sort()).toEqual(['Kick Tighten 2', 'Warm', 'Warm 2']);
  // Listed, not loaded.
  expect(presets.getSnapshot().selected).toMatchObject({ id: 'init' });
});

test('a file that is not a preset is named, and the others are still imported', async () => {
  const user = await openBrowser();
  testHost.answerOpenFiles([
    { name: 'broken.prism', data: 'not JSON' },
    { name: 'empty.prism', data: 'null' },
    { name: 'good.prism', data: file('Good') },
    { name: 'huge.prism', data: '{}', size: 2 ** 30 },
  ]);
  await user.click(button('Import…'));
  await waitFor(() =>
    expect(screen.getByText('3 of 4 presets could not be imported')).toBeTruthy(),
  );
  expect(screen.getByText(/broken\.prism: .* empty\.prism: .* huge\.prism: /)).toBeTruthy();
  expect(userNames()).toEqual(['Good']);
});

test('refuses files of another type, and cancelling changes nothing', async () => {
  const user = await openBrowser();
  await user.click(
    within(screen.getByRole('listbox', { name: 'Library' })).getByRole('option', { name: 'User' }),
  );
  // The empty library offers it too.
  const imports = screen.getAllByRole('button', { name: 'Import…' });
  expect(imports).toHaveLength(2);
  testHost.answerOpenFiles(null);
  await user.click(imports[1]!);
  expect(screen.queryByText(/could not be imported/)).toBeNull();

  testHost.answerOpenFiles([{ name: 'notes.txt', data: 'x' }]);
  await user.click(imports[1]!);
  await waitFor(() => expect(screen.getByText(/which end in \.prism/)).toBeTruthy());
  expect(userNames()).toEqual([]);
});

test('a preset’s menu stars it', async () => {
  const user = await openBrowser();
  await user.click(screen.getByRole('option', { name: 'Init' }));
  await user.click(button('More actions'));
  expect(screen.getByText('FACTORY PRESET')).toBeTruthy();
  await user.click(item(/^Add to favorites$/));
  await waitFor(() => expect(button('Favorite')).toBeTruthy());
  await user.click(button('More actions'));
  await user.click(item(/^Remove from favorites$/));
  await waitFor(() => expect(button('Add to favorites')).toBeTruthy());
});
