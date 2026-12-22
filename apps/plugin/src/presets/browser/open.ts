import { createStore, useStore } from '../../utils/store';

/** Whether the preset browser shows: the header's button and the preset menu both open it. */
export const browserOpen = createStore(false);
export const useBrowserOpen = () => useStore(browserOpen);
