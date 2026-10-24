// XLG-2 standard installation sequence check (port target RS-XLG.1, crate solvarium-xlg `sequence`).
//   phaseOf(label) -> 'REMOVE' | 'HYDRO' | 'TIEIN' | 'PIPELAY' | 'PAINT' | 'HKP' | 'JKT' | 'TS' | null
//   platformOf(label, platforms) -> code | null
//   sequenceCheck({ acts, platforms, rules, exceptions }) -> { violations, checked }
// Input:  acts = [{ id, label, start, end }] (engine days, end exclusive), platforms = [{ code, donor }] (donor = the platform a
//         topside / jacket is taken from, or null), rules = [{ before, after, gap }] over phase keys (default DEFAULT_RULES; gap = the
//         least whole days from the before end to the after start, default 0), exceptions = [{ platform, before, after, skip, gap }]
//         (F145: on that platform the rule is not judged when skip is true, else the exception's gap holds; default none, first match wins).
// Output: { violations: [{ platform, before: { id, phase, end }, after: { id, phase, start }, overlap, gap }],
//           checked: { acts, skipped } }   (key order as written; violations sorted by platform order, then rule order)
// Per platform and rule: the `before` activity that ends last against the `after` activity that starts first (ties: lower id);
// a violation when after.start < before.end + gap, overlap = before.end + gap - after.start (days). A platform with no activity of
// one of the two phases is not judged. An activity with no platform or no phase is skipped (counted in checked.skipped).
// Labels: phase keywords on the ASCII-lowercased label, checked in PHASES order (removal first: "Remove TS & JKT" is a removal);
// a platform is its code or its donor's code (a removal names the donor) as a case-sensitive token, longest token first,
// code before donor at equal length; a token is not preceded by [A-Za-z0-9] and not followed by [a-z0-9] ("PFAAJKT" matches).
// Refuses (throws): an act without a string id / label or with non-integer start / end, a rule naming an unknown phase, a gap that is not a whole number >= 0.

export const PHASES = ['REMOVE', 'HYDRO', 'TIEIN', 'PIPELAY', 'PAINT', 'HKP', 'JKT', 'TS'];
export const DEFAULT_RULES = [
  { before: 'REMOVE', after: 'JKT' }, { before: 'JKT', after: 'TS' }, { before: 'TS', after: 'HKP' }, { before: 'HKP', after: 'PAINT' },
  { before: 'PIPELAY', after: 'HYDRO' }, { before: 'PIPELAY', after: 'TIEIN' },
];

const alnum = (c) => c !== undefined && /[A-Za-z0-9]/.test(c);
const lowAlnum = (c) => c !== undefined && /[a-z0-9]/.test(c);
const lower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
// `word` bounded by non-alphanumerics on both sides, anywhere in `s` (both lowercase)
function hasWord(s, word) {
  for (let i = s.indexOf(word); i >= 0; i = s.indexOf(word, i + 1)) if (!alnum(s[i - 1]) && !alnum(s[i + word.length])) return true;
  return false;
}
const KEYS = {
  REMOVE: (l) => l.includes('remov'),
  HYDRO: (l) => l.includes('hydro'),
  TIEIN: (l) => l.includes('tie-in') || l.includes('tie in') || l.includes('tiein'),
  PIPELAY: (l) => l.includes('pipelay') || l.includes('pipe lay'),
  PAINT: (l) => l.includes('paint'),
  HKP: (l) => l.includes('hook up') || l.includes('hookup') || l.includes('hook-up') || hasWord(l, 'hkp'),
  JKT: (l) => l.includes('jacket') || l.includes('jkt'),
  TS: (l) => l.includes('topside') || hasWord(l, 'ts'),
};

export function phaseOf(label) {
  const l = lower(String(label));
  return PHASES.find((p) => KEYS[p](l)) || null;
}

function tokens(platforms) {
  const out = [];
  platforms.forEach((p, i) => {
    if (p.code) out.push({ tok: p.code, code: p.code, rank: 0, i });
    if (p.donor) out.push({ tok: p.donor, code: p.code, rank: 1, i });
  });
  return out.sort((a, b) => b.tok.length - a.tok.length || a.rank - b.rank || a.i - b.i);
}
function platformBy(label, toks) {
  for (const t of toks) {
    for (let i = label.indexOf(t.tok); i >= 0; i = label.indexOf(t.tok, i + 1)) {
      if (!alnum(label[i - 1]) && !lowAlnum(label[i + t.tok.length])) return t.code;
    }
  }
  return null;
}
export const platformOf = (label, platforms) => platformBy(String(label), tokens(platforms));

const badGap = (g) => g != null && !(Number.isInteger(g) && g >= 0);
export function sequenceCheck({ acts, platforms, rules = DEFAULT_RULES, exceptions = [] }) {
  for (const r of [...rules, ...exceptions]) {
    if (!PHASES.includes(r.before) || !PHASES.includes(r.after)) throw new Error(`sequenceCheck: unknown phase in rule ${r.before} -> ${r.after}`);
    if (badGap(r.gap)) throw new Error(`sequenceCheck: bad gap ${JSON.stringify(r.gap)} in rule ${r.before} -> ${r.after}`);
  }
  const toks = tokens(platforms);
  const order = new Map(); platforms.forEach((p, i) => { if (!order.has(p.code)) order.set(p.code, i); });
  const by = new Map(); // platform -> phase -> [act]
  let skipped = 0;
  for (const a of acts) {
    if (typeof a.id !== 'string' || typeof a.label !== 'string' || !Number.isInteger(a.start) || !Number.isInteger(a.end)) throw new Error(`sequenceCheck: bad act ${JSON.stringify(a.id)}`);
    const phase = phaseOf(a.label), pf = phase && platformBy(a.label, toks);
    if (!pf) { skipped++; continue; }
    if (!by.has(pf)) by.set(pf, new Map());
    const m = by.get(pf); if (!m.has(phase)) m.set(phase, []);
    m.get(phase).push(a);
  }
  const idCmp = (x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  const violations = [];
  for (const pf of [...by.keys()].sort((x, y) => order.get(x) - order.get(y))) {
    const m = by.get(pf);
    for (const r of rules) {
      const B = m.get(r.before), A = m.get(r.after);
      if (!B || !A) continue;
      const x = exceptions.find((e) => e.platform === pf && e.before === r.before && e.after === r.after);
      if (x && x.skip) continue;
      const gap = (x && x.gap != null ? x.gap : r.gap) || 0;
      const b = B.reduce((best, x) => (x.end > best.end || (x.end === best.end && idCmp(x, best) < 0) ? x : best));
      const a = A.reduce((best, x) => (x.start < best.start || (x.start === best.start && idCmp(x, best) < 0) ? x : best));
      if (a.start < b.end + gap) violations.push({ platform: pf, before: { id: b.id, phase: r.before, end: b.end }, after: { id: a.id, phase: r.after, start: a.start }, overlap: b.end + gap - a.start, gap });
    }
  }
  return { violations, checked: { acts: acts.length - skipped, skipped } };
}
