// PLG-031..033: the app side of the engine rules. Loaded lazily (boot.js, the Level menu, the Engine rules window F179); never on the first paint.
// Every rule runs in the engine-rule host (engineHost.js) on a copy and only supplies an input: an order for plain airl, durations, calendars,
// checks, values. A rule that fails falls back to the built-in behaviour and the app says so.
//
//   rulesOf(records) / syncEngineRules(app, registry)      the rules of the enabled records -> engineList.js
//   computePoint(app, point, project, rules)              check.pack / field.calc results (engineList.pointResults)
//   priorityOrder(app, rule) / usePriorityRule(app, rule) the order of a rule (built-in LST on failure) / that order levelled on screen
//   compareRules(app, rules)                               built-in LST and MTS plus every rule, same project: finish, peak, plan hash
//   runPoint(app, rule, extra)                             one run of any other point, with what the window shows and may apply
//   recordUse(project, rule)                               project.ext.PLG.engine with this rule (the version remembers it, PLG-033)
import { runRuleOr, ruleHash, textHash } from './engineHost.ts';
import { wasmHash } from './wasmRule.ts';
import * as P from './rulePoints.ts';
import { setEngineRules, usedRules } from './engineList.js';

export interface EngineRuleEntry {
  key?: string;
  version?: string;
  id?: string;
  name?: string;
  extName?: string;
  author?: string;
  point?: string;
  code?: string;
  wasm?: Uint8Array;
  hash?: string;
  [k: string]: any;
}

export interface EngineRuleMeta {
  key: string;
  id: string;
  version: string;
  hash: string;
  name: string;
  extName: string;
  point: string;
}

const dec = (b: Uint8Array | string): string => (typeof b === 'string' ? b : new TextDecoder().decode(b));
const SEED = 1;

export function rulesOf(records: any[] | null | undefined): EngineRuleEntry[] {
  const out: EngineRuleEntry[] = [];
  for (const r of records || []) {
    if (!r || !r.enabled) continue;
    for (const e of (r.manifest && r.manifest.engine) || []) {
      const b = r.files && r.files[e.file];
      if (!b) continue;
      const wasm = /\.wasm$/i.test(e.file) ? new Uint8Array(b) : null, code = wasm ? '' : dec(b); // PLG-062: a .wasm rule keeps its bytes
      out.push({ key: r.key, version: r.version, id: e.id, name: e.name || e.id, extName: r.manifest.name, author: (r.manifest.author && r.manifest.author.name) || '', point: e.point, code, ...(wasm ? { wasm } : {}), hash: wasm ? wasmHash(wasm) : ruleHash(code) });
    }
  }
  return out;
}

export async function syncEngineRules(app: any, reg: any): Promise<void> { setEngineRules(rulesOf(await reg.list()), app); }

const cpmOf = (app: any, project: any) => (project === app.project && app.baseline ? app.baseline : app.E.solveCPM(project));
const meta = (rule: EngineRuleEntry): EngineRuleMeta => ({ key: rule.key || '', id: rule.id || '', version: rule.version || '', hash: rule.hash || '', name: rule.name || '', extName: rule.extName || '', point: rule.point || '' });

export async function computePoint(app: any, point: string, project: any, rules: EngineRuleEntry[]) {
  const input = P.inputOf(point, project, { cpm: cpmOf(app, project) }), out: Array<{ rule: EngineRuleMeta; ok: boolean; error: string; output: any }> = [];
  for (const rule of rules) {
    const r = await runRuleOr(rule as any, input, null, { seed: SEED });
    out.push({ rule: meta(rule), ok: !r.fallback, error: r.error, output: r.fallback ? null : point === 'check.pack' ? P.checkRows(r.output) : P.fieldValues(r.output) });
  }
  return out;
}

/** { order, fallback, error, ms } on the open project; a failed rule gives the built-in LST order */
export async function priorityOrder(app: any, rule: EngineRuleEntry, project = app.project) {
  const input = P.inputOf('priority.rule', project, { cpm: cpmOf(app, project) });
  const r = await runRuleOr(rule as any, input, null, { seed: SEED });
  return { order: r.fallback ? app.E.makeOrder(project, 'LST') : P.orderOf(input, r.output), fallback: r.fallback, error: r.error, ms: r.ms };
}

export function recordUse(project: any, rule: EngineRuleEntry) {
  const used = usedRules(project).filter((u: any) => !(u.point === rule.point && (rule.point === 'priority.rule' || (u.key === rule.key && u.id === rule.id))));
  const PLG = { ...((project.ext && project.ext.PLG) || {}), engine: [...used, meta(rule)] };
  return { ...project, ext: { ...(project.ext || {}), PLG } };
}

export async function usePriorityRule(app: any, rule: EngineRuleEntry | undefined, tr: (k: string, v?: Record<string, any>) => string) {
  if (!rule) return null;
  const p = app.project, r = await priorityOrder(app, rule, p);
  if (app.project !== p) return null; // the schedule changed meanwhile: drop the answer
  const res = p.activities.length >= 2000 ? await app.levelPlanAsync(r.order, p) : app.safeLevel(r.order, p);
  if (app.project !== p) return null;
  app._opt = null; app._dragCache = {};
  app.runLevel(false, res); // the one undo step: runLevel snapshots the state before the order and the record below change
  if (app.leveled !== res) return r; // could not level (runLevel said why): nothing changed
  app.order = r.order; app.orderRule = 'x:' + rule.key + '/' + rule.id; // also on a fallback (the LST order): the stamp says the rule failed while that order is on screen
  app._extOrder = { ...meta(rule), fallback: r.fallback, error: r.error, orderRule: app.orderRule };
  if (!r.fallback) {
    const label = tr('ws.plgr.used_label', { name: rule.name });
    app.project = recordUse(p, rule); app.setState((s: any) => ({ editRev: (s.editRev || 0) + 1 })); app.pushUpdate('data', label, 'PLG');
  }
  if (r.fallback) app.toastUndo(tr('ws.plgr.fallback', { name: rule.name, error: r.error }), 15000);
  return r;
}

const peakOf = (res: any): number => {
  if (!res || !res.usage) return 0;
  const ids = Object.keys(res.usage), n = ids.length ? res.usage[ids[0]].length : 0;
  let peak = 0;
  for (let t = 0; t < n; t++) { let s = 0; for (const id of ids) s += res.usage[id][t] || 0; if (s > peak) peak = s; }
  return peak;
};
export const planHash = (project: any, res: any): string => textHash(JSON.stringify(project.activities.map((a: any) => [a.id, res.S[a.id], res.F[a.id]])));

/** rows { key, label, builtIn, finish, peak, hash, fallback, error, order }; every plan made the way Level makes it (app.levelPlan) */
export async function compareRules(app: any, rules: EngineRuleEntry[]) {
  const p = app.project, rows: Array<Record<string, any>> = [];
  const add = (key: string, label: string, builtIn: boolean, order: any, extra: Record<string, any> = {}) => {
    const res = app.safeLevel(order, p);
    rows.push({ key, label, builtIn, order, finish: res.ok === false ? null : app.span(res), peak: res.ok === false ? null : peakOf(res), hash: res.ok === false ? '' : planHash(p, res), error: res.ok === false ? res.error : '', ...extra });
  };
  for (const k of ['LST', 'MTS']) add(k, k, true, app.E.makeOrder(p, k));
  for (const rule of rules) { const r = await priorityOrder(app, rule, p); add('x:' + rule.key + '/' + rule.id, rule.name || '', false, r.order, { rule, fallback: r.fallback, error: r.error }); }
  return rows;
}

/** one run of a point other than priority.rule. extra = { text, name } for import.format. Returns { ok, error, view, apply? } */
export async function runPoint(app: any, rule: EngineRuleEntry | undefined, extra: Record<string, any> = {}) {
  if (!rule) return { ok: false, error: 'no rule' };
  const p = app.project, cpm = cpmOf(app, p), point = rule.point || '';
  let strategies: any = null;
  if (point === 'objective') { const { generateStrategies } = await import('../workspace/logic/generate.js'); strategies = generateStrategies(p, { seed: 12, maxCombos: 60 }).strategies || []; }
  const input = point === 'import.format' ? P.inputOf(point, p, extra) : P.inputOf(point, p, { cpm, day0: app.day0ISO ? app.day0ISO() : '', strategies });
  const r = await runRuleOr(rule as any, input, null, { seed: SEED });
  if (r.fallback) return { ok: false, error: r.error, status: r.status };
  const o = r.output;
  if (point === 'check.pack') return { ok: true, view: { rows: P.checkRows(o) } };
  if (point === 'field.calc') return { ok: true, view: { field: P.fieldValues(o) } };
  if (point === 'calendar.pack') { const c = P.calendarsOf(p, o, { day0: app.day0ISO(), makeCalendar: app.E.makeCalendar }); return { ok: true, view: { calendars: o.calendars }, project: recordUse(c.project, rule) }; }
  if (point === 'duration.model') { const d = P.durationProposal(p, o); return { ok: true, view: { rows: d.rows }, project: d.rows.length ? recordUse(d.project, rule) : null }; }
  if (point === 'risk.model') { const { simulate } = await import('../analysis/risk/mc.js'); return { ok: true, view: { risk: P.riskSummary(simulate(p, P.riskConfig(o), { iterations: 1000, seed: 7 })), modelled: Object.keys(o.inputs).length } }; }
  if (point === 'cost.rule') return { ok: true, view: { cost: P.costRollup(p, o) } };
  if (point === 'objective') return { ok: true, view: { ranked: P.rankStrategies(strategies, o).slice(0, 8) } };
  if (point === 'import.format') return { ok: true, view: { imported: o.project.activities.length }, imported: P.projectOf(o, { makeCalendar: app.E.makeCalendar, name: extra.name }) };
  if (point === 'export.format') return { ok: true, view: { file: { name: o.name, bytes: o.text.length } }, file: P.exportFileOf(o) };
  return { ok: false, error: 'unknown point ' + point };
}
