import type { ThemeName } from '@soundor/components/theme';
import { storage } from 'soundor:storage';

import { createStore, useStore, type Source } from '../utils/store';

// The editor's theme: the user's preference for every project, kept in the
// plugin's own storage. It is no part of the sound, so it is not in the DAW
// project, a preset or the undo history.

const KEY = 'theme';
const DEFAULT: ThemeName = 'dark';

const store = createStore<ThemeName>(DEFAULT);

export const themeSource: Source<ThemeName> = store;
export const useThemeName = () => useStore(themeSource);

/** Reads the stored choice; the default when there is none, or it cannot be read. */
export async function loadTheme(): Promise<void> {
  try {
    const saved = await storage.get(KEY);
    store.set(saved === 'light' || saved === 'dark' ? saved : DEFAULT);
  } catch (error) {
    console.warn('Prism could not read the theme', error);
  }
}

/** Shows the theme at once and stores it; it still shows when it cannot be stored. */
export function setTheme(name: ThemeName): void {
  store.set(name);
  storage
    .set(KEY, name)
    .catch((error: unknown) => console.warn('Prism could not store the theme', error));
}
