// Composer membership follows the open project (UX-019): the reports bag survives tab switches AND
// project switches alike, so an inclusion tick or a chosen report made under one project used to follow
// the user into the next project's session - "Build pack" then composed another project's membership.
// Membership lives under a per-project slot of the bag instead, keyed like every other per-project store
// here (session project id, 'demo' for the built-in demos, else the project name). Pure, no React.
export interface PackMembership { sel: string[]; pick: string }

const codes = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === 'string') : []);

// One project's stored slot, normalized: junk (a corrupt map, a non-string key) reads as an empty composer.
function slotOf(bag: Record<string, any> | null | undefined, key: string): PackMembership {
  const m = bag && typeof bag === 'object' ? (bag as Record<string, any>).members : null;
  const s = m && typeof m === 'object' ? m[key] : null;
  return { sel: codes(s && s.sel), pick: s && typeof s.pick === 'string' ? s.pick : '' };
}

// The membership one project owns inside the reports bag; every project composes its own pack.
export function memberOf(bag: Record<string, any> | null | undefined, key: string): PackMembership {
  return slotOf(bag, key);
}

// A new bag shape with this project's slot patched; the other projects' slots travel untouched, and the
// input bag is never mutated (the setAn merge replaces the whole members map with the returned shape).
export function withMember(bag: Record<string, any> | null | undefined, key: string, patch: Partial<PackMembership>): Record<string, any> {
  const cur = slotOf(bag, key);
  const next: PackMembership = {
    sel: Array.isArray(patch.sel) ? codes(patch.sel) : cur.sel,
    pick: typeof patch.pick === 'string' ? patch.pick : cur.pick,
  };
  const m = bag && typeof bag === 'object' ? (bag as Record<string, any>).members : null;
  const slots = m && typeof m === 'object' ? m : {};
  return { ...(bag || {}), members: { ...slots, [key]: next } };
}