import { useLayoutEffect } from 'react';

const previous = new WeakMap<object, string>();

export function useSettingsReturn(app: object, tab?: string) {
  useLayoutEffect(() => {
    if (tab && tab !== 'settings' && tab !== 'models') previous.set(app, tab);
  }, [app, tab]);
}

export function settingsReturn(app: object) {
  return previous.get(app);
}
