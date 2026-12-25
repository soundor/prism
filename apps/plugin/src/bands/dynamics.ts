import { streams } from 'soundor:native';
import { parameters } from 'soundor:parameters';

import type { Source } from '../utils/store';
import { MAX_BANDS, THRESHOLD_MIN } from './catalog';

// What the dynamics are doing, as the processor sends it: for each slot, the
// level its detector hears, then the gain its dynamics add (see
// lib/src/processor.rs). Here it is only rounded to steps too small to see
// and split in two, so that what is drawn from the gains is not drawn again
// for a level, nor anything while nothing moves.

/** By slot index: slot 1 first. */
type PerSlot = readonly number[];

/** A third of a dB: a pixel of the threshold's meter. */
const LEVEL_STEP = 0.3;
const CHANGE_STEP = 0.02;

/** One of the two halves of the stream, or `rest` while it says nothing or Prism is bypassed. */
function half(offset: number, step: number, rest: number): Source<PerSlot> {
  const resting: PerSlot = Array.from({ length: MAX_BANDS }, () => rest);
  let last = resting;
  const get = () => {
    const values = parameters.bypass.get() ? undefined : streams.dynamics.get();
    if (!values || values.length < 2 * MAX_BANDS) return resting;
    const round = (i: number) => Math.round(values[offset + i]! / step) * step;
    for (let i = 0; i < MAX_BANDS; i++) {
      if (round(i) === last[i]) continue;
      last = resting.map((_, slot) => round(slot));
      break;
    }
    return last;
  };
  return {
    get,
    subscribe(listener) {
      let seen = get();
      const check = () => {
        const now = get();
        if (now === seen) return;
        seen = now;
        listener();
      };
      const stops = [streams.dynamics.subscribe(check), parameters.bypass.subscribe(check)];
      return () => stops.forEach((stop) => stop());
    },
  };
}

/** The level each band's dynamics hear, in dBFS. */
export const levelsSource = half(0, LEVEL_STEP, THRESHOLD_MIN);

/** The gain each band's dynamics add now, in dB. */
export const changesSource = half(MAX_BANDS, CHANGE_STEP, 0);
