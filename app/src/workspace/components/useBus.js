// React hook over the c01 view bus (logic/viewBus.js): re-render when a key changes.
import { useEffect, useState } from 'react';
import { bus } from '../logic/viewBus.js';

export function useBus(key, def) {
  const [, tick] = useState(0);
  useEffect(() => bus.sub((k) => { if (k === key || k === '*') tick(n => n + 1); }), [key]);
  return [bus.get(key, def), (v) => bus.set(key, v)];
}
export { bus };
