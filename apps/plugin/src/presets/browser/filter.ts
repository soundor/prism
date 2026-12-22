import type { Preset } from 'soundor:presets';

import { presetKey } from '../favorites';

export type LibraryId = 'all' | 'factory' | 'user' | 'favorites';

export const libraryNames: Record<LibraryId, string> = {
  all: 'All presets',
  factory: 'Factory',
  user: 'User',
  favorites: 'Favorites',
};

/** The library's presets whose name has the text, in the list's order. */
export function filterPresets(
  list: readonly Preset[],
  library: LibraryId,
  query: string,
  favorites: readonly string[],
): readonly Preset[] {
  const text = query.trim().toLowerCase();
  return list.filter(
    ({ ref, name }) =>
      (library === 'all' ||
        (library === 'favorites' ? favorites.includes(presetKey(ref)) : ref.source === library)) &&
      name.toLowerCase().includes(text),
  );
}
