import type { PresetRef } from 'soundor:presets';
import { state } from 'soundor:state';

import { applySetup, captureSetup, presetSetup } from './setup';

// Auditioning plays a preset without loading it: its values go to the
// parameters, outside the undo history and with the loaded preset still
// selected, and the settings from before come back when it ends.
//
// Those are kept in the state, not here: a DAW that closes the editor, or
// saves the project, in the middle of an audition would otherwise lose them.

/** Plays the preset, or, for null, the settings from before the audition. */
export function audition(ref: PresetRef | null) {
  const before = state.audition.get() ?? { setup: captureSetup() };
  state.audition.set(before);
  // A soloed band would play alone, whatever band the preset has there. It
  // does not come back after: the audition is saved, and a solo must not be.
  if (ref) state.soloBand.set(0);
  applySetup(ref ? presetSetup(ref) : before.setup);
}

/** Puts back the settings from before the audition, if there is one. */
export function endAudition() {
  if (!state.audition.get()) return;
  audition(null);
  state.audition.set(null);
}

/** Ends an audition that a closed editor or a saved project left behind. */
export function recoverAudition() {
  endAudition();
  state.onRestored(endAudition);
}
