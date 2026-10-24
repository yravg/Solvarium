// PLG-003: start the installed extensions of this browser. Loaded lazily by the window host after the first paint, so an app with no
// extension installed paints and calculates exactly as before (the registry stays empty, every descriptor list is the built-in one).
//
//   bootExtensions(app, { registry }) -> Promise<{ registry, off }>   registers every enabled record, then follows install / update /
//                                                                     enable / uninstall of the registry until off()
import { openRegistry } from './localRegistry.js';
import { activate, deactivate } from './runtime.js';
import { canon } from '../workspace/logic/keys.js';

// hotkeys of the built-in screens: an extension window never takes one of them
const takenOf = (app) => new Set((app.wsFeatures ? app.wsFeatures() : []).filter(f => !f.runtime && f.hotkey).map(f => canon(f.hotkey)));

export async function bootExtensions(app, { registry } = {}) {
  const reg = registry || openRegistry();
  const sync = async (key) => {
    deactivate(key);
    const r = await reg.get(key);
    if (r) activate(r, { taken: takenOf(app) });
  };
  const off = reg.onChange((ev) => { sync(ev.key).catch(() => { /* a broken record stays inactive; the registry still lists it */ }); });
  for (const r of await reg.list()) { try { activate(r, { taken: takenOf(app) }); } catch { /* one broken record never blocks the others */ } }
  return { registry: reg, off };
}
