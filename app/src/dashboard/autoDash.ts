// AUTO-DASH AD-03 / AD-12 / AD-21 / step 7: the gallery, fix-all, the drafted-template save and the auto dashboard. Pure (storage handed in).
//   galleryOf(project, schedule, ctx, { question?, audience?, kind? })  -> [{ spec, page, gate, dropped }]  the specs the filters keep, filled + gated
//   fixAll(page, project, schedule, ctx)       -> { page, fixed: [rule], gate }  the fixes the gate can make itself (form swap, decoration, axis, shared scale,
//                                                 duplicates, empty tiles, order); R1 / fit stay for the user (a title needs words)
//   profileOf(project, ctx, lessons)           -> { kind, tier, baseline, audience, avoid, known }  what Skedy reads before it picks (known = stress lessons)
//   autoDash(env, { audience?, lessons? })     -> { ok, reply }  one page from the passing templates that fit, a reason per tile, a pending proposal
//   draftPasses / recordPass / canSave         AD-21: a drafted page is saved only after it passed the gate on 3 projects
import { generateTemplates, fillTemplate, tierOf, QUESTIONS, AUDIENCES, KINDS } from './templateGen.ts';
import type { TemplateSpec } from './templateGen.ts';
import { gatePage } from './gate.ts';
import type { GateResult } from './gate.ts';
import type { BoardPage } from './board.ts';
import { proposalOf } from './draftGen.ts';
import { dashHash } from './tools.ts';

export interface GalleryItem {
  spec: TemplateSpec;
  page: BoardPage;
  dropped: Array<{ slot: number; why: string }>;
  gate: GateResult;
}

export interface ProjectProfile {
  kind: string;
  tier: number;
  baseline: boolean;
  audience: string | null;
  avoid: string[];
  known: Array<{ catalogue: string; cause: string; request: string; impact: string }>;
}

let ALL: TemplateSpec[] | null = null;
const specs = (): TemplateSpec[] => (ALL || (ALL = generateTemplates()));
const STATUS = new Set(['kpi', 'kpispark', 'bullet']), ACTION = new Set(['table', 'chips', 'notes']);
const rank = (f: string): number => (STATUS.has(f) ? 0 : ACTION.has(f) ? 2 : 1);

export function galleryOf(project: any, schedule: any, ctx: Record<string, any> = {}, f: { question?: string; audience?: string; kind?: string } = {}): GalleryItem[] {
  return specs().filter(s => (!f.question || s.question === f.question) && (!f.audience || s.audience === f.audience) && (!f.kind || s.kind === f.kind))
    .map(spec => ({ spec, ...fillTemplate(spec, project, schedule, ctx) }));
}

// status tiles share row 0, the rest two to a row (draftGen layout)
function relayout(ws: any[]): any[] {
  const s = ws.filter(w => STATUS.has(w.form)), rest = ws.filter(w => !STATUS.has(w.form)).sort((a, b) => rank(a.form) - rank(b.form));
  return [...s.map((w, i) => ({ ...w, layout: { x: i * 12 / s.length, y: 0, w: 12 / s.length, h: 2 } })),
    ...rest.map((w, k) => ({ ...w, layout: { x: (k % 2) * 6, y: (s.length ? 2 : 0) + 4 * Math.floor(k / 2), w: 6, h: 4 } }))];
}

export function fixAll(page: BoardPage, project: any, schedule: any, ctx: Record<string, any> = {}): { page: BoardPage; fixed: string[]; gate: GateResult } {
  const g0 = gatePage(page, project, schedule, ctx), fixed = new Set<string>(), bad = (rule: string, id: string): boolean => g0.failures.some(f => f.rule === rule && f.tile === id);
  let ws = (page.widgets || []).map(w => {
    const fmt: any = { ...(w.format || {}) };
    let form = w.form;
    if (bad('R3', w.id) || bad('R6', w.id)) { form = 'ranked'; fixed.add(bad('R3', w.id) ? 'R3' : 'R6'); }
    if (bad('R4', w.id)) { form = 'bullet'; fixed.add('R4'); }
    if (bad('R7', w.id)) { if (fmt.tile) fmt.tile = { ...fmt.tile, shadow: 'none' }; delete fmt.labels; if (fmt.axes && fmt.axes.x) fmt.axes = { ...fmt.axes, x: { ...fmt.axes.x, grid: false } }; fixed.add('R7'); }
    if (g0.failures.some(f => f.rule === 'R8' && f.tile === w.id && !f.scale)) { fmt.axes = { ...fmt.axes, y: { ...fmt.axes.y, min: 0 } }; fixed.add('R8'); }
    if (bad('R5', w.id) || bad('R2', w.id) || bad('contrast', w.id)) { delete fmt.series; if (fmt.tile) { const { bg: _bg, ...t } = fmt.tile; fmt.tile = t; } fixed.add('colour'); }
    const { colors: _colors, ...opt } = w.options || {}, keepOpt = bad('R2', w.id) || bad('contrast', w.id) ? opt : w.options;
    return { ...w, form, format: fmt, ...(keepOpt ? { options: keepOpt } : {}) };
  });
  const seen = new Set<string>();
  ws = ws.filter(w => { const k = w.form + JSON.stringify(w.query); if (seen.has(k)) { fixed.add('duplicate'); return false; } seen.add(k); return true; });
  const empty = new Set(g0.failures.filter(f => f.rule === 'R11').map(f => f.tile));
  if (empty.size) { ws = ws.filter(w => !empty.has(w.id)); fixed.add('R11'); }
  if (ws.length > 9) { ws = ws.slice(0, 9); fixed.add('R12'); }
  const before = JSON.stringify(ws.map(w => w.id)), out = relayout(ws);
  if (JSON.stringify(out.map(w => w.id)) !== before || g0.failures.some(f => f.rule === 'R12' && !f.tile)) fixed.add('R12');
  let p: BoardPage = { ...page, widgets: out }, g = gatePage(p, project, schedule, ctx);
  // R8 shared scale, on the final rows: the gate hands the range the compared charts share
  const sc = new Map(g.failures.filter(f => f.rule === 'R8' && f.scale).map(f => [f.tile, f.scale!]));
  if (sc.size) {
    p = { ...p, widgets: out.map(w => (sc.has(w.id) ? { ...w, format: { ...w.format, axes: { ...(w.format.axes || {}), y: { ...((w.format.axes || {}).y || {}), ...sc.get(w.id) } } } } : w)) };
    g = gatePage(p, project, schedule, ctx); fixed.add('R8');
  }
  return { page: p, fixed: [...fixed], gate: g };
}

export const AVOID_AFTER = 2; // A04: a form removed or switched away from twice is avoided
/** a board save -> the forms the user removed or switched away from on a page kept in both (a removed page or a new board says nothing) */
export function formsDropped(before: any, after: any): string[] {
  const now = new Map<string, Map<string, string>>(((after && after.boards && after.boards.pages) || []).map((p: any) => [p.id, new Map((p.widgets || []).map((w: any) => [w.id, w.form]))]));
  return ((before && before.boards && before.boards.pages) || []).flatMap((p: any) => (now.has(p.id) ? (p.widgets || []).filter((w: any) => now.get(p.id)!.get(w.id) !== w.form).map((w: any) => w.form) : []));
}

// step 6 stress lessons (stressLessons.ts, rows keyed dash:<catalogue>:<cause>): a cause the project has cleared is not said
const CLEARED: Record<string, (p: any, ctx: any, tier: number) => boolean> = { 'no-baseline': (_p, ctx) => !!ctx.baseline, 'no-risk-run': (_p, _ctx, tier) => tier >= 4, 'no-versions': (_p, ctx) => (ctx.versions || []).length >= 2, 'no-register': (p) => !!(p.ext && p.ext.REG) };

/** lessons: the agent memory rows; kind 'dash' rows carry { project?, record: { audience?, avoid?: [form], dropped?: form } } */
export function profileOf(project: any, ctx: Record<string, any> = {}, lessons: any[] = []): ProjectProfile {
  const kind = KINDS.some(k => k.id === project.kind) ? project.kind : (project.ext && project.ext.SPMODES ? 'plant' : 'building');
  const mine = (lessons || []).filter(l => l && l.kind === 'dash' && l.record && (!l.project || !project.code || l.project === project.code));
  const aud = [...mine].reverse().map(l => l.record.audience).find(a => AUDIENCES.some(x => x.id === a));
  const n: Record<string, number> = {}; for (const l of mine) if (typeof l.record.dropped === 'string') n[l.record.dropped] = (n[l.record.dropped] || 0) + 1;
  const avoid = [...new Set([...mine.flatMap(l => (Array.isArray(l.record.avoid) ? l.record.avoid : [])), ...Object.keys(n).filter(f => n[f] >= AVOID_AFTER)].map(String))];
  const tier = tierOf(project, ctx), known: ProjectProfile['known'] = [];
  for (const l of lessons || []) {
    const m = l && /^dash:(C\d+):([\w-]+)$/.exec(l.key || '');
    if (m && !(CLEARED[m[2]] && CLEARED[m[2]](project, ctx, tier))) known.push({ catalogue: m[1], cause: m[2], request: String(l.request || m[1]), impact: String(l.impact || '') });
  }
  return { kind, tier, baseline: !!ctx.baseline, audience: aud || null, avoid, known };
}

// why a tile is on the page, from the data it reads (A04: "baseline present", "cost loaded", ...)
const WHY: Record<string, string> = { milestones: 'milestones on the plan', trend: 'baseline present', bridge: 'baseline present', cost: 'cost loaded', cash: 'cost loaded', eva: 'progress and cost entered',
  resource: 'resources loaded', risk: 'risk run stored', scenario: 'scenarios stored', register: 'register present', dcma: 'logic quality, every project', float: 'logic present', activities: 'progress entered',
  structure: 'WBS present', material: 'materials loaded', userfield: 'user fields present' };
const AUD_LABEL: Record<string, string> = { planner: 'Planner', pm: 'PM', client: 'Client', executive: 'Executive' };
const reasonOf = (w: any, aud: string): string => (ACTION.has(w.form) ? aud + ' audience: next steps' : WHY[w.query.source] || 'data present');

/** step 7: profile -> the first passing template for the audience and kind (question order = research priority), no remembered-avoid form */
export function autoDash(env: any, opt: { audience?: string; lessons?: any[]; ask?: boolean } = {}): { ok: boolean; ask?: boolean; profile?: ProjectProfile; reply: any } {
  const pr = profileOf(env.project, env.ctx || {}, opt.lessons), audience = opt.audience || pr.audience || 'planner';
  // A04: no audience named or remembered -> one question; planner stays the preselected first choice, each chip sends the answer
  if (!opt.audience && !pr.audience && opt.ask) return { ok: false, ask: true, reply: { role: 'agent', mode: 'rules', chips: [], text: 'Who reads it?\nNo remembered audience for this project yet.',
    refs: AUDIENCES.map(a => ({ kind: 'say', label: AUD_LABEL[a.id] + (a.id === 'planner' ? ' (default)' : ''), text: 'Make me a dashboard for the ' + a.id })) } };
  let pick: GalleryItem | null = null, best: GalleryItem | null = null;
  for (const q of QUESTIONS) {
    const spec = specs().find(s => s.question === q.id && s.audience === audience && s.kind === pr.kind)!, f = fillTemplate(spec, env.project, env.schedule, env.ctx || {});
    if (f.page.widgets.some(w => pr.avoid.includes(w.form))) continue;
    if (f.gate.pass) { pick = { spec, ...f }; break; }
    if (!best || f.gate.failures.length < best.gate.failures.length) best = { spec, ...f };
  }
  if (!pick && best) { const x = fixAll(best.page, env.project, env.schedule, env.ctx || {}); if (x.gate.pass) pick = { ...best, page: x.page, gate: x.gate }; }
  if (!pick) return { ok: false, reply: { role: 'agent', mode: 'rules', chips: [], warn: true, text: 'No template passes the quality gate on this project yet (tier D' + pr.tier + '). Add a baseline, costs or progress, then ask again.' } };
  const page: BoardPage = { ...pick.page, gen: { ...pick.page.gen, source: 'Proposed by Skedy', audience } };
  const r = proposalOf(env, page, 'proposed by Skedy for the ' + audience);
  if (!r.proposal) return { ok: false, reply: r };
  const lines = page.widgets.map(w => w.title + ' - ' + reasonOf(w, audience));
  const head = [(pr.audience && !opt.audience ? 'For the ' + audience + ', as last time (memory).' : 'For the ' + audience + '.') + ' Tier D' + pr.tier + (pr.baseline ? ', baseline present.' : ', no baseline.'),
    ...(pr.avoid.length ? ['Lesson: no ' + pr.avoid.join(', ') + ' (you removed it twice).'] : []),
    ...pr.known.filter(k => pick!.spec.slots.some(c => c[0].catalogue === k.catalogue) && !page.widgets.some(w => w.catalogue === k.catalogue)).map(k => 'Lesson (stress run): ' + k.request + ' ' + k.impact + '.'), 'Gate: pass, ' + page.widgets.length + ' tiles (' + pick.spec.id + ').'];
  return { ok: true, profile: pr, reply: { ...r, text: [...head, ...lines.map(l => '- ' + l), r.text].join('\n'), proposal: { ...r.proposal, dash: { ...r.proposal.dash, reasons: lines, auto: { audience } } } } };
}

// ---------------------------------------------------------------- AD-21: save a drafted page after 3 passes
export const PASSES_KEY = 'solvarium.dash.draftPasses.v1', NEED_PASSES = 3;
const readPasses = (storage: Storage | null | undefined): Record<string, string[]> => { try { const o = JSON.parse((storage && storage.getItem(PASSES_KEY)) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } };
const keyOf = (page: BoardPage): string => dashHash((page.widgets || []).map(w => [w.catalogue, w.form, w.query]));
export const draftPasses = (storage: Storage | null | undefined, page: BoardPage): string[] => (readPasses(storage)[keyOf(page)] || []).filter(x => typeof x === 'string');
/** the open project's gate result is recorded for this draft (a pass adds the project code once) -> the codes it passed on */
export function recordPass(storage: Storage, page: any, code: string, gate: GateResult): string[] {
  const all = readPasses(storage), k = keyOf(page), list = draftPasses(storage, page);
  if (gate.pass && code && !list.includes(code)) { all[k] = [...list, String(code).slice(0, 64)]; try { storage.setItem(PASSES_KEY, JSON.stringify(all)); return all[k]; } catch { return list; } } // storage full: the count stays
  return list;
}
export const canSave = (passes: string[]): { ok: true } | { ok: false; why: string } => (passes.length >= NEED_PASSES ? { ok: true } : { ok: false, why: 'Passed the gate on ' + passes.length + ' of ' + NEED_PASSES + ' projects' });
