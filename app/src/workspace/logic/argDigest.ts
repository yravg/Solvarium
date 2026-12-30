// Stable 64-bit digest of a command call (name, positional and named arguments), used by the command registry and access checks.
export interface DigestEntry { name: string }
export interface DigestState { pos?: unknown[]; opts?: Record<string, unknown> }
export function argDigest(entry: DigestEntry, st: DigestState): string {
  const text = entry.name + '(' + (st.pos || []).join('|') + ';' + Object.entries(st.opts || {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => k + '=' + v).join('|') + ')';
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0; h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0; }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}
