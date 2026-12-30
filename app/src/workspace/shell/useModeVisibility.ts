import { useLayoutEffect, useSyncExternalStore } from 'react';
import { getQuick } from '../logic/quick.js';
import { MODE_MENU } from '../logic/modes.js';

type MenuHost = {
  state?: { menu?: string | null };
  setState: (update: (state:{menu?: string | null}) => {menu:null} | null) => void;
};

export function useModeVisibility(app?: MenuHost) {
  const quick = getQuick();
  useSyncExternalStore(quick.subscribe, quick.version, quick.version);
  const { focusMode, chromeMin } = quick.get();
  const hidden = focusMode || chromeMin;
  const requested = app?.state?.menu === MODE_MENU;
  useLayoutEffect(() => {
    if (requested && hidden) {
      app?.setState(state => state.menu === MODE_MENU ? {menu:null} : null);
    }
  }, [app, requested, hidden]);
  return requested && !hidden;
}
