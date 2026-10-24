// PLG-003: start the installed extensions of this browser. Loaded lazily by the window host after the first paint, so an app with no
// extension installed paints and calculates exactly as before (the registry stays empty, every descriptor list is the built-in one).
//
//   bootExtensions(app, { registry }) -> Promise<{ registry, off }>   registers every enabled record, then follows install / update /
//                                                                     enable / uninstall of the registry until off()
import { openRegistry } from './localRegistry.js';
import { activate, deactivate } from './runtime.js';
import { runtimeFeatures, unregister } from '../workspace/registry.js';
import { canon } from '../workspace/logic/keys.js';

// hotkeys of the built-in screens and of the other extensions' windows: the first owner keeps a key, a later window gets none
const takenOf = (app, key) => new Set((app.wsFeatures ? app.wsFeatures() : []).filter(f => f.hotkey && !(f.ext && f.ext.key === key)).map(f => canon(f.hotkey)));

export async function bootExtensions(app, { registry } = {}) {
  const reg = registry || openRegistry();
  // an update re-registers in place and drops only the windows that went away, so an open window that survives stays open
  const sync = async (key) => {
    const before = runtimeFeatures().filter(d => d.ext && d.ext.key === key).map(d => d.id);
    const r = await reg.get(key), now = r && r.enabled ? activate(r, { taken: takenOf(app, key) }).map(d => d.id) : [];
    if (!now.length) { deactivate(key); return; }
    for (const id of before) if (!now.includes(id)) unregister(id);
  };
  const off = reg.onChange((ev) => { sync(ev.key).catch(() => { /* a broken record stays inactive; the registry still lists it */ }); });
  for (const r of await reg.list()) { try { activate(r, { taken: takenOf(app, r.key) }); } catch { /* one broken record never blocks the others */ } }
  return { registry: reg, off };
}
