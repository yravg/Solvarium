// F01 Part C: the read-only pages of Activity properties, as pure data over models that already exist. Nothing here changes a project, and no number is
// invented: a value the engine does not compute comes back `{ off: true }` and the dialog prints "engine support off".
//
//   calcMoreOf(project, id, o)   Calculated data  -> [{ key, text, off?, hint? }]  Spider float set + drag + critical type + delay reason + EVA + finance
//   linksOf(project, id, o)      Links            -> { rows, off } per predecessor link: calendar, lag unit, driving, condition, second lag, state
//   additionalOf(project, id)    Additional       -> { members, interruptions }     OBS / RBS / MBS membership with phase manager, work interruptions
//
// o for calcMoreOf = { useTargets + cpm (T-07 target variance rows), srow (spiderAnalysis row, null off the Spider profile), drag (Map code -> { h, d }), dragPending, delayText, hasRun, startDate }.
import { spiderCell } from '../../analysis/gantt/spiderCols.js';
import { evaCompute } from './eva.js';
import { explainWhy } from './whyTrace.js';
import * as ST from './structures.js';
import * as IN from './interruptions.js';
import * as RM from './resModel.js';

const r2 = (v) => String(Math.round(v * 100) / 100);
const pair = (col, srow, o) => ['h', 'd'].map(u => spiderCell(col, srow, { unit: u, drag: o.drag, pending: o.dragPending }).text).join(' · ');
const OFF = (key, hint) => ({ key, off: true, ...(hint ? { hint } : {}) });

/** EVA numbers of one activity (F46, the project is its own baseline) -> { acwp, bcwp, bcws, spi } | { off, hint } */
export function evaOf(project, id, startDate) {
  let r; try { r = evaCompute({ project, startDate }); } catch { return { off: true, hint: 'error' }; }
  if (!r.ok) return { off: true, hint: r.reason };
  const x = r.activities.find(a => a.id === id);
  return x ? { acwp: x.acwp, bcwp: x.bcwp, bcws: x.bcws, spi: x.spi } : { off: true, hint: 'no-budget' };
}

export function calcMoreOf(project, id, o = {}) {
  const a = project.activities.find(x => x.id === id) || {}, srow = o.srow || null, out = [];
  for (const [key, col] of [['tf', 'tf'], ['finFloat', 'tff'], ['ff', 'ff'], ['super', 'sup'], ['flexStart', 'fxs'], ['flexFin', 'fxf'], ['drag', 'drag']]) out.push(srow ? { key, text: pair(col, srow, o), pending: col === 'drag' && !!o.dragPending } : OFF(key, 'spider'));
  out.push(srow ? { key: 'critType', text: srow.critType || '–' } : OFF('critType', 'spider'));
  out.push(o.delayText ? { key: 'delay', text: o.delayText } : o.hasRun ? { key: 'delay', text: '—' } : OFF('delay', 'level'));
  const ev = evaOf(project, id, o.startDate);
  for (const k of ['acwp', 'bcwp', 'bcws']) out.push(ev.off ? OFF(k, ev.hint) : { key: k, text: Math.round(ev[k]).toLocaleString('en-GB') });
  out.push(ev.off ? OFF('spi', ev.hint) : ev.spi == null ? { key: 'spi', text: '—' } : { key: 'spi', text: r2(ev.spi) });
  out.push(a.dph === 'Trigger' && a.trig && a.trig.prob != null ? { key: 'prob', text: r2(+a.trig.prob) + ' %' } : OFF('prob'));
  for (const k of ['npv', 'irr', 'mirr', 'critIndex']) out.push(OFF(k, k === 'critIndex' ? 'mc' : 'f73')); // project-level NPV / IRR / MIRR live in F73; the criticality index is a Monte Carlo result
  if (o.useTargets && o.cpm) { // T-07 (opt-in): plan minus target, in days of the day grid; ASSUMED sign: positive = later than the target; targetFin is stored exclusive like the plan's finish
    const v = (t, plan) => (t == null || plan == null ? '—' : (plan - t > 0 ? '+' : '') + (plan - t) + ' d');
    out.push({ key: 'tgtStartVar', text: v(a.targetStart, o.cpm.ES[id]) }, { key: 'tgtFinVar', text: v(a.targetFin, o.cpm.EF[id]) });
  }
  return out;
}

const TYPE = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
const str = (v) => (v == null ? '' : String(v));

/** the links into one activity: the live ones, then the ones kept off the schedule (a branch not taken, f_UseInSched = No). o = { cpm } for the driving flag */
export function linksOf(project, id, o = {}) {
  const a = project.activities.find(x => x.id === id); if (!a) return null;
  const src = project.spiderSource, srcRows = src ? src.links || [] : [];
  const why = o.cpm ? explainWhy({ project, cpm: o.cpm, id }) : null;
  const one = (l, state) => {
    const type = l.type || 'FS', s = srcRows.find(x => str(x.PredCode) === l.id && str(x.SuccCode) === id && (str(x.TypeSF) || TYPE.FS) === TYPE[type]), sp = l.spider || {};
    const w = state === 'live' && why && why.ok ? why.links.find(x => x.id === l.id && x.type === type) : null;
    return {
      id: l.id, type, lag: l.lag || 0, state: s && str(s.f_BrokenLink) === 'Yes' ? 'broken' : state,
      cond: l.cond || (s && str(s.f_LinkCondition)) || 'Always',
      calendar: s ? str(s.Calen) || null : null, // Spider link calendar: only a Spider source has one
      lagUnit: sp.lagUnit ? (sp.lagType === 'Volume' && sp.lagUnit === 'Hour' ? 'Unit of volume' : sp.lagUnit) : null, lagType: sp.lagType || null, lagRaw: sp.lag != null ? sp.lag : null,
      lag2: s && str(s.f_Double) === 'Yes' ? { value: str(s.f_Lag2), unit: str(s.f_LagUnit2) || 'Hour', calendar: str(s.f_Calen2) || null } : null,
      drives: w ? !!w.drives : null,
    };
  };
  const rows = (a.preds || []).map(l => one(l, 'live')).concat((a.predsOff || []).map(l => one(l, l.cx ? 'condition' : 'off')));
  return { rows, off: ['remainingLag'] }; // the remaining lag after progress is not a quantity the engine computes
}

/** Additional page: the node of this activity in every structure (OBS / RBS / MBS ... besides the WBS), the phase manager of that node, and the work interruptions (F69) */
export function additionalOf(project, id) {
  const a = project.activities.find(x => x.id === id); if (!a) return null;
  const attrs = (RM.extOf(project, 'F21') || {}).attrs || {}, m = ST.membership(project, a);
  const members = ST.structureList(project).map(s => {
    const n = m[s.code];
    return { code: s.code, type: s.type, name: s.name, node: n ? n.name : null, nodeCode: n ? n.code : null, manager: n && attrs[s.code] && attrs[s.code][n.code] ? str(attrs[s.code][n.code].manager) : '' };
  });
  const i = IN.intrOf(a), stages = IN.stageRows(project, a);
  const has = !!(i.split || i.continuous || i.minChunk > 0 || stages.length);
  return { members, interruptions: has ? { split: !!i.split, continuous: !!i.continuous, minChunk: i.minChunk > 0 ? i.minChunk : null, minChunkUnit: i.minChunkUnit || 'Hour', stages, mode: IN.optionsOf(project).mode || 'off' } : null };
}
