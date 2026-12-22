import type { PresetRef } from 'soundor:presets';
import { storage } from 'soundor:storage';

import { createStore, sameItems, useStore } from '../utils/store';

// The starred presets: the user's own, for every project, kept in the
// plugin's storage as the theme is.

const KEY = 'favoritePresets';

/** A preset as one string: its source and its id there. */
export const presetKey = (ref: PresetRef) => `${ref.source}:${ref.id}`;

const store = createStore<readonly string[]>([], sameItems);

export const useFavorites = () => useStore(store);

async function read(): Promise<readonly string[]> {
  const saved = await storage.get(KEY);
  return Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : [];
}

/** Reads the stored stars, which another instance may have changed. */
export async function loadFavorites(): Promise<void> {
  try {
    await writing;
    store.set(await read());
  } catch (error) {
    console.warn('Prism could not read the favorite presets', error);
  }
}

let writing: Promise<void> = Promise.resolve();

/** Shows the change at once, and makes it to what is stored by then. */
function change(edit: (keys: readonly string[]) => readonly string[]) {
  store.set(edit(store.get()));
  writing = writing
    .then(async () => storage.set(KEY, edit(await read())))
    .catch((error: unknown) => console.warn('Prism could not store the favorite presets', error));
}

export function setFavorite(ref: PresetRef, on: boolean) {
  const key = presetKey(ref);
  change((keys) => [...keys.filter((other) => other !== key), ...(on ? [key] : [])]);
}

/** Keeps a renamed preset's star. */
export function moveFavorite(from: PresetRef, to: PresetRef) {
  const [old, now] = [presetKey(from), presetKey(to)];
  change((keys) => keys.map((key) => (key === old ? now : key)));
}
