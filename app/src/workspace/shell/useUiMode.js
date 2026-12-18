import { useSyncExternalStore } from 'react';
import { getUiMode, subscribeUiMode } from '../logic/uiMode.js';

export function useUiMode() {
  return useSyncExternalStore(subscribeUiMode, () => getUiMode(), () => 'old');
}
