// PRD US-DG02 float diagnostics: negative float grouped by magnitude, and the float impact of every hard constraint.
// Reads the normalised schedule of schedule.js (working days on each activity's own calendar); never edits the project.
import { solveCPM } from '../../engine/engine.js';
import { requireAnalysisWasm, wasmFloatDiag } from '../../engine/analysisWasmBridge.ts';
import { scheduleOf, population, HARD } from './schedule.ts';

export interface NegFloatGroupDef {
  key: string;
  lbl: string;
  min: number;
  max: number;
}

export interface NegFloatRow {
  id: string;
  name: string;
  wbs: string;
  tfWd: number;
}

export interface NegFloatGroup {
  key: string;
  lbl: string;
  n: number;
  ids: string[];
  rows: NegFloatRow[];
}

export interface NegativeFloatGroupsResult {
  total: number;
  groups: NegFloatGroup[];
  worst: number | null;
}

export interface ConstraintFloatRow {
  id: string;
  name: string;
  wbs: string;
  types: string;
  tfWd: number | null;
  relaxedWd: number | null;
  gainWd: number | null;
}

export interface ConstraintFloatResult {
  total: number;
  cap: number;
  capped: boolean;
  rows: ConstraintFloatRow[];
}

export interface FloatDiagSchedule {
  cpm: unknown;
  project: { activities: Array<{ id: string; cstr?: { type?: string } | null; cstr2?: { type?: string } | null; [k: string]: unknown }>; [k: string]: unknown };
  byId?: Map<string, { tfWd?: number | null }>;
  [k: string]: unknown;
}

interface PopActivity {
  id: string;
  name: string;
  wbs: string;
  tfWd: number | null;
  es?: number | null;
  hard?: boolean;
  cstr: Array<{ type: string }>;
}

// Negative-float magnitude groups, most severe last. `min` / `max` are inclusive working-day bounds on TF.
export const NEG_GROUPS: NegFloatGroupDef[] = [
  { key: 'g1', lbl: '−1 … −5', min: -5, max: -1 },
  { key: 'g2', lbl: '−6 … −20', min: -20, max: -6 },
  { key: 'g3', lbl: '< −20', min: -Infinity, max: -21 },
];

/** Incomplete normal activities with TF < 0, grouped by magnitude. Each group lists its activities worst first.
 * Returns { total, groups: [{ key, lbl, n, ids, rows:[{ id, name, wbs, tfWd }] }], worst } (worst = most negative TF or null). */
export function negativeFloatGroups(s: FloatDiagSchedule | null | undefined): NegativeFloatGroupsResult {
  if (!s) return { total: 0, groups: NEG_GROUPS.map((g) => ({ key: g.key, lbl: g.lbl, n: 0, ids: [], rows: [] })), worst: null };
  if (s.cpm && s.project && !(s.cpm as { minuteView?: boolean }).minuteView) {
    const empty = { total: 0, groups: NEG_GROUPS.map((g) => ({ key: g.key, lbl: g.lbl, n: 0, ids: [], rows: [] })), worst: null };
    return requireAnalysisWasm('negativeFloatGroups', wasmFloatDiag(s.project, 0), { ok: true, negativeFloat: empty, constraintFloat: { total: 0, cap: 0, capped: false, rows: [] } }).negativeFloat;
  }
  const pop = (population(s) as PopActivity[]);
  const neg = s.cpm ? pop.filter((a): a is PopActivity & { tfWd: number } => a.tfWd != null && a.tfWd < 0).sort((x, y) => x.tfWd - y.tfWd || (x.id < y.id ? -1 : 1)) : [];
  const groups: NegFloatGroup[] = NEG_GROUPS.map((g) => {
    const rows: NegFloatRow[] = neg.filter((a) => a.tfWd >= g.min && a.tfWd <= g.max).map((a) => ({ id: a.id, name: a.name, wbs: a.wbs, tfWd: a.tfWd }));
    return { key: g.key, lbl: g.lbl, n: rows.length, ids: rows.map((r) => r.id), rows };
  });
  // Fractional negative float between 0 and -1 (not on the integer day grid) belongs to the first group.
  const placed = new Set(groups.flatMap((g) => g.ids));
  const frac = neg.filter((a) => !placed.has(a.id));
  if (frac.length) { const g = groups[0]; for (const a of frac) { g.rows.push({ id: a.id, name: a.name, wbs: a.wbs, tfWd: a.tfWd }); g.ids.push(a.id); } g.n = g.rows.length; }
  return { total: neg.length, groups, worst: neg.length ? neg[0].tfWd : null };
}

// Re-solving the CPM once per hard constraint is the cost; above this many constraints only the first are re-solved and
// the table says so (the same ceiling the clean-up proposals use for their per-proposal gain).
export const CONSTRAINT_CAP = 40;

/** Every hard-constrained incomplete activity with its TF and the TF with that one constraint relaxed.
 * Relaxing removes the hard constraint(s) of that activity only (soft ones stay) and re-solves the CPM once.
 * Returns { total, cap, capped, rows:[{ id, name, wbs, types, tfWd, relaxedWd, gainWd }] }; relaxedWd / gainWd are null past the cap
 * or when the relaxed network does not solve. */
export function constraintFloat(s: FloatDiagSchedule | null | undefined, { cap = CONSTRAINT_CAP }: { cap?: number } = {}): ConstraintFloatResult {
  if (!s) return { total: 0, cap, capped: false, rows: [] };
  if (s.cpm && s.project && !(s.cpm as { minuteView?: boolean }).minuteView) {
    const emptyNeg = { total: 0, groups: NEG_GROUPS.map((g) => ({ key: g.key, lbl: g.lbl, n: 0, ids: [], rows: [] })), worst: null };
    return requireAnalysisWasm('constraintFloat', wasmFloatDiag(s.project, cap), { ok: true, negativeFloat: emptyNeg, constraintFloat: { total: 0, cap, capped: false, rows: [] } }).constraintFloat;
  }
  const hard = (population(s) as PopActivity[]).filter((a) => a.hard).sort((x, y) => (x.es ?? 0) - (y.es ?? 0) || (x.id < y.id ? -1 : 1));
  const rows: ConstraintFloatRow[] = hard.map((a, i) => {
    const types = a.cstr.filter((c) => HARD.has(c.type)).map((c) => c.type).join(' ');
    const row: ConstraintFloatRow = { id: a.id, name: a.name, wbs: a.wbs, types, tfWd: a.tfWd, relaxedWd: null, gainWd: null };
    if (!s.cpm || i >= cap) return row;
    const relaxed = {
      ...s.project,
      activities: s.project.activities.map((x) => {
        if (x.id !== a.id) return x;
        const keep = (c: { type?: string } | null | undefined) => (c && c.type && !HARD.has(c.type) ? c : null);
        return { ...x, cstr: keep(x.cstr), cstr2: keep(x.cstr2) };
      }),
    };
    const cpm = solveCPM(relaxed) as { ok?: boolean };
    if (!cpm.ok) return row;
    const r = (scheduleOf(relaxed, cpm) as { byId: Map<string, { tfWd?: number | null }> }).byId.get(a.id);
    if (r && r.tfWd != null) { row.relaxedWd = r.tfWd; row.gainWd = a.tfWd == null ? null : r.tfWd - a.tfWd; }
    return row;
  });
  return { total: rows.length, cap, capped: rows.length > cap, rows };
}
