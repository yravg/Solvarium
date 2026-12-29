// XLG-2 standard installation sequence check (port target RS-XLG.1, crate solvarium-xlg `sequence`).
//   phaseOf(label) -> 'REMOVE' | 'HYDRO' | 'TIEIN' | 'PIPELAY' | 'PAINT' | 'HKP' | 'JKT' | 'TS' | null
//   platformOf(label, platforms) -> code | null
//   sequenceCheck({ acts, platforms, rules, exceptions }) -> { violations, checked }
// Refuses (throws): an act without a string id / label or with non-integer start / end, a rule naming an unknown phase, a gap that is not a whole number >= 0.

import { wasmXlgSequenceCheck } from '../../engine/analysisWasmBridge.ts';

export type SequencePhase = 'REMOVE' | 'HYDRO' | 'TIEIN' | 'PIPELAY' | 'PAINT' | 'HKP' | 'JKT' | 'TS';

export interface SequenceRule {
  before: SequencePhase | string;
  after: SequencePhase | string;
  gap?: number | null;
}

export interface SequenceException extends SequenceRule {
  platform: string;
  skip?: boolean;
}

export interface SequencePlatform {
  code: string;
  donor?: string | null;
}

export interface SequenceActivity {
  id: string;
  label: string;
  start: number;
  end: number;
}

export interface SequenceViolation {
  platform: string;
  before: { id: string; phase: string; end: number };
  after: { id: string; phase: string; start: number };
  overlap: number;
  gap: number;
}

export interface SequenceCheckResult {
  violations: SequenceViolation[];
  checked: { acts: number; skipped: number };
}

export const PHASES: readonly SequencePhase[] = ['REMOVE', 'HYDRO', 'TIEIN', 'PIPELAY', 'PAINT', 'HKP', 'JKT', 'TS'];
export const DEFAULT_RULES: SequenceRule[] = [
  { before: 'REMOVE', after: 'JKT' }, { before: 'JKT', after: 'TS' }, { before: 'TS', after: 'HKP' }, { before: 'HKP', after: 'PAINT' },
  { before: 'PIPELAY', after: 'HYDRO' }, { before: 'PIPELAY', after: 'TIEIN' },
];

const alnum = (c: string | undefined): boolean => c !== undefined && /[A-Za-z0-9]/.test(c);
const lowAlnum = (c: string | undefined): boolean => c !== undefined && /[a-z0-9]/.test(c);
const lower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
// `word` bounded by non-alphanumerics on both sides, anywhere in `s` (both lowercase)
function hasWord(s: string, word: string): boolean {
  for (let i = s.indexOf(word); i >= 0; i = s.indexOf(word, i + 1)) if (!alnum(s[i - 1]) && !alnum(s[i + word.length])) return true;
  return false;
}
const KEYS: Record<SequencePhase, (l: string) => boolean> = {
  REMOVE: (l) => l.includes('remov'),
  HYDRO: (l) => l.includes('hydro'),
  TIEIN: (l) => l.includes('tie-in') || l.includes('tie in') || l.includes('tiein'),
  PIPELAY: (l) => l.includes('pipelay') || l.includes('pipe lay'),
  PAINT: (l) => l.includes('paint'),
  HKP: (l) => l.includes('hook up') || l.includes('hookup') || l.includes('hook-up') || hasWord(l, 'hkp'),
  JKT: (l) => l.includes('jacket') || l.includes('jkt'),
  TS: (l) => l.includes('topside') || hasWord(l, 'ts'),
};

export function phaseOf(label: unknown): SequencePhase | null {
  const l = lower(String(label));
  return PHASES.find((p) => KEYS[p](l)) || null;
}

interface PlatformToken {
  tok: string;
  code: string;
  rank: number;
  i: number;
}

function tokens(platforms: SequencePlatform[]): PlatformToken[] {
  const out: PlatformToken[] = [];
  platforms.forEach((p, i) => {
    if (p.code) out.push({ tok: p.code, code: p.code, rank: 0, i });
    if (p.donor) out.push({ tok: p.donor, code: p.code, rank: 1, i });
  });
  return out.sort((a, b) => b.tok.length - a.tok.length || a.rank - b.rank || a.i - b.i);
}
function platformBy(label: string, toks: PlatformToken[]): string | null {
  for (const t of toks) {
    for (let i = label.indexOf(t.tok); i >= 0; i = label.indexOf(t.tok, i + 1)) {
      if (!alnum(label[i - 1]) && !lowAlnum(label[i + t.tok.length])) return t.code;
    }
  }
  return null;
}
export const platformOf = (label: unknown, platforms: SequencePlatform[]): string | null => platformBy(String(label), tokens(platforms));

const badGap = (g: unknown): boolean => g != null && !(Number.isInteger(g) && (g as number) >= 0);
export function sequenceCheck({ acts, platforms, rules = DEFAULT_RULES, exceptions = [] }: { acts: SequenceActivity[]; platforms: SequencePlatform[]; rules?: SequenceRule[]; exceptions?: SequenceException[] }): SequenceCheckResult {
  for (const r of [...rules, ...exceptions]) {
    if (!(PHASES as readonly string[]).includes(r.before) || !(PHASES as readonly string[]).includes(r.after)) throw new Error(`sequenceCheck: unknown phase in rule ${r.before} -> ${r.after}`);
    if (badGap(r.gap)) throw new Error(`sequenceCheck: bad gap ${JSON.stringify(r.gap)} in rule ${r.before} -> ${r.after}`);
  }
  const toks = tokens(platforms);
  const pfCodes: string[] = [];
  const order = new Map<string, number>();
  platforms.forEach((p) => { if (!order.has(p.code)) { order.set(p.code, pfCodes.length); pfCodes.push(p.code); } });
  const phaseIdx = new Map<string, number>(PHASES.map((p, i) => [p, i]));
  const na = acts.length;
  const actPf = new Int32Array(na), actPhase = new Int32Array(na), actStart = new Int32Array(na), actEnd = new Int32Array(na);
  for (let i = 0; i < na; i++) {
    const a = acts[i];
    if (typeof a.id !== 'string' || typeof a.label !== 'string' || !Number.isInteger(a.start) || !Number.isInteger(a.end)) throw new Error(`sequenceCheck: bad act ${JSON.stringify(a.id)}`);
    const ph = phaseOf(a.label), pf = ph && platformBy(a.label, toks);
    actPf[i] = pf ? (order.get(pf) ?? -1) : -1;
    actPhase[i] = ph ? (phaseIdx.get(ph) ?? -1) : -1;
    actStart[i] = a.start;
    actEnd[i] = a.end;
  }
  const sortedIds = acts.map((a, i) => ({ id: a.id, i })).sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : x.i - y.i));
  const actIdRank = new Uint32Array(na);
  for (let r = 0; r < na; r++) actIdRank[sortedIds[r].i] = r;
  const nr = rules.length;
  const rBefore = new Uint8Array(nr), rAfter = new Uint8Array(nr), rGap = new Int32Array(nr);
  for (let i = 0; i < nr; i++) { rBefore[i] = phaseIdx.get(rules[i].before)!; rAfter[i] = phaseIdx.get(rules[i].after)!; rGap[i] = rules[i].gap || 0; }
  const ne = exceptions.length;
  const ePf = new Int32Array(ne), eBefore = new Uint8Array(ne), eAfter = new Uint8Array(ne), eSkip = new Uint8Array(ne), eGap = new Int32Array(ne);
  for (let i = 0; i < ne; i++) {
    ePf[i] = order.get(exceptions[i].platform) ?? -1;
    eBefore[i] = phaseIdx.get(exceptions[i].before)!;
    eAfter[i] = phaseIdx.get(exceptions[i].after)!;
    eSkip[i] = exceptions[i].skip ? 1 : 0;
    eGap[i] = exceptions[i].gap != null ? exceptions[i].gap! : -1;
  }
  const wSeq = wasmXlgSequenceCheck(pfCodes.length, actPf, actPhase, actStart, actEnd, actIdRank, rBefore, rAfter, rGap, ePf, eBefore, eAfter, eSkip, eGap);
  if (wSeq) {
    const violations: SequenceViolation[] = [];
    for (let k = 2; k + 5 < wSeq.length; k += 6) {
      const pf = pfCodes[wSeq[k]], r = rules[wSeq[k + 1]], b = acts[wSeq[k + 2]], a = acts[wSeq[k + 3]];
      violations.push({ platform: pf, before: { id: b.id, phase: r.before, end: b.end }, after: { id: a.id, phase: r.after, start: a.start }, overlap: wSeq[k + 4], gap: wSeq[k + 5] });
    }
    return { violations, checked: { acts: wSeq[0], skipped: wSeq[1] } };
  }
  const by = new Map<string, Map<SequencePhase, SequenceActivity[]>>();
  let skipped = 0;
  for (let i = 0; i < na; i++) {
    const a = acts[i];
    if (actPf[i] < 0 || actPhase[i] < 0) { skipped++; continue; }
    const pf = pfCodes[actPf[i]], phase = PHASES[actPhase[i]];
    if (!by.has(pf)) by.set(pf, new Map());
    const m = by.get(pf)!; if (!m.has(phase)) m.set(phase, []);
    m.get(phase)!.push(a);
  }
  const idCmp = (x: SequenceActivity, y: SequenceActivity): number => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);
  const violations: SequenceViolation[] = [];
  for (const pf of [...by.keys()].sort((x, y) => (order.get(x) ?? 0) - (order.get(y) ?? 0))) {
    const m = by.get(pf)!;
    for (const r of rules) {
      const B = m.get(r.before as SequencePhase), A = m.get(r.after as SequencePhase);
      if (!B || !A) continue;
      const x = exceptions.find((e) => e.platform === pf && e.before === r.before && e.after === r.after);
      if (x && x.skip) continue;
      const gap = (x && x.gap != null ? x.gap : r.gap) || 0;
      const b = B.reduce((best, cur) => (cur.end > best.end || (cur.end === best.end && idCmp(cur, best) < 0) ? cur : best));
      const a = A.reduce((best, cur) => (cur.start < best.start || (cur.start === best.start && idCmp(cur, best) < 0) ? cur : best));
      if (a.start < b.end + gap) violations.push({ platform: pf, before: { id: b.id, phase: r.before, end: b.end }, after: { id: a.id, phase: r.after, start: a.start }, overlap: b.end + gap - a.start, gap });
    }
  }
  return { violations, checked: { acts: acts.length - skipped, skipped } };
}
