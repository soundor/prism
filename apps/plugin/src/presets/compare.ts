import { history } from 'soundor:history';
import { state, type CompareSide } from 'soundor:state';

import { clearSelection } from '../bands/selection';
import { applySetup, captureSetup, defaultSetup } from './setup';

export const otherSide = (side: CompareSide) => (side === 'a' ? 'b' : 'a');

export function switchCompare(side: CompareSide) {
  if (side === state.compareSide.get()) return;
  history.transaction(`Switch to ${side.toUpperCase()}`, () => {
    const current = captureSetup();
    const other = state.compareOther.get();
    state.soloBand.set(0);
    applySetup(other ?? defaultSetup);
    state.compareOther.set(current);
    state.compareSide.set(side);
  });
  clearSelection();
}

export function copyCompare() {
  const side = state.compareSide.get();
  state.compareOther.set(captureSetup(), {
    history: { label: `Copy ${side.toUpperCase()} to ${otherSide(side).toUpperCase()}` },
  });
}
