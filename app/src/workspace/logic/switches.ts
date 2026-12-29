// F61 Switch & Trigger activities: decision branches and risk events on the day grid, kept in step with the Spider source. Pure.
//
// Day-grid fields: a.dph 'Switch' | 'Trigger' (zero duration); a.sw = { state: 'Yes' | 'No', mode: 'manual' | 'formula', formula };
// a.trig = { prob (%), mc (takes part in Monte Carlo), desc }; on a link (pred object) p.cond = 'Yes' | 'No' | 'Always'.
// The branch decision is analysis/parity/branches.js (the one the minute CPM and the Spider import take). applyBranches() writes it into the day
// grid: a cancelled activity gets zero duration and no demand (its own values are kept in a.cx and come back when the branch is taken again);
// a link that is not taken, or touches a cancelled activity, moves to a.predsOff with cx = true (kept, shown, not scheduled) and back.
// Spider projects: the source carries DPH, f_SwitchState, f_SwitchCondition, f_TriggerProb, f_DoMC, f_LinkCondition and schedmate.mostLikely.
import { branchState, linkLive } from '../../analysis/parity/branches.ts';
import { spiderToProject } from '../../io/spider.js';
import { dphOf } from './activityTypes.js';
import { actRowOf, cloneSrc, TYPE_TO_SPIDER, SPIDER_TO_TYPE } from './c02common.ts';

const n = (v?: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

// ---------------------------------------------------------------- formulas: DurSum[Code,A7] > 8, Dur[A7] + Dur[A8] > 20, Count[Res,PIL] >= 2 and ...
// Functions: DurSum[Field,Value] (sum of durations in working days), Count[Field,Value], Dur[Code], Vol[Code]; Field = Code | WBS | Res | Type.
// Operators: + - * / ( ), comparisons > < >= <= = <>, and, or, not. Durations of a cancelled activity count with their own value.
export function evalFormula(text?: any, project?: any): any {
  const src = String(text || '');
  const toks: any[] = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][\w.]*)|(>=|<=|<>|!=|==|[-+*/()<>=\[\],]))/y;
  let m: any, pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos; m = re.exec(src);
    if (!m) { if (/^\s*$/.test(src.slice(pos))) break; return { error: 'cannot read "' + src.slice(pos, pos + 12) + '"' }; }
    pos = re.lastIndex;
    toks.push(m[1] ? { t: 'num', v: +m[1] } : m[2] ? { t: 'id', v: m[2] } : { t: 'op', v: m[3] });
  }
  let i = 0;
  const peek = () => toks[i], eat = (v?: any) => { if (toks[i] && toks[i].v === v) { i++; return true; } return false; };
  const need = (v?: any) => { if (!eat(v)) throw new Error('expected ' + v); };
  const acts = project.activities;
  const durOf = (a?: any) => (a.cx && a.cx.dur != null ? a.cx.dur : a.dur);
  const match = (field?: any, value?: any, a?: any) => {
    const f = String(field).toLowerCase(), v = String(value);
    if (f === 'code') return a.id === v;
    if (f === 'wbs') return a.wbs === v || (a.wbs || '').startsWith(v + ' / ');
    if (f === 'res') return ((a.cx && a.cx.req) || a.req || {})[v] > 0;
    if (f === 'type') return dphOf(a) === v;
    throw new Error('unknown field ' + field + ' (Code, WBS, Res, Type)');
  };
  const args = () => { need('['); const out: any[] = []; while (!eat(']')) { const t = toks[i++]; if (!t) throw new Error('missing ]'); if (t.v === ',') continue; out.push(String(t.v)); } return out; };
  const factor = (): any => {
    const t = peek(); if (!t) throw new Error('unexpected end');
    if (eat('(')) { const v: any = or(); need(')'); return v; }
    if (eat('-')) return -factor();
    if (t.t === 'num') { i++; return t.v; }
    if (t.t === 'id') {
      const name = t.v.toLowerCase(); i++;
      if (name === 'not') return !factor();
      if (name === 'true') return true; if (name === 'false') return false;
      const a = args();
      if (name === 'dursum') return acts.filter((x?: any) => match(a[0], a[1], x)).reduce((s?: any, x?: any) => s + durOf(x), 0);
      if (name === 'count') return acts.filter((x?: any) => match(a[0], a[1], x)).length;
      if (name === 'dur') { const x = acts.find((y?: any) => y.id === a[0]); if (!x) throw new Error('no activity ' + a[0]); return durOf(x); }
      if (name === 'vol') { const x = acts.find((y?: any) => y.id === a[0]); if (!x) throw new Error('no activity ' + a[0]); return n(x.vol && x.vol.plan); }
      throw new Error('unknown function ' + t.v);
    }
    throw new Error('unexpected ' + t.v);
  };
  const term = () => { let v: any = factor(); for (;;) { if (eat('*')) v *= factor(); else if (eat('/')) v /= factor(); else return v; } };
  const sum = () => { let v: any = term(); for (;;) { if (eat('+')) v += term(); else if (eat('-')) v -= term(); else return v; } };
  const cmp = () => {
    const a: any = sum(), t = peek();
    if (t && t.t === 'op' && ['>', '<', '>=', '<=', '=', '==', '<>', '!='].includes(t.v)) {
      i++; const b = sum();
      return ({ '>': a > b, '<': a < b, '>=': a >= b, '<=': a <= b, '=': a === b, '==': a === b, '<>': a !== b, '!=': a !== b } as Record<string, any>)[t.v];
    }
    return a;
  };
  const and = () => { let v: any = cmp(); while (peek() && peek().t === 'id' && peek().v.toLowerCase() === 'and') { i++; const w = cmp(); v = !!v && !!w; } return v; };
  const or = () => { let v: any = and(); while (peek() && peek().t === 'id' && peek().v.toLowerCase() === 'or') { i++; const w = and(); v = !!v || !!w; } return v; };
  try {
    if (!toks.length) return { error: 'empty formula' };
    const value = or();
    if (i < toks.length) return { error: 'unexpected ' + toks[i].v };
    return { value };
  } catch (e: any) { return { error: e.message }; }
}

// ---------------------------------------------------------------- the branch decision on the day grid
export const mostLikelyOf = (project?: any) => ((project.ext && project.ext.F61 && project.ext.F61.mostLikely) || (project.spiderSource && project.spiderSource.schedmate && project.spiderSource.schedmate.mostLikely) || null);
// the state a switch takes: its formula when it has one in formula mode, its manual state otherwise
export function switchState(project?: any, a?: any) {
  const sw = a.sw || {};
  if (sw.mode === 'formula' && sw.formula) { const r = evalFormula(sw.formula, project); if (!r.error) return r.value ? 'Yes' : 'No'; }
  return sw.state === 'No' ? 'No' : 'Yes';
}
function decision(project?: any, forced?: any) {
  const acts = project.activities.map((a?: any) => ({ code: a.id, dph: dphOf(a), state: dphOf(a) === 'Switch' ? switchState(project, a) : null, prob: a.trig ? a.trig.prob : 0 }));
  const links: any[] = [];
  for (const a of project.activities) for (const p of [...(a.preds || []), ...(a.predsOff || []).filter((x?: any) => x.cx)]) links.push({ from: p.id, to: a.id, cond: p.cond });
  return branchState({ acts, links, mostLikely: mostLikelyOf(project), forced });
}
export function applyBranches(project?: any, { forced = null }: any = {}) {
  const bs = decision(project, forced);
  const base = project.spiderSource && !forced ? safeBase(project.spiderSource) : null;
  const acts = project.activities.map((a?: any) => {
    const all = [...(a.preds || []).map((p?: any) => ({ ...p })), ...(a.predsOff || []).filter((p?: any) => p.cx).map((p?: any) => ({ ...p }))];
    const plainOff = (a.predsOff || []).filter((p?: any) => !p.cx);
    const live: any[] = [], dead: any[] = [];
    for (const p of all) { delete p.cx; (linkLive(bs, { from: p.id, to: a.id, cond: p.cond }) ? live : dead).push(p); }
    let out = { ...a, preds: live };
    const off = [...plainOff, ...dead.map((p?: any) => ({ ...p, cx: true }))];
    if (off.length) out.predsOff = off; else delete out.predsOff;
    const isSw = dphOf(a) === 'Switch';
    if (isSw) out.sw = { ...(a.sw || {}), state: bs.states.get(a.id) };
    if (bs.cancelled.has(a.id)) {
      if (!a.cancelled) out.cx = { dur: a.dur, req: { ...(a.req || {}) }, ...(a.durH != null ? { durH: a.durH } : {}) };
      out = { ...out, cancelled: true, dur: 0, req: {} }; delete out.durH;
    } else if (a.cancelled) {
      const b = base && base.get(a.id), st = a.cx || {};
      out = { ...out, dur: b ? b.dur : st.dur ?? a.dur, req: b ? { ...b.req } : { ...(st.req || a.req || {}) } };
      if (st.durH != null) out.durH = st.durH;
      delete out.cancelled; delete out.cx;
    }
    return out;
  });
  return { project: { ...project, activities: acts }, cancelled: [...bs.cancelled], states: bs.states };
}
function safeBase(src?: any) { try { const p = spiderToProject(src).project; return new Map(p.activities.map((a?: any) => [a.id, a])); } catch { return null; } }

// ---------------------------------------------------------------- edits (project -> { project, cancelled } | { error }), the Spider source follows
const mapAct = (project?: any, id?: any, fn?: any) => { let hit = false; const activities = project.activities.map((a?: any) => { if (a.id !== id) return a; hit = true; return fn({ ...a }); }); return hit ? { ...project, activities } : null; };
function finish(p?: any) {
  const r = applyBranches(mirror(p));
  return { project: r.project, cancelled: r.cancelled, states: r.states };
}
export function makeSwitch(project?: any, id?: any) {
  const p = mapAct(project, id, (a?: any) => ({ ...a, dph: 'Switch', dur: 0, sw: a.sw || { state: 'Yes', mode: 'manual', formula: '' }, kind: undefined }));
  return p ? finish(p) : { error: 'no activity ' + id };
}
export function makeTrigger(project?: any, id?: any, prob = 30) {
  const p = mapAct(project, id, (a?: any) => ({ ...a, dph: 'Trigger', dur: 0, trig: a.trig || { prob, mc: true, desc: '' }, kind: undefined }));
  return p ? finish(p) : { error: 'no activity ' + id };
}
export function setSwitch(project?: any, id?: any, patch?: any) {
  if (patch.mode === 'formula' && patch.formula != null) { const r = evalFormula(patch.formula, project); if (r.error) return { error: 'formula: ' + r.error }; }
  const p = mapAct(project, id, (a?: any) => (dphOf(a) !== 'Switch' ? a : { ...a, sw: { state: 'Yes', mode: 'manual', formula: '', ...(a.sw || {}), ...patch } }));
  return p ? finish(p) : { error: 'no activity ' + id };
}
export function setTrigger(project?: any, id?: any, patch?: any) {
  if (patch.prob != null && !(n(patch.prob) >= 0 && n(patch.prob) <= 100)) return { error: 'a probability is between 0 and 100 %' };
  const p = mapAct(project, id, (a?: any) => (dphOf(a) !== 'Trigger' ? a : { ...a, trig: { prob: 0, mc: true, desc: '', ...(a.trig || {}), ...patch, ...(patch.prob != null ? { prob: n(patch.prob) } : {}) } }));
  return p ? finish(p) : { error: 'no activity ' + id };
}
// the condition of a link out of a switch or a trigger
export function setLinkCond(project?: any, pred?: any, succ?: any, type?: any, cond?: any) {
  if (!['Yes', 'No', 'Always'].includes(cond)) return { error: 'condition: Yes | No | Always' };
  const p = mapAct(project, succ, (a?: any) => {
    const fix = (list?: any) => (list || []).map((x?: any) => (x.id === pred && (x.type || 'FS') === (type || 'FS') ? { ...x, cond } : x));
    return { ...a, preds: fix(a.preds), ...(a.predsOff ? { predsOff: fix(a.predsOff) } : {}) };
  });
  return p ? finish(p) : { error: 'no activity ' + succ };
}
export function setMostLikely(project?: any, ml?: any) {
  const v = { on: !!ml.on, rule: ml.rule === 'threshold' ? 'threshold' : 'most_likely', threshold: n(ml.threshold) || 50 };
  return finish({ ...project, ext: { ...(project.ext || {}), F61: { ...((project.ext || {}).F61 || {}), mostLikely: v } } });
}
// outgoing links of a switch / trigger with their condition and whether they are taken now
export function outgoing(project?: any, id?: any) {
  const bs = decision(project);
  const out: any[] = [];
  for (const a of project.activities) for (const p of [...(a.preds || []), ...(a.predsOff || []).filter((x?: any) => x.cx)]) if (p.id === id) out.push({ succ: a.id, name: a.name, type: p.type || 'FS', cond: p.cond || (dphOf(project.activities.find((x?: any) => x.id === id)) === 'Trigger' ? '' : 'Always'), taken: bs.taken({ from: id, to: a.id, cond: p.cond }), cancelled: bs.cancelled.has(a.id) });
  return out;
}

function mirror(p?: any) {
  if (!p.spiderSource) return p;
  const src = cloneSrc(p.spiderSource);
  for (const a of p.activities) {
    const row = actRowOf(src, a.id); if (!row) continue;
    const t = dphOf(a);
    if (t === 'Switch') { row.DPH = 'Switch'; row.f_SwitchState = switchState(p, a); if (a.sw && a.sw.formula) row.f_SwitchCondition = a.sw.formula; else delete row.f_SwitchCondition; delete row.DurPlan; delete row.DurPlanD; }
    if (t === 'Trigger') { row.DPH = 'Trigger'; row.f_TriggerProb = String(n(a.trig && a.trig.prob)); row.f_DoMC = a.trig && a.trig.mc === false ? 'No' : 'Yes'; delete row.DurPlan; delete row.DurPlanD; }
    for (const q of [...(a.preds || []), ...(a.predsOff || [])]) {
      if (!q.cond) continue;
      const l = (src.links || []).find((x?: any) => String(x.PredCode) === q.id && String(x.SuccCode) === a.id && (SPIDER_TO_TYPE[String(x.TypeSF)] || 'FS') === (q.type || 'FS'));
      if (l) l.f_LinkCondition = q.cond;
      else (src.links = src.links || []).push({ PredCode: q.id, SuccCode: a.id, TypeSF: TYPE_TO_SPIDER[q.type || 'FS'], LagType: 'Time', LagUnit: 'Hour', f_UseInSched: 'Yes', f_LinkCondition: q.cond });
    }
  }
  const ml = p.ext && p.ext.F61 && p.ext.F61.mostLikely;
  if (ml) src.schedmate = { ...(src.schedmate || {}), mostLikely: ml };
  return { ...p, spiderSource: src };
}

// ---------------------------------------------------------------- what flipping a switch would do, before it is applied
export function previewFlip(project?: any, id?: any, E?: any) {
  const a = project.activities.find((x?: any) => x.id === id);
  if (!a || dphOf(a) !== 'Switch') return null;
  const cur = switchState(project, a), other = cur === 'Yes' ? 'No' : 'Yes';
  const solve = (p?: any) => { const c = E.solveCPM(p); return c.ok ? c.makespan : null; };
  const here = applyBranches(project), flip = setSwitch(project, id, { mode: 'manual', state: other });
  if ((flip as any).error) return { error: (flip as any).error };
  return {
    current: { state: cur, makespan: solve(here.project), cancelled: here.cancelled, scheduled: project.activities.length - here.cancelled.length },
    other: { state: other, makespan: solve((flip as any).project), cancelled: (flip as any).cancelled, scheduled: project.activities.length - (flip as any).cancelled.length, project: (flip as any).project },
  };
}

// ---------------------------------------------------------------- triggers in Monte Carlo (SP-05-47, SP-06-28, SP-09-11)
// Each iteration draws every Monte Carlo trigger with its probability (seeded, so the same seed gives the same result), applies the branches
// and solves the day grid. "Select most likely schedule" returns the outcome combination with the highest probability and the first
// iteration that drew it.
export function triggerMonteCarlo(project?: any, { E, iterations = 500, seed = 7 }: any = {}) {
  const trig = project.activities.filter((a?: any) => dphOf(a) === 'Trigger' && (!a.trig || a.trig.mc !== false));
  if (!trig.length) return { triggers: 0, iterations: 0 };
  const rnd = E.mulberry32(seed), combos = new Map<any, any>(), fired = Object.fromEntries(trig.map((t?: any) => [t.id, 0])), finishes: any[] = [];
  const memo = new Map<any, any>();
  for (let it = 0; it < iterations; it++) {
    const forced: Record<string, any> = {};
    for (const t of trig) { forced[t.id] = rnd() * 100 < n(t.trig && t.trig.prob); if (forced[t.id]) fired[t.id]++; }
    const key = trig.map((t?: any) => (forced[t.id] ? '1' : '0')).join('');
    let ms = memo.get(key);
    if (ms == null) { const c = E.solveCPM(applyBranches(project, { forced }).project); ms = c.ok ? c.makespan : null; memo.set(key, ms); }
    finishes.push(ms);
    const c = combos.get(key) || { key, count: 0, first: it, makespan: ms, prob: trig.reduce((p?: any, t?: any, k?: any) => p * (key[k] === '1' ? n(t.trig.prob) / 100 : 1 - n(t.trig.prob) / 100), 1) };
    c.count++; combos.set(key, c);
  }
  const list = [...combos.values()].sort((x?: any, y?: any) => y.prob - x.prob || x.key.localeCompare(y.key));
  const best = list[0];
  return { triggers: trig.length, ids: trig.map((t?: any) => t.id), iterations, fired, finishes, combos: list, mostLikely: best, picked: best.first };
}
