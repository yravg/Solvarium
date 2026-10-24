// PLG-001: the local registry of installed extensions. One record per extension key (installing a newer version replaces it).
// The browser keeps it in IndexedDB (`solvarium.extensions` / `installed`), node and blocked storage keep it in memory.
//
//   const reg = openRegistry({ backend })     backend: memoryBackend() | idbBackend(); default IndexedDB when the platform has it
//   await reg.install(bytesOrPkg, { now })    -> { ok, record?, previous?, errors? }   bytes = a .solx; pkg = { manifest, files } (validated the same way)
//   await reg.list() / reg.get(key)            -> [record] / record | null   (copies: changing one never changes the store)
//   await reg.uninstall(key) / reg.setEnabled(key, on)   -> true when something changed
//   reg.onChange(fn) -> off()                  fn({ type: 'install' | 'update' | 'uninstall' | 'enable', key })
// record: { key, version, manifest, files: { path: Uint8Array }, installedAt, enabled }
import { validateManifest } from './manifest.js';

export function memoryBackend() {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : null),
    put: async (r) => { m.set(r.key, structuredClone(r)); },
    del: async (k) => m.delete(k),
    all: async () => [...m.values()].map(r => structuredClone(r)),
  };
}

export function idbBackend(name = 'solvarium.extensions', store = 'installed') {
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const rq = indexedDB.open(name, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(store, { keyPath: 'key' });
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  }));
  const tx = (mode, fn) => db().then(d => new Promise((res, rej) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  return {
    get: async (k) => (await tx('readonly', s => s.get(k))) || null,
    put: (r) => tx('readwrite', s => s.put(r)).then(() => undefined),
    del: async (k) => { const had = await tx('readonly', s => s.count(k)); if (!had) return false; await tx('readwrite', s => s.delete(k)); return true; },
    all: async () => (await tx('readonly', s => s.getAll())) || [],
  };
}

const defaultBackend = () => {
  try { if (typeof indexedDB !== 'undefined' && indexedDB) return idbBackend(); } catch { /* blocked storage: memory below */ }
  return memoryBackend();
};

export function openRegistry({ backend } = {}) {
  const be = backend || defaultBackend();
  const subs = new Set();
  const emit = (type, key) => { for (const fn of [...subs]) { try { fn({ type, key }); } catch { /* a listener never breaks the registry */ } } };
  return {
    async install(input, { now = Date.now() } = {}) {
      let pkg;
      if (input instanceof Uint8Array || input instanceof ArrayBuffer) { // the zip reader loads only when a package is installed
        const { readSolx } = await import('./solx.js');
        pkg = readSolx(input instanceof Uint8Array ? input : new Uint8Array(input));
        if (!pkg.ok) return { ok: false, errors: pkg.errors };
      }
      else { const v = validateManifest(input && input.manifest, { files: (input && input.files) || {} }); if (!v.ok) return { ok: false, errors: v.errors }; pkg = input; }
      const key = pkg.manifest.key, old = await be.get(key);
      const record = { key, version: pkg.manifest.version, manifest: pkg.manifest, files: pkg.files || {}, installedAt: now, enabled: true };
      await be.put(record);
      emit(old ? 'update' : 'install', key);
      return { ok: true, record: structuredClone(record), previous: old ? old.version : null };
    },
    list: async () => (await be.all()).sort((a, b) => a.key.localeCompare(b.key)),
    get: (key) => be.get(key),
    async uninstall(key) { const gone = await be.del(key); if (gone) emit('uninstall', key); return !!gone; },
    async setEnabled(key, on) { const r = await be.get(key); if (!r || r.enabled === !!on) return false; r.enabled = !!on; await be.put(r); emit('enable', key); return true; },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
