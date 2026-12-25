import { history } from 'soundor:history';
import { presets } from 'soundor:presets';
import { state, type CompareSide } from 'soundor:state';

import { clearSelection } from '../bands/selection';

export const otherSide = (side: CompareSide) => (side === 'a' ? 'b' : 'a');

export function switchCompare(side: CompareSide) {
  if (side === state.compareSide.get()) return;
  history.transaction(`Switch to ${side.toUpperCase()}`, () => {
    const current = presets.capture();
    const other = state.compareOther.get();
    presets.apply(other ?? presets.read({ source: 'factory', id: 'init' }));
    state.compareOther.set(current);
    state.compareSide.set(side);
  });
  clearSelection();
}

export function copyCompare() {
  const side = state.compareSide.get();
  state.compareOther.set(presets.capture(), {
    history: { label: `Copy ${side.toUpperCase()} to ${otherSide(side).toUpperCase()}` },
  });
}
