// Rules of credit and quantity progress (WF-T13: CONTROL-12 progress measurement system, UPDATE-14 installed quantities to % complete).
// A rule of credit splits an activity's physical % into weighted steps (piping: erect 60 / weld 30 / test 10): the % complete is the sum of
// each step's weight times the share of that step done. A quantity line (120 of 300 m3) is installed / total. Pure: no React, no storage, no engine.
//
// Contract
//   parseCreditRule(text) -> { ok: true, key, steps: [{ name, w }] } | { ok: false, reason }
//     text "piping: erect 60, weld 30, test 10" (":" or "=" after the key; weights as numbers or "60%"); the weights must add up to 100
//   creditPct(steps, done) -> number   done: { [step name, lower case]: share 0..1 }; sum of w x share, rounded to 0.1; an unknown step counts 0
//   parseStepsDone(text, steps) -> { done, unknown: [text] }   "erect, weld 50%" -> { erect: 1, weld: 0.5 }; "all" -> every step 1
//   qtyPct(installed, total) -> number | null   installed / total x 100, rounded to 0.1, capped at 100; null without a positive total
//   plannedQty(project, a) -> number | null    the activity's planned quantity: a.qty, else the F34 planned volume (ext.F34.plan[id].vol)
//   rulesOf(project) -> { [key]: steps }        the rules set on the project (ext.credit, saved with every version)
//   withCreditRule(project, key, steps) -> project   a new project with the rule on ext.credit (the Accept path commits it as one step)
//   ruleFor(project, a, discipline = '') -> { key, steps } | null   the rule whose key is a word of the activity's discipline, WBS, name or codes
//   rowPct(row, project, a, discipline) -> { pct, basis } | null   a reported row without a % but with a quantity or steps -> its % and the basis
//     (row: { qty?, qtyTotal?, steps? }); null when the row already carries a % or nothing converts
// Refusals: nothing throws; bad input answers ok: false or null.

import { wasmProgressCreditBatch, wasmProgressQtyPctBatch } from '../../engine/analysisWasmBridge.ts';

export interface CreditStep {
  name: string;
  w: number;
}

export type ParseCreditRuleResult =
  | { ok: true; key: string; steps: CreditStep[] }
  | { ok: false; reason: string };

export interface ParseStepsDoneResult {
  done: Record<string, number>;
  unknown: string[];
}

export interface CreditActivityLike {
  id: string;
  name?: string;
  wbs?: string;
  qty?: number | string | null;
  codes?: string[];
}

export interface CreditProjectLike {
  ext?: {
    credit?: Record<string, CreditStep[]>;
    F34?: { plan?: Record<string, { vol?: number | string | null }> };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface CreditRowInput {
  pct?: number | null;
  qty?: number | string | null;
  qtyTotal?: number | string | null;
  steps?: string | null;
}

export interface RowPctResult {
  pct: number;
  basis: string;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const low = (s: unknown): string => String(s == null ? '' : s).trim().toLowerCase();

export function parseCreditRule(text: unknown): ParseCreditRuleResult {
  const m = /^\s*(?:rules?\s+of\s+credit\s+(?:for\s+)?)?([a-z][\w &/-]{0,40}?)\s*[:=]\s*(.+)$/i.exec(String(text || ''));
  if (!m) return { ok: false, reason: 'write it as "piping: erect 60, weld 30, test 10"' };
  const steps: CreditStep[] = [];
  for (const part of m[2].split(/[,;/]|\band\b/i).map(x => x.trim()).filter(Boolean)) {
    const s = /^([a-z][\w &-]*?)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*%?$/i.exec(part);
    if (!s) return { ok: false, reason: `"${part}" is not a step and a weight` };
    if (steps.some(x => x.name === low(s[1]))) return { ok: false, reason: `step "${s[1]}" is named twice` };
    steps.push({ name: low(s[1]), w: +s[2] });
  }
  if (steps.length < 2) return { ok: false, reason: 'a rule of credit needs at least two steps' };
  const sum = steps.reduce((t, s) => t + s.w, 0);
  if (Math.abs(sum - 100) > 0.01) return { ok: false, reason: `the weights add up to ${r1(sum)}, not 100` };
  return { ok: true, key: low(m[1]), steps };
}

export function creditPct(steps: CreditStep[] | null | undefined, done?: Record<string, number> | null): number {
  const d = done || {}, list = steps || [];
  if (list.length >= 4) {
    const off = new Uint32Array([0, list.length]);
    const w = new Float64Array(list.length), dv = new Float64Array(list.length);
    for (let i = 0; i < list.length; i++) { w[i] = list[i].w; dv[i] = +d[list[i].name] || 0; }
    const res = wasmProgressCreditBatch(off, w, dv);
    if (res) return res[0];
  }
  return r1(list.reduce((t, s) => t + s.w * Math.max(0, Math.min(1, +d[s.name] || 0)), 0));
}

export function parseStepsDone(text: unknown, steps: CreditStep[] | null | undefined): ParseStepsDoneResult {
  const done: Record<string, number> = {}, unknown: string[] = [], names = (steps || []).map(s => s.name), t = low(text);
  if (/^(?:all|every step|complete[d]?|done)$/.test(t)) { for (const n of names) done[n] = 1; return { done, unknown }; }
  for (const part of t.split(/[,;+]|\band\b/).map(x => x.trim()).filter(Boolean)) {
    const m = /^([a-z][\w &-]*?)\s*(?:(\d+(?:\.\d+)?)\s*%)?(?:\s+(?:done|complete[d]?))?$/.exec(part);
    const name = m && names.find(n => n === m[1].trim());
    if (!name || !m) { unknown.push(part); continue; }
    done[name] = m[2] != null ? +m[2] / 100 : 1;
  }
  return { done, unknown };
}

export function qtyPct(installed: unknown, total: unknown): number | null {
  const i = Number(installed), t = Number(total);
  if (!Number.isFinite(i) || !Number.isFinite(t) || t <= 0 || i < 0) return null;
  const w = wasmProgressQtyPctBatch(new Float64Array([i]), new Float64Array([t]));
  if (w) return Number.isFinite(w[0]) ? w[0] : null;
  return Math.min(100, r1((i / t) * 100));
}

export function plannedQty(project: CreditProjectLike | null | undefined, a: CreditActivityLike | null | undefined): number | null {
  if (!a) return null;
  if (a.qty != null && Number.isFinite(+a.qty) && +a.qty > 0) return +a.qty;
  const f = project && project.ext && project.ext.F34 && project.ext.F34.plan && project.ext.F34.plan[a.id];
  return f && f.vol != null && Number.isFinite(+f.vol) && +f.vol > 0 ? +f.vol : null;
}

export const rulesOf = (project: CreditProjectLike | null | undefined): Record<string, CreditStep[]> =>
  (project && project.ext && project.ext.credit) || {};

export const withCreditRule = <T extends CreditProjectLike>(project: T, key: string, steps: CreditStep[]): T => ({
  ...project,
  ext: { ...(project.ext || {}), credit: { ...rulesOf(project), [low(key)]: steps.map(s => ({ name: s.name, w: s.w })) } },
});

export function ruleFor(
  project: CreditProjectLike | null | undefined,
  a: CreditActivityLike | null | undefined,
  discipline = '',
): { key: string; steps: CreditStep[] } | null {
  const rules = rulesOf(project), words = low([discipline, a && a.wbs, a && a.name, ...((a && a.codes) || [])].join(' '));
  for (const [key, steps] of Object.entries(rules)) if (new RegExp('(^|[^a-z])' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z]|$)').test(words)) return { key, steps };
  return null;
}

export function rowPct(
  row: CreditRowInput | null | undefined,
  project: CreditProjectLike | null | undefined,
  a: CreditActivityLike | null | undefined,
  discipline = '',
): RowPctResult | null {
  if (!row || row.pct != null) return null;
  if (row.qty != null) {
    const total = row.qtyTotal != null ? +row.qtyTotal : plannedQty(project, a), pct = qtyPct(row.qty, total);
    if (pct != null) return { pct, basis: `${row.qty} of ${total} installed${row.qtyTotal != null ? '' : ' (planned quantity of the activity)'}` };
  }
  if (row.steps) {
    const rule = ruleFor(project, a, discipline);
    if (rule) { const s = parseStepsDone(row.steps, rule.steps); if (Object.keys(s.done).length) return { pct: creditPct(rule.steps, s.done), basis: `rule of credit "${rule.key}" (${rule.steps.map(x => x.name + ' ' + x.w).join(' / ')}): ${row.steps}` }; }
  }
  return null;
}
