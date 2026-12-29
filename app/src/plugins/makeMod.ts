// Make a mod (home-hub PRD MOD-009, canvas board HM18 "Make a mod (P1)"): one sentence -> a draft SolvaMod from a small set of offline templates.
// Pure: no React, no DOM, no clock, no worker. A draft is data (manifest + code text); nothing here runs its code. It is installed only
// through the normal .solx consent path (F171), and only then does the mod host run it.
//
//   wantsMakeMod(text)           -> boolean   "make a mod: ...", "create a mod that ...", "buat mod ..."
//   planFromText(text)           -> { ok: true, plan } | { ok: false, code: 'not_make' | 'kind' | 'writes' }
//   coercePlan(x)                -> { ok: true, plan } | { ok: false, code: 'bad_plan', errors }   the trust boundary for a model answer or window props
//   planFromModel(raw)           -> the plan in a model's text answer (first {...}), coerced; null when it is not one
//   draftOf(plan)                -> { plan, manifest, code, flow, scopes, tier, points }   code = { 'mod.js': text }; flow = [{ key, vals }] (ws.mods.*)
//   filesOf(draft)               -> { 'mod.js': Uint8Array }   what writeSolx packs
//   checkDraft(draft)            -> { ok, errors }   validateManifest + the package scan + T0 read-only + the preview view passes the view-tree rules
//   previewOf(draft, data)       -> { view, example, note: { key, vals } }   data = { acts: sol activities.list rows, cpm: sol cpm.current } | null
//                                   computed here from the same rules the worker code follows (test:solvamods runs both and compares)
// Plans (every number an integer in range; one template per plan):
//   band   { template: 'band', metric: 'finish' | 'critical', threshold: 0..365 }   hook cpm.solved; finish: slip past the finish it first saw (wd)
//   slash  { template: 'slash', name, filter: 'critical' | 'longest' | 'float', limit: 1..50 }   /name returns a table
//   panel  { template: 'panel', filter, limit }                                       a Home panel with a list (and a Skedy menu item that opens it)
// ASSUMED: the sol API has no baseline yet, so the finish band compares with the finish it saw on its first run on that schedule.
import { validateManifest, BUILTIN_SLASH } from './manifest.js';
import { modTier, pointsOf } from './modsCore.ts';
import { normalizeView } from './viewTree.ts';
import { scanPackage } from './scan.ts';

export type ModPlan =
  | { template: 'band'; metric: 'finish' | 'critical'; threshold: number }
  | { template: 'slash'; name: string; filter: 'critical' | 'longest' | 'float'; limit: number }
  | { template: 'panel'; filter: 'critical' | 'longest' | 'float'; limit: number };

export interface ModDraft {
  plan: ModPlan;
  manifest: Record<string, any>;
  code: Record<string, string>;
  flow: Array<{ key: string; vals: Record<string, any> }>;
  scopes: string[];
  tier: string;
  points: string[];
}

export const TEMPLATES = ['band', 'slash', 'panel'];
export const METRICS = ['finish', 'critical'];
export const FILTERS = ['critical', 'longest', 'float'];
export const READ_SCOPES = ['project:read', 'schedule:read', 'storage:device'];
const MAKE_RE = /^\s*(?:please\s+|tolong\s+)?(?:make|create|build|draft|write)\s+(?:me\s+)?(?:a\s+|an\s+)?(?:new\s+)?mod\b|^\s*(?:tolong\s+)?buat(?:kan)?\s+(?:sebuah\s+)?mod\b/i;
const WRITES = /\b(shorten|lengthen|delet|remov|commit|edit|renam|reschedul|crash|level|hapus|ubah|perpendek|perpanjang)\w*|\b(add|change|update|set|move)\s+(?:the\s+|a\s+|an\s+|every\s+|all\s+)?(?:durations?|activit(?:y|ies)|dates?|links?|logic|calendars?|finish)\b/i;
const SLASH_NAME = /^[a-z][a-z0-9-]{1,31}$/;
const KEYS: Record<string, string[]> = { band: ['template', 'metric', 'threshold'], slash: ['template', 'name', 'filter', 'limit'], panel: ['template', 'filter', 'limit'] };
const DEFAULT_NAME: Record<string, string> = { critical: 'critical-list', longest: 'longest', float: 'least-float' };
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

export const wantsMakeMod = (text: unknown): boolean => MAKE_RE.test(String(text || ''));

export function coercePlan(x: unknown): { ok: true; plan: ModPlan } | { ok: false; code: 'bad_plan'; errors: string[] } {
  const errors: string[] = [];
  if (!isObj(x) || !TEMPLATES.includes(x.template)) return { ok: false, code: 'bad_plan', errors: ['template must be one of ' + TEMPLATES.join(', ')] };
  for (const k of Object.keys(x)) if (!KEYS[x.template].includes(k)) errors.push('a ' + x.template + ' plan takes no "' + k + '"');
  const plan: Record<string, any> = { template: x.template };
  if (x.template === 'band') {
    plan.metric = x.metric == null ? 'finish' : x.metric;
    plan.threshold = x.threshold == null ? (plan.metric === 'finish' ? 5 : 0) : x.threshold;
    if (!METRICS.includes(plan.metric)) errors.push('metric must be one of ' + METRICS.join(', '));
    if (!int(plan.threshold, 0, 365)) errors.push('threshold must be a whole number of working days, 0 to 365');
  } else {
    plan.filter = x.filter == null ? 'critical' : x.filter;
    plan.limit = x.limit == null ? 10 : x.limit;
    if (!FILTERS.includes(plan.filter)) errors.push('filter must be one of ' + FILTERS.join(', '));
    if (!int(plan.limit, 1, 50)) errors.push('limit must be a whole number, 1 to 50');
    if (x.template === 'slash') {
      plan.name = x.name == null ? DEFAULT_NAME[plan.filter] || 'my-list' : x.name;
      if (typeof plan.name !== 'string' || !SLASH_NAME.test(plan.name)) errors.push('name must be 2 to 32 of a-z 0-9 -, starting with a letter');
      else if (BUILTIN_SLASH.includes(plan.name)) errors.push('"' + plan.name + '" is a built-in command');
    }
  }
  return errors.length ? { ok: false, code: 'bad_plan', errors } : { ok: true, plan: plan as ModPlan };
}

export function planFromText(text: unknown): { ok: true; plan: ModPlan } | { ok: false; code: 'not_make' | 'kind' | 'writes' | 'bad_plan'; errors?: string[] } {
  const t = String(text || '');
  if (!wantsMakeMod(t)) return { ok: false, code: 'not_make' };
  const body = t.replace(MAKE_RE, '').replace(/^\s*[:,-]?\s*(?:that|which|to|yang|untuk)?\s*/i, '');
  if (WRITES.test(body)) return { ok: false, code: 'writes' };
  const named = /(?:^|\s)\/([a-z][a-z0-9-]{1,31})\b/i.exec(body);
  const template = named || /\b(slash|command|perintah)\b/i.test(body) ? 'slash' : /\b(panel|list|daftar)\b/i.test(body) ? 'panel'
    : /\b(band|banner|strip|warn\w*|alert|slips?|slipping|late|delay\w*|finish|critical|pita|terlambat)\b/i.test(body) ? 'band' : null;
  if (!template) return { ok: false, code: 'kind' };
  const num = (re: RegExp): number | null => { const m = re.exec(body); return m ? Math.max(0, parseInt(m[1], 10)) : null; };
  if (template === 'band') {
    const metric = /\b(critical|kritis)\b/i.test(body) && !/\b(finish|slips?|selesai)\b/i.test(body) ? 'critical' : 'finish';
    const n = num(/(?:more than|over|above|exceeds?|beyond|>|lebih dari)\s*(\d{1,4})/i) ?? num(/(\d{1,4})\s*(?:working\s+)?(?:days?|wd|hari)\b/i);
    return coercePlan({ template, metric, ...(n == null ? {} : { threshold: Math.min(n, 365) }) });
  }
  const filter = /\b(longest|long|terlama|terpanjang)\b/i.test(body) ? 'longest' : /\b(float|slack)\b/i.test(body) ? 'float' : 'critical';
  const n = num(/(?:top|first|the)\s+(\d{1,3})\b/i) ?? num(/(\d{1,3})\s+(?:longest|activities|activity|items|rows|aktivitas)\b/i);
  const name = named && !BUILTIN_SLASH.includes(named[1].toLowerCase()) ? named[1].toLowerCase() : undefined;
  return coercePlan({ template, filter, ...(n == null ? {} : { limit: Math.min(Math.max(n, 1), 50) }), ...(template === 'slash' && name ? { name } : {}) });
}

export function planFromModel(raw: unknown): ModPlan | null {
  const s = String(raw || ''), i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j <= i) return null;
  let x: any; try { x = JSON.parse(s.slice(i, j + 1)); } catch { return null; }
  const r = coercePlan(isObj(x) && isObj(x.plan) ? x.plan : x);
  return r.ok ? r.plan : null;
}
/** the system prompt of a model asked to fill a template: it answers a plan, never code */
export const MODEL_PROMPT = 'You fill one template of a Solvarium mod. Answer with JSON only, one of: '
  + '{"template":"band","metric":"finish"|"critical","threshold":<0-365 working days>} | '
  + '{"template":"slash","name":"<a-z0-9->","filter":"critical"|"longest"|"float","limit":<1-50>} | '
  + '{"template":"panel","filter":"critical"|"longest"|"float","limit":<1-50>}. No code, no other keys.';

// ---- the worker code of each template (what Show code shows and the .solx carries) ----
const ROWS = `const c = await sol.cpm.current();
const cp = Object.fromEntries(c.activities.map(a => [a.id, a]));
let rows = (await sol.activities.list()).filter(a => !a.milestone).map(a => ({ id: a.id, name: a.name, dur: a.dur, tf: cp[a.id] ? cp[a.id].tf : 0, es: cp[a.id] ? cp[a.id].es : 0, critical: !!(cp[a.id] && cp[a.id].critical) }));
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
if (FILTER === 'critical') rows = rows.filter(r => r.critical).sort((a, b) => a.es - b.es || byId(a, b));
else if (FILTER === 'float') rows.sort((a, b) => a.tf - b.tf || byId(a, b));
else rows.sort((a, b) => b.dur - a.dur || byId(a, b));
rows = rows.slice(0, LIMIT);
if (!rows.length) return { text: 'No activities match right now.' };`;
const TITLE: Record<string, string> = { critical: 'The critical activities in start order (first {n}).', longest: 'The {n} longest activities.', float: 'The {n} activities with the least total float.' };
const titleOf = (p: { filter: string; limit: number }): string => TITLE[p.filter].replace('{n}', String(p.limit));
const head = (o: Record<string, unknown>): string => '// Drafted by Skedy (Make a mod). It only reads the schedule: no proposal, no change.\n' + Object.entries(o).map(([k, v]) => 'const ' + k + ' = ' + JSON.stringify(v) + ';').join('\n') + '\n';

function codeOf(p: ModPlan): string {
  if (p.template === 'band' && p.metric === 'finish') return head({ LIMIT: p.threshold }) + `const p = await sol.project.current();
const c = await sol.cpm.current();
const key = 'ref:' + (p.key || p.name || 'open');
let ref = await sol.storage.device.get(key);
if (!ref) { ref = { finishDate: c.finishDate }; await sol.storage.device.set(key, ref); }
const slip = c.finishDate > ref.finishDate ? await sol.dates.workingTime(ref.finishDate, c.finishDate) : 0;
if (slip <= LIMIT) return null;
return { text: 'Finish slip: the finish is ' + slip + ' wd later than ' + ref.finishDate + ', more than ' + LIMIT + ' wd.' };
`;
  if (p.template === 'band') return head({ LIMIT: p.threshold }) + `const c = await sol.cpm.current();
const n = c.activities.filter(a => a.critical).length;
if (n <= LIMIT) return null;
return { text: n + ' activities are on the critical path, more than ' + LIMIT + '.' };
`;
  const H = head({ FILTER: p.filter, LIMIT: p.limit, TITLE: titleOf(p) }) + ROWS + '\n';
  if (p.template === 'slash') return H + `return { view: [{ type: 'text', text: TITLE }, { type: 'table', columns: ['ID', 'Activity', 'Dur', 'Float'], rows: rows.map(r => [r.id, r.name, r.dur + ' wd', r.tf + ' wd']) }] };
`;
  return H + `return { view: [{ type: 'text', text: TITLE }, { type: 'list', ordered: true, items: rows.map(r => r.id + ' ' + r.name + ' · ' + r.dur + ' wd, float ' + r.tf + ' wd') }] };
`;
}

// the same rules as ROWS, for the preview (the draft's code never runs before install)
function pick(p: { filter: string; limit: number }, data: any) {
  const cp: Record<string, any> = Object.fromEntries(((data.cpm && data.cpm.activities) || []).map((a: any) => [a.id, a]));
  let rows = (data.acts || []).filter((a: any) => !a.milestone).map((a: any) => ({ id: a.id, name: a.name, dur: a.dur, tf: cp[a.id] ? cp[a.id].tf : 0, es: cp[a.id] ? cp[a.id].es : 0, critical: !!(cp[a.id] && cp[a.id].critical) }));
  const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  if (p.filter === 'critical') rows = rows.filter((r: any) => r.critical).sort((a: any, b: any) => a.es - b.es || byId(a, b));
  else if (p.filter === 'float') rows.sort((a: any, b: any) => a.tf - b.tf || byId(a, b));
  else rows.sort((a: any, b: any) => b.dur - a.dur || byId(a, b));
  return rows.slice(0, p.limit);
}
const slipText = (slip: number, date: string, limit: number) => 'Finish slip: the finish is ' + slip + ' wd later than ' + date + ', more than ' + limit + ' wd.';
const countText = (n: number, limit: number) => n + ' activities are on the critical path, more than ' + limit + '.';

const NAMES: Record<string, string> = { critical: 'Critical activities', longest: 'Longest activities', float: 'Least float' };
export function draftOf(plan: ModPlan): ModDraft {
  const p = plan, band = p.template === 'band';
  const slug = band ? p.metric + '-band' : p.template === 'slash' ? p.name : p.filter + '-panel';
  const name = band ? (p.metric === 'finish' ? 'Finish slip band' : 'Critical count band') : p.template === 'slash' ? '/' + p.name : NAMES[p.filter] + ' panel';
  const scopes = band && p.metric === 'finish' ? READ_SCOPES : ['schedule:read'];
  const contributes = band ? { band: [{ id: 'main', command: 'run', on: ['cpm.solved'] }] }
    : p.template === 'slash' ? { slashCommand: [{ name: p.name, description: titleOf(p), command: 'run' }] }
      : { homePanel: [{ id: 'main', title: NAMES[p.filter], command: 'run' }], homeMenuItem: [{ tab: 'skedy', label: NAMES[p.filter], opens: 'homePanel:main' }] };
  const manifest = {
    key: 'local.' + slug, name, version: '0.1.0', apps: ['solvarium'], author: { name: 'Made with Skedy' },
    description: 'A local mod drafted by Skedy. It only reads the schedule.', scopes,
    commands: [{ id: 'run', name, kind: 'js', file: 'mod.js' }], contributes,
  };
  const n = band ? p.threshold : p.limit;
  const flow = [
    band ? { key: 'ws.mods.mk_f_hook', vals: { event: 'cpm.solved' } } : p.template === 'slash' ? { key: 'ws.mods.mk_f_slash', vals: { name: p.name } } : { key: 'ws.mods.mk_f_panel', vals: {} },
    band ? { key: p.metric === 'finish' ? 'ws.mods.mk_f_ref' : 'ws.mods.mk_f_count', vals: {} } : { key: 'ws.mods.mk_f_pick_' + p.filter, vals: { n } },
    band ? { key: p.metric === 'finish' ? 'ws.mods.mk_f_band_slip' : 'ws.mods.mk_f_band_count', vals: { n } } : { key: p.template === 'slash' ? 'ws.mods.mk_f_table' : 'ws.mods.mk_f_list', vals: {} },
  ];
  return { plan: p, manifest, code: { 'mod.js': codeOf(p) }, flow, scopes, tier: modTier(manifest), points: pointsOf(manifest) };
}

export const filesOf = (draft: ModDraft): Record<string, Uint8Array> => Object.fromEntries(Object.entries(draft.code).map(([k, v]) => [k, new TextEncoder().encode(v)]));

const SAMPLE = { acts: [{ id: 'A1', name: 'Sample', dur: 3 }, { id: 'A2', name: 'Sample two', dur: 2 }], cpm: { finish: 5, finishDate: '2024-07-19', activities: [{ id: 'A1', tf: 0, es: 0, critical: true }, { id: 'A2', tf: 1, es: 3, critical: false }] } };
export function checkDraft(draft: ModDraft): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const v = validateManifest(draft.manifest, { files: filesOf(draft) });
  if (!v.ok) errors.push(...v.errors);
  const s = scanPackage(draft.manifest, draft.code);
  if (!s.ok) errors.push(...s.findings.map((f) => f.file + ' line ' + f.line + ': ' + f.rule));
  if (!/^local\./.test(draft.manifest.key)) errors.push('a drafted mod is local (key local.*)');
  if (draft.tier !== 'T0' || !(draft.manifest.scopes || []).every((x: string) => READ_SCOPES.includes(x))) errors.push('a drafted mod only reads (T0)');
  const pv = previewOf(draft, SAMPLE);
  const nv = normalizeView(pv.view);
  if (!nv.ok) errors.push(...nv.errors);
  return { ok: !errors.length, errors };
}

export function previewOf(draft: ModDraft, data: any) {
  const p = draft.plan;
  if (!data || !data.cpm) return { view: null, example: false, note: { key: 'ws.mods.mk_pv_none', vals: {} } };
  if (p.template === 'band' && p.metric === 'finish') {
    return { view: [{ type: 'text', text: slipText(p.threshold + 1, data.cpm.finishDate, p.threshold) }], example: true, note: { key: 'ws.mods.mk_pv_slip', vals: { date: data.cpm.finishDate, n: p.threshold, m: p.threshold + 1 } } };
  }
  if (p.template === 'band') {
    const n = data.cpm.activities.filter((a: any) => a.critical).length;
    return n > p.threshold ? { view: [{ type: 'text', text: countText(n, p.threshold) }], example: false, note: { key: 'ws.mods.mk_pv_now', vals: {} } }
      : { view: [{ type: 'text', text: countText(p.threshold + 1, p.threshold) }], example: true, note: { key: 'ws.mods.mk_pv_count', vals: { n, limit: p.threshold } } };
  }
  const rows = pick(p, data);
  if (!rows.length) return { view: [{ type: 'text', text: 'No activities match right now.' }], example: false, note: { key: 'ws.mods.mk_pv_now', vals: {} } };
  const title = { type: 'text', text: titleOf(p) };
  const view = p.template === 'slash'
    ? [title, { type: 'table', columns: ['ID', 'Activity', 'Dur', 'Float'], rows: rows.map((r: any) => [r.id, r.name, r.dur + ' wd', r.tf + ' wd']) }]
    : [title, { type: 'list', ordered: true, items: rows.map((r: any) => r.id + ' ' + r.name + ' · ' + r.dur + ' wd, float ' + r.tf + ' wd') }];
  return { view, example: false, note: { key: 'ws.mods.mk_pv_now', vals: {} } };
}
