// Parse a CSS declaration string ("left:3px; top:4px") into a React style
// object. The scheduling logic computes many bar/label styles as strings
// (exactly as the prototype did); this keeps that code untouched.
const cache = new Map();

export default function sx(str) {
  if (!str) return undefined;
  const hit = cache.get(str);
  if (hit) return hit;
  const out = {};
  for (const decl of str.split(';')) {
    const i = decl.indexOf(':');
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    const val = decl.slice(i + 1).trim();
    if (!prop) continue;
    const key = prop.startsWith('--') ? prop : prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[key] = val;
  }
  if (cache.size > 4000) cache.clear();
  cache.set(str, out);
  return out;
}
