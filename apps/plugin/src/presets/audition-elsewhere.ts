import { useAudition } from '@soundor/react';
import { useEffect, useRef } from 'react';
import { presets } from 'soundor:presets';
import { announce } from 'soundor:ui';

import { browserOpen, useBrowserOpen } from './browser/open';

// An audition belongs to the plugin, so every open window hears it, but only
// the one with the preset browser says so by itself. The others show a badge.

/** How long one preset has to play before it is announced: not each one stepped past. */
const ANNOUNCE_AFTER = 600;

/** The name of the preset another window auditions, or null: also while this one's browser is open. */
export function useAuditionElsewhere(): string | null {
  const audition = useAudition(presets);
  const open = useBrowserOpen();
  const name = audition && !open ? (audition.name ?? 'preset') : null;

  const announced = useRef(false);
  useEffect(() => {
    if (name === null) {
      if (announced.current && !presets.audition.get()) announce('Playing your settings');
      announced.current = false;
      return;
    }
    const timer = setTimeout(() => {
      announced.current = true;
      announce(`Auditioning ${name} in the preset browser`);
    }, ANNOUNCE_AFTER);
    return () => clearTimeout(timer);
  }, [name]);

  return name;
}

/** Ends an audition playing from another window; false when there is none. */
export function stopAuditionElsewhere(): boolean {
  if (browserOpen.get() || !presets.audition.get()) return false;
  presets.audition.stop();
  return true;
}
