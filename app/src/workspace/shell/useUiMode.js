import { useSyncExternalStore } from 'react';
import { getUiMode, subscribeUiMode } from '../logic/uiMode.ts';

export function useUiMode() {
  return useSyncExternalStore(subscribeUiMode, () => getUiMode(), () => 'old');
}
