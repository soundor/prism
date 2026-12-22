import { darkTheme, lightTheme } from '@soundor/components/theme';
import { act, render, screen, userEvent, waitFor } from '@soundor/testing-library/react';
import { history } from 'soundor:history';
import { storage } from 'soundor:storage';
import { beforeEach, expect, test } from 'vitest';

import { App } from '../app';
import { loadTheme, themeSource } from '../theme';

beforeEach(async () => {
  await storage.clear();
  await loadTheme();
});

const bandsLabelColor = () => screen.getByText('BANDS').style.color;

test('opens dark, switches in place and stores the choice, outside the undo history', async () => {
  const user = userEvent.setup();
  await render(<App />);
  expect(bandsLabelColor()).toBe(darkTheme.color.textMuted);

  await user.click(screen.getByRole('radio', { name: 'Light theme' }));
  expect(bandsLabelColor()).toBe(lightTheme.color.textMuted);
  await waitFor(async () => expect(await storage.get('theme')).toBe('light'));
  expect(history.canUndo()).toBe(false);

  await user.click(screen.getByRole('radio', { name: 'Dark theme' }));
  expect(bandsLabelColor()).toBe(darkTheme.color.textMuted);
  await waitFor(async () => expect(await storage.get('theme')).toBe('dark'));
});

test('loads the stored theme, and the default for anything else', async () => {
  await storage.set('theme', 'light');
  await act(loadTheme);
  expect(themeSource.get()).toBe('light');
  await storage.set('theme', 'sepia');
  await act(loadTheme);
  expect(themeSource.get()).toBe('dark');
});
