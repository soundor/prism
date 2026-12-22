import { act, render, screen, userEvent, waitFor } from '@soundor/testing-library/react';
import { parameters } from 'soundor:parameters';
import { presets } from 'soundor:presets';
import { expect, test } from 'vitest';

import { App } from '../../app/app';

const field = (name: string) => screen.getByRole('button', { name });

test('the arrows step through the factory presets and around their ends', async () => {
  const user = userEvent.setup();
  await render(<App />);
  expect(field('Preset: Init, factory')).toBeTruthy();
  await user.click(field('Previous preset'));
  expect(field('Preset: Rumble Cleanup, factory')).toBeTruthy();
  await user.click(field('Next preset'));
  expect(field('Preset: Init, factory')).toBeTruthy();
});

test('the menu lists both sources, ticks the loaded preset and loads another', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await user.click(field('Preset: Init, factory'));
  expect(screen.getByText('No user presets yet')).toBeTruthy();
  await user.click(screen.getByRole('menuitem', { name: 'Kick Tighten' }));
  expect(presets.getSnapshot().selected).toEqual({ source: 'factory', id: 'kick-tighten' });
  await act(() => parameters.inputGain.set(3));
  expect(field('Preset: Kick Tighten, factory, modified')).toBeTruthy();
});

test('user presets follow the factory ones, by name', async () => {
  const user = userEvent.setup();
  await render(<App />);
  await act(async () => {
    await presets.save({ name: 'Verse' });
    await presets.save({ name: 'Chorus' });
  });
  await waitFor(() => expect(field('Preset: Chorus, user')).toBeTruthy());
  await user.click(field('Next preset'));
  expect(field('Preset: Verse, user')).toBeTruthy();
  await user.click(field('Next preset'));
  expect(field('Preset: Init, factory')).toBeTruthy();
  await user.click(field('Previous preset'));
  await act(() => parameters.outputGain.set(-2));
  expect(field('Preset: Verse, user, modified')).toBeTruthy();
});
