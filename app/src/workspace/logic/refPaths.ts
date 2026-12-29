// Reference properties (Spider help: References to documents, sites, folders): a path can be shown as a relative path (to the folder for relative
// paths), a full path, or with a storage name instead of the storage's folder. Pure strings; URLs and e-mail addresses are never changed.
// A storage name is written [Name]/rest (the Spider notation is not in the help).
export interface StorageRoot {
  name: string;
  path: string;
}

const isUrl = (p: string): boolean => /^[a-z][a-z0-9+.-]*:(?!\/\/)[^\\/]|^[a-z][a-z0-9+.-]+:\/\//i.test(p);
const isFull = (p: string): boolean => /^[a-z]:[\\/]/i.test(p) || /^[\\/]/.test(p) || isUrl(p);
const sepOf = (p: string): string => (p.includes('\\') && !p.includes('/') ? '\\' : '/');
const parts = (p: string): string[] => String(p).replace(/\\/g, '/').split('/').filter(x => x !== '');
const lead = (p: string): string => (/^[a-z]:/i.test(p) ? p.slice(0, 2) : /^[\\/]{2}/.test(p) ? '//' : /^[\\/]/.test(p) ? '/' : '');
const rest = (p: string): string[] => parts(/^[a-z]:/i.test(p) ? p.slice(2) : p);
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

export function toFull(path: unknown, base: unknown): string {
  const p = String(path || '').trim(), b = String(base || '').trim();
  if (!p || isFull(p) || !b) return p;
  const out = rest(b);
  for (const x of parts(p)) { if (x === '.') continue; if (x === '..') out.pop(); else out.push(x); }
  const L = lead(b), s = sepOf(b);
  return (L === '//' ? '\\\\' : L === '/' ? s : L ? L + s : '') + out.join(s);
}

export function toRelative(path: unknown, base: unknown): string {
  const p = String(path || '').trim(), b = String(base || '').trim();
  if (!p || !b || isUrl(p) || !isFull(p) || !isFull(b) || !same(lead(p), lead(b))) return p;
  const a = rest(p), c = rest(b);
  let i = 0;
  while (i < a.length && i < c.length && same(a[i], c[i])) i++;
  return [...c.slice(i).map(() => '..'), ...a.slice(i)].join(sepOf(p)) || '.';
}

/** storages: [{ name, path }]; the longest folder that holds the file names it */
export function toStorageName(path: unknown, storages: StorageRoot[] | null | undefined): string {
  const p = String(path || '').trim();
  if (!p || isUrl(p)) return p;
  let best: { n: number; name: string; tail: string[] } | null = null;
  for (const s of storages || []) {
    const sp = rest(s.path), a = rest(p);
    if (!same(lead(p), lead(s.path)) || sp.length > a.length || !sp.every((x, i) => same(x, a[i]))) continue;
    if (!best || sp.length > best.n) best = { n: sp.length, name: s.name, tail: a.slice(sp.length) };
  }
  return best ? '[' + best.name + ']/' + best.tail.join('/') : p;
}

export function fromStorageName(ref: unknown, storages: StorageRoot[] | null | undefined): string {
  const m = /^\[([^\]]+)\]\/?(.*)$/.exec(String(ref || '').trim());
  const s = m && (storages || []).find(x => x.name === m[1]);
  if (!s) return String(ref || '').trim();
  const sep = sepOf(s.path), base = s.path.replace(/[\\/]+$/, '');
  return m[2] ? base + sep + m[2].replace(/\//g, sep) : base;
}

/** "name=path" lines -> [{ name, path }]; lines without both parts are skipped */
export const parseStorages = (text: unknown): StorageRoot[] =>
  String(text || '').split(/\r?\n/).map(l => { const i = l.indexOf('='); return i > 0 ? { name: l.slice(0, i).trim(), path: l.slice(i + 1).trim() } : null; }).filter((x): x is StorageRoot => !!x && !!x.name && !!x.path);
