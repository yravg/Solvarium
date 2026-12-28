// Parse a CSS declaration string ("left:3px; top:4px") into a React style
// object. The scheduling logic computes many bar/label styles as strings
// (exactly as the prototype did); this keeps that code untouched.
export type StyleRecord = Record<string, string>;

const cache = new Map<string, StyleRecord>();

export default function sx(str: string | null | undefined): StyleRecord | undefined {
  if (!str) return undefined;
  const hit = cache.get(str);
  if (hit) return hit;
  const out: StyleRecord = {};
  for (const decl of str.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const val = decl.slice(i + 1).trim();
    if (!prop) continue;
    const key = prop.startsWith('--') ? prop : prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[key] = val;
  }
  if (cache.size > 4000) cache.clear();
  cache.set(str, out);
  return out;
}
