// F24 filters: value conditions over any table field, entries (Performance Input, uses resource / cost), beam through an activity (whole logic
// chain, or driving links only), topology (no predecessors / no successors with the DCMA exclusions, driving path, mandatory constraints),
// selection filters, invert / combine, link filters, and saved named filters kept on the project (ext.F24, shared with everyone who opens it).
//
//   evalFilter(project, def, ctx) -> { ids: Set, links: Set | null, chips: [{ id, label }], count, of }
//   def = { name, conds: [{ join: 'AND' | 'OR', field, op, value }], perf, uses: { kind: 'resource' | 'cost' | 'material', id }, beam: { id, driving, direct },
//           topology: 'noPred' | 'noSucc' | 'driving' | 'mandatory', sel: { mode: 'only' | 'hide', ids }, invert, combine (Set of ids: AND with it),
//           linkConds: [...], linkMode: 'acts' | 'links' }
// AND binds tighter than OR (a OR b AND c = a OR (b AND c)). ctx = { cpm, day0, E } (the CPM the screens show).
import { catalog, valueOf, rowsOf } from './tableEngine.ts';
import { openEndSets } from '../../analysis/gantt/filters.ts';
import { longestPath, drivingPreds } from '../../analysis/forensics/windows.ts';
import { lookahead } from '../../analysis/lookahead/lookahead.ts';

export const OPS = ['=', '≠', '<', '≤', '>', '≥', 'contains', 'starts with', 'is empty', 'is not empty'];
const DAY = 86400000;
const isoDay = (s: any, day0: number) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim()); return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - day0) / DAY) : null; };

export function resolveDateToken(raw: any, ctx: any = {}) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (!s) return null;
  const m = /^(DD|PS|PF)(?:\s*([+-])\s*(\d+)\s*([DWM]))?$/.exec(s);
  if (m) {
    const base = m[1] === 'DD' ? (ctx.dataDate ?? 0) : m[1] === 'PS' ? (ctx.projStart ?? 0) : (ctx.projEnd ?? 0);
    if (!m[2]) return base;
    const sign = m[2] === '-' ? -1 : 1, n = Number(m[3]) || 0;
    const mult = m[4] === 'W' ? 7 : m[4] === 'M' ? 30 : 1;
    return base + sign * n * mult;
  }
  return isoDay(raw, ctx.day0 || 0);
}

export function evalTree(node: any, read: (n: any) => boolean): boolean {
  if (!node) return true;
  if (Array.isArray(node.items)) {
    if (!node.items.length) return true;
    const any = String(node.mode || 'ALL').toUpperCase() === 'ANY';
    return any ? node.items.some((ch: any) => evalTree(ch, read)) : node.items.every((ch: any) => evalTree(ch, read));
  }
  return read(node);
}

export function test(v: any, op: string, raw: any, field: any, ctx: any = {}): boolean {
  if (op === 'is empty') return v == null || v === '' || (v instanceof Error);
  if (op === 'is not empty') return !(v == null || v === '' || (v instanceof Error));
  if (v == null || v instanceof Error) return false;
  let a = v, b = raw;
  if (field && field.type === 'date') { a = v; b = resolveDateToken(raw, ctx); if (b == null) return false; }
  else if (field && field.type === 'bool') { a = v ? 1 : 0; b = /^(yes|true|1)$/i.test(String(raw).trim()) ? 1 : 0; }
  else if (typeof v === 'number' || (String(v).trim() !== '' && Number.isFinite(Number(v)) && String(raw).trim() !== '' && Number.isFinite(Number(raw)))) { a = Number(v); b = Number(String(raw).replace(',', '.')); if (!Number.isFinite(b)) return op === '≠'; }
  else { a = String(v).toLowerCase(); b = String(raw).toLowerCase(); }
  switch (op) {
    case '=': return a === b; case '≠': return a !== b;
    case '<': return a < b; case '≤': return a <= b; case '>': return a > b; case '≥': return a >= b;
    case 'contains': return String(a).includes(String(b)); case 'starts with': return String(a).startsWith(String(b));
    default: return false;
  }
}
/** Conditions with AND over OR. */
export function evalConds(conds: any[], read: (c: any) => boolean): boolean {
  if (!conds || !conds.length) return true;
  let any = false, all = true;
  conds.forEach((c: any, i: number) => {
    if (i > 0 && c.join === 'OR') { any = any || all; all = true; }
    all = all && read(c);
  });
  return any || all;
}
/** Every activity linked to `id` through predecessors and successors (transitively), itself included; driving = only driving links; direct = only the activities one link away ("Activities linked with selected only"). */
export function beam(project: any, id: any, ctx: any = {}, driving = false, direct = false) {
  const byId = new Map<any, any>(project.activities.map((a: any) => [a.id, a])), succ = new Map<any, any[]>();
  const prepared = driving && ctx.cpm && ctx.cpm.RS ? { project, cpm: ctx.cpm, byId } : null;
  const predsOf = (a: any): any[] => (prepared ? drivingPreds(prepared, a.id) : (a.preds || []).map((l: any) => l.id));
  for (const a of project.activities) for (const p of predsOf(a)) { if (!succ.has(p)) succ.set(p, []); succ.get(p)!.push(a.id); }
  const out = new Set<any>([id]);
  const walk = (start: any, next: (u: any) => any[]) => { const st = [start], seen = new Set<any>([start]); while (st.length) { const u = st.pop(); for (const v of next(u)) { if (seen.has(v)) continue; seen.add(v); out.add(v); if (!direct) st.push(v); } } };
  walk(id, (u) => (byId.get(u) ? predsOf(byId.get(u)) : []));
  walk(id, (u) => succ.get(u) || []);
  return out;
}
/** Activities of the Performance Input: due to report by the data date (early start before it) and not completed. */
export function performanceSet(project: any, cpm: any) {
  const dd = project.dataDate | 0;
  return new Set<any>(project.activities.filter((a: any) => a.status !== 'Complete' && (a.status === 'Active' || (cpm && cpm.S && cpm.S[a.id] < dd))).map((a: any) => a.id));
}
const costOf = (p: any, a: any) => Object.entries(a.req || {}).some(([r, u]: [string, any]) => u > 0 && ((p.resources || []).find((x: any) => x.id === r) || {}).rate > 0) || !!a.crash;

export function evalFilter(project: any, def: any, ctx: any = {}) {
  const acts = project.activities, fields = catalog('activities', project, ctx), chips: Array<{ id: string; label: string }> = [];
  const fCtx = { ...ctx, dataDate: project.dataDate | 0, projStart: 0, projEnd: Math.ceil((ctx.cpm && ctx.cpm.makespan) || 0) };
  let keep = new Set<any>(acts.map((a: any) => a.id));
  const narrow = (set: Set<any>) => { keep = new Set([...keep].filter(id => set.has(id))); };
  const fOf = (k: any) => fields.find((f: any) => f.key === k);
  const matchCond = (a: any, c: any) => {
    if (c.field === 'resource') return c.op === '≠' ? !((a.req || {})[c.value] > 0) : (a.req || {})[c.value] > 0;
    const f = fOf(c.field); return f ? test(valueOf(f, a, {}), c.op, c.value, f, fCtx) : false;
  };
  if (def.conds && def.conds.length) {
    const ok = new Set(acts.filter((a: any) => evalConds(def.conds, (c) => matchCond(a, c))).map((a: any) => a.id));
    narrow(ok); chips.push({ id: 'value', label: 'Filter' });
  }
  if (def.tree && Array.isArray(def.tree.items) && def.tree.items.length) {
    const ok = new Set(acts.filter((a: any) => evalTree(def.tree, (c) => matchCond(a, c))).map((a: any) => a.id));
    narrow(ok); chips.push({ id: 'tree', label: (def.tree.mode || 'ALL') + ' group' });
  }
  if (def.perf) { narrow(performanceSet(project, ctx.cpm)); chips.push({ id: 'perf', label: 'Performance Input' }); }
  if (def.uses && def.uses.kind) {
    const k = def.uses.kind;
    narrow(new Set(acts.filter((a: any) => (k === 'resource' ? (a.req || {})[def.uses.id] > 0 : k === 'cost' ? costOf(project, a) : false)).map((a: any) => a.id)));
    chips.push({ id: 'uses', label: 'Uses ' + (k === 'resource' ? def.uses.id : k) });
  }
  if (def.beam && def.beam.id) { const b = beam(project, def.beam.id, ctx, !!def.beam.driving, !!def.beam.direct); narrow(b); chips.push({ id: 'beam', label: 'Beam ' + def.beam.id + (def.beam.driving ? ' (driving)' : '') + (def.beam.direct ? ' (direct)' : '') + ' · ' + b.size + ' rows' }); }
  if (def.topology) {
    let set: Set<any> | undefined;
    if (def.topology === 'noPred' || def.topology === 'noSucc') set = (openEndSets(project, ctx.cpm) as any)[def.topology];
    else if (def.topology === 'driving') set = new Set(ctx.cpm && ctx.cpm.RS ? longestPath({ project, cpm: ctx.cpm, byId: new Map(acts.map((a: any) => [a.id, a])) }) : []);
    else if (def.topology === 'mandatory') set = new Set(acts.filter((a: any) => [a.cstr, a.cstr2].some((c: any) => c && ['MSO', 'MFO', 'SO', 'FO'].includes(c.type))).map((a: any) => a.id));
    narrow(set || new Set());
    const topoLabels: Record<string, string> = { noPred: 'No predecessors', noSucc: 'No successors', driving: 'Driving path', mandatory: 'Mandatory constraints' };
    chips.push({ id: 'topology', label: topoLabels[def.topology] + ' · ' + (set ? set.size : 0) });
  }
  if (def.lookahead && def.lookahead.weeks) { // FEAT-25: activities starting, running or finishing within N weeks of the data date
    const c = ctx.cpm || {}, la = lookahead(project, { S: c.ES || c.S || {}, F: c.EF || c.F || {} }, { weeks: def.lookahead.weeks, resource: def.lookahead.resource });
    narrow(new Set(la.rows.map((r: any) => r.id))); chips.push({ id: 'lookahead', label: la.weeks + '-week look-ahead · ' + la.rows.length });
  }
  if (def.sel && def.sel.mode && (def.sel.ids || []).length) {
    const s = new Set(def.sel.ids);
    keep = new Set([...keep].filter(id => (def.sel.mode === 'only' ? s.has(id) : !s.has(id))));
    chips.push({ id: 'sel', label: (def.sel.mode === 'only' ? 'Only selected' : 'Hide selected') + ' · ' + s.size });
  }
  let links: Set<any> | null = null;
  if (def.linkConds && def.linkConds.length) {
    const lrows = rowsOf('links', project, ctx), lf = catalog('links', project, ctx);
    const pass = lrows.filter((l: any) => evalConds(def.linkConds, (c) => { const f = lf.find((x: any) => x.key === c.field); return f ? test(l[c.field], c.op, c.value, f, ctx) : false; }));
    links = new Set(pass.map((l: any) => l.id));
    if (def.linkMode !== 'links') { const touch = new Set(pass.flatMap((l: any) => [l.from, l.to])); narrow(touch); }
    chips.push({ id: 'links', label: 'Filter on links · ' + links.size });
  }
  if (def.invert) { const all = acts.map((a: any) => a.id); keep = new Set(all.filter((id: any) => !keep.has(id))); chips.push({ id: 'invert', label: 'Inverted' }); }
  if (def.combine) narrow(def.combine);
  const any = chips.length > 0;
  return { ids: keep, links, chips, count: keep.size, of: acts.length, active: any };
}

/** Saved filters on the project (shared per project): ext.F24 = { saved: [{ name, def }] }. */
export const savedOf = (project: any): any[] => ((project && project.ext && project.ext.F24 && project.ext.F24.saved) || []);
export function saveFilter(project: any, name: any, def: any) {
  const n = String(name || '').trim(); if (!n) throw new Error('A saved filter needs a name');
  const clean = { ...def }; delete clean.combine; if (clean.sel) clean.sel = { ...clean.sel };
  const saved = savedOf(project).filter((s: any) => s.name !== n).concat([{ name: n, def: { ...clean, name: n } }]);
  return { ...(project.ext && project.ext.F24), saved };
}
export function removeFilter(project: any, name: any) { return { ...(project.ext && project.ext.F24), saved: savedOf(project).filter((s: any) => s.name !== name) }; }
/** A short text of a definition (the saved list and the chips). */
export function describe(def: any) {
  const parts: string[] = [];
  (def.conds || []).forEach((c: any, i: number) => parts.push((i ? c.join + ' ' : '') + c.field + ' ' + c.op + (c.op.startsWith('is ') ? '' : ' ' + c.value)));
  if (def.tree && Array.isArray(def.tree.items) && def.tree.items.length) parts.push((def.tree.mode || 'ALL') + '(' + def.tree.items.length + ')');
  if (def.perf) parts.push('Performance Input');
  if (def.uses && def.uses.kind) parts.push('uses ' + (def.uses.id || def.uses.kind));
  if (def.beam && def.beam.id) parts.push('beam ' + def.beam.id + (def.beam.driving ? ' driving' : '') + (def.beam.direct ? ' direct' : ''));
  if (def.topology) parts.push(def.topology);
  if (def.lookahead && def.lookahead.weeks) parts.push(def.lookahead.weeks + '-week look-ahead' + (def.lookahead.resource ? ' ' + def.lookahead.resource : ''));
  if (def.invert) parts.push('inverted');
  return parts.join(' · ') || '(all)';
}
