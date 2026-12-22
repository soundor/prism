import { registerFonts } from '@soundor/components';
import { render } from '@soundor/react';

import { App } from './app/app';
import { loadTheme } from './app/theme';
import { recoverAudition } from './presets/audition';
import { loadFavorites } from './presets/favorites';

void registerFonts().catch((error: unknown) => console.warn('Prism fonts could not load', error));
recoverAudition();
void loadFavorites();
// The stored theme first, so that the editor does not open in the other one.
void loadTheme().then(() => render(<App />));
