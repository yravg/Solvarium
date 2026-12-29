// PLG-001: the local registry of installed extensions. One record per extension key (installing a newer version replaces it).
// The browser keeps it in IndexedDB (`solvarium.extensions` / `installed`), node and blocked storage keep it in memory.
//
//   const reg = openRegistry({ backend })     backend: memoryBackend() | idbBackend(); default IndexedDB when the platform has it
//   await reg.install(bytesOrPkg, { now, allowDowngrade, origin }) -> { ok, record?, previous?, errors? }   an update keeps enabled; an older version needs allowDowngrade   bytes = a .solx; pkg = { manifest, files } (validated the same way)
//   await reg.list() / reg.get(key)            -> [record] / record | null   (copies: changing one never changes the store)
//   await reg.uninstall(key) / reg.setEnabled(key, on)   -> true when something changed
//   reg.onChange(fn) -> off()                  fn({ type: 'install' | 'update' | 'uninstall' | 'enable', key })
// record: { key, version, manifest, files: { path: Uint8Array }, installedAt, enabled, origin? }   origin { org, company, verified } from the org store
import { bestEffort } from '../util/safe.ts';
import { validateManifest, filesError } from './manifest.js';

export interface ExtensionRecord {
  key: string;
  version: string;
  manifest: Record<string, any>;
  files: Record<string, Uint8Array>;
  installedAt: number;
  enabled: boolean;
  origin?: { org: string | null; company: boolean; verified: boolean };
}

export interface RegistryBackend {
  get(key: string): Promise<ExtensionRecord | null>;
  put(record: ExtensionRecord): Promise<void>;
  del(key: string): Promise<boolean>;
  all(): Promise<ExtensionRecord[]>;
}

export interface RegistryChangeEvent {
  type: 'install' | 'update' | 'uninstall' | 'enable';
  key: string;
}

export function memoryBackend(): RegistryBackend {
  const m = new Map<string, ExtensionRecord>();
  return {
    get: async (k) => (m.has(k) ? structuredClone(m.get(k)!) : null),
    put: async (r) => { m.set(r.key, structuredClone(r)); },
    del: async (k) => m.delete(k),
    all: async () => [...m.values()].map((r) => structuredClone(r)),
  };
}

export function idbBackend(name = 'solvarium.extensions', store = 'installed'): RegistryBackend {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const rq = indexedDB.open(name, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(store, { keyPath: 'key' });
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  }));
  const tx = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => db().then((d) => new Promise((res, rej) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  return {
    get: async (k) => (await tx('readonly', (s) => s.get(k))) || null,
    put: (r) => tx('readwrite', (s) => s.put(r)).then(() => undefined),
    del: async (k) => { const had = await tx('readonly', (s) => s.count(k)); if (!had) return false; await tx('readwrite', (s) => s.delete(k)); return true; },
    all: async () => (await tx('readonly', (s) => s.getAll())) || [],
  };
}

// semver order of x.y.z[-pre]: a pre-release sorts before its release; pre-release labels compare as text
const semverCmp = (a: string, b: string): number => {
  const [x, xp] = a.split('-'), [y, yp] = b.split('-'), xs = x.split('.').map(Number), ys = y.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (xs[i] !== ys[i]) return xs[i] - ys[i];
  return xp === yp ? 0 : xp == null ? 1 : yp == null ? -1 : xp < yp ? -1 : 1;
};

const defaultBackend = (): RegistryBackend => {
  try { if (typeof indexedDB !== 'undefined' && indexedDB) return idbBackend(); } catch (e) { bestEffort('blocked storage: memory below')(e); }
  return memoryBackend();
};

export function openRegistry({ backend }: { backend?: RegistryBackend } = {}) {
  const be = backend || defaultBackend();
  const subs = new Set<(ev: RegistryChangeEvent) => void>();
  const emit = (type: RegistryChangeEvent['type'], key: string) => { for (const fn of [...subs]) { try { fn({ type, key }); } catch (e) { bestEffort('a listener never breaks the registry')(e); } } };
  return {
    async install(input: any, { now = Date.now(), allowDowngrade = false, origin = null }: { now?: number; allowDowngrade?: boolean; origin?: { org?: string | null; company?: boolean; verified?: boolean } | null } = {}): Promise<{ ok: boolean; record?: ExtensionRecord; previous?: string | null; errors?: string[] }> {
      let pkg: any;
      if (input instanceof Uint8Array || input instanceof ArrayBuffer) { // the zip reader loads only when a package is installed
        const { readSolx } = await import('./solx.ts');
        pkg = readSolx(input instanceof Uint8Array ? input : new Uint8Array(input));
        if (!pkg.ok) return { ok: false, errors: pkg.errors };
      }
      else {
        const files = (input && input.files) || {}, fe = filesError(files);
        if (fe.length) return { ok: false, errors: fe };
        const v = validateManifest(input && input.manifest, { files }); if (!v.ok) return { ok: false, errors: v.errors }; pkg = input;
      }
      const key = pkg.manifest.key, old = await be.get(key);
      if (old && !allowDowngrade && semverCmp(pkg.manifest.version, old.version) < 0) return { ok: false, errors: ['version ' + pkg.manifest.version + ' is older than the installed ' + old.version + ' (pass allowDowngrade to go back)'] };
      const record: ExtensionRecord = { key, version: pkg.manifest.version, manifest: pkg.manifest, files: pkg.files || {}, installedAt: now, enabled: old ? old.enabled : true, ...(origin ? { origin: { org: origin.org ?? null, company: !!origin.company, verified: !!origin.verified } } : null) }; // an update keeps the on / off switch; origin (PLG-041): where the org store said it came from
      await be.put(record);
      emit(old ? 'update' : 'install', key);
      return { ok: true, record: structuredClone(record), previous: old ? old.version : null };
    },
    list: async () => (await be.all()).sort((a, b) => a.key.localeCompare(b.key)),
    get: (key: string) => be.get(key),
    async uninstall(key: string) { const gone = await be.del(key); if (gone) emit('uninstall', key); return !!gone; },
    async setEnabled(key: string, on: boolean) { const r = await be.get(key); if (!r || r.enabled === !!on) return false; r.enabled = !!on; await be.put(r); emit('enable', key); return true; },
    onChange(fn: (ev: RegistryChangeEvent) => void) { subs.add(fn); return () => { subs.delete(fn); }; },
  };
}
