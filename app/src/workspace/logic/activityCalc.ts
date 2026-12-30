// F01 Part C: the read-only pages of Activity properties, as pure data over models that already exist. Nothing here changes a project, and no number is
// invented: a value the engine does not compute comes back `{ off: true }` and the dialog prints "engine support off".
//
//   calcMoreOf(project, id, o)   Calculated data  -> [{ key, text, off?, hint? }]  Spider float set + drag + critical type + delay reason + EVA + finance
//   linksOf(project, id, o)      Links            -> { rows, off } per predecessor link: calendar, lag unit, driving, condition, second lag, state
//   additionalOf(project, id)    Additional       -> { members, interruptions }     OBS / RBS / MBS membership with phase manager, work interruptions
//
// o for calcMoreOf = { useTargets + cpm (T-07 target variance rows), srow (spiderAnalysis row, null off the Spider profile), drag (Map code -> { h, d }), dragPending, delayText, hasRun, startDate,
//   asap ({ S, F } ms of the Spider RSC run row, the resource-constrained early dates; null without a run), fmtMs (ms -> text), risk (the Monte Carlo result an.risk.result: risk.crit[id] = criticality index 0..1),
//   resolving (a resource-constrained re-run is in flight after an edit: the values that come from the run are pending, not off) }.
import { spiderCell } from '../../analysis/gantt/spiderCols.ts';
import { evaCompute } from './eva.ts';
import { explainWhy } from './whyTrace.ts';
import * as ST from './structures.ts';
import * as IN from './interruptions.js';
import * as RM from './resModel.js';

export interface CalcMoreRow {
  key: string;
  text?: string;
  off?: boolean;
  hint?: string;
  pending?: boolean;
  code?: string;
}

export interface ActivityLinkDetail {
  id: string;
  type: string;
  lag: number;
  state: string;
  cond: string;
  src: boolean;
  calendar: string | null;
  lagUnit: string | null;
  lagType: string | null;
  lagRaw: any;
  lag2: { value: string; unit: string; calendar: string | null } | null;
  drives: boolean | null;
}

export interface ActivityAdditionalInfo {
  members: Array<{ code: string; type: string; name: string; node: string | null; nodeCode: string | null; manager: string }>;
  interruptions: { split: boolean; continuous: boolean; minChunk: number | null; minChunkUnit: string; stages: any[]; mode: string } | null;
}

const r2 = (v: number): string => String(Math.round(v * 100) / 100);
const pair = (col: string, srow: any, o: any): string => ['h', 'd'].map(u => spiderCell(col, srow, { unit: u, drag: o.drag, pending: o.dragPending }).text).join(' · ');
const OFF = (key: string, hint?: string): CalcMoreRow => ({ key, off: true, ...(hint ? { hint } : {}) });

/** EVA numbers of one activity (F46, the project is its own baseline) -> { acwp, bcwp, bcws, spi } | { off, hint } */
export function evaOf(project: any, id: string, startDate?: string): { acwp: number; bcwp: number; bcws: number; spi: number | null; off?: false } | { off: true; hint: string } {
  let r: any; try { r = evaCompute({ project, startDate }); } catch { return { off: true, hint: 'error' }; }
  if (!r.ok) return { off: true, hint: r.reason };
  const x = r.activities.find((a: any) => a.id === id);
  return x ? { acwp: x.acwp, bcwp: x.bcwp, bcws: x.bcws, spi: x.spi } : { off: true, hint: 'no-budget' };
}

export function calcMoreOf(project: any, id: string, o: Record<string, any> = {}): CalcMoreRow[] {
  const a = project.activities.find((x: any) => x.id === id) || {}, srow = o.srow || null, out: CalcMoreRow[] = [];
  for (const [key, col] of [['tf', 'tf'], ['finFloat', 'tff'], ['ff', 'ff'], ['super', 'sup'], ['flexStart', 'fxs'], ['flexFin', 'fxf'], ['drag', 'drag']]) out.push(srow ? { key, text: pair(col, srow, o), pending: col === 'drag' && !!o.dragPending } : OFF(key, 'spider'));
  out.push(srow ? { key: 'critType', text: srow.critType || '–', ...(srow.critType ? { code: srow.critType } : {}) } : OFF('critType', 'spider'));
  // ASAP = the early dates after resource levelling (Spider AsapStart / AsapFin of an RSC run); ALAP = the late dates, shown on the page's Spider box as Late start / finish
  const fm: (ms: number) => string = o.fmtMs || ((ms: number) => String(ms));
  const wait = (k: string): CalcMoreRow => (o.resolving && srow ? { key: k, pending: true } : OFF(k, srow ? 'level' : 'spider'));
  out.push(o.asap ? { key: 'asapS', text: fm(o.asap.S) } : wait('asapS'), o.asap ? { key: 'asapF', text: fm(o.asap.F) } : wait('asapF'));
  out.push(o.delayText ? { key: 'delay', text: o.delayText } : o.hasRun ? { key: 'delay', text: '—' } : o.resolving ? { key: 'delay', pending: true } : OFF('delay', 'level'));
  const ev = evaOf(project, id, o.startDate);
  for (const k of ['acwp', 'bcwp', 'bcws'] as const) out.push(ev.off ? OFF(k, ev.hint) : { key: k, text: Math.round(ev[k]).toLocaleString('en-GB') });
  out.push(ev.off ? OFF('spi', ev.hint) : ev.spi == null ? { key: 'spi', text: '—' } : { key: 'spi', text: r2(ev.spi) });
  out.push(a.dph === 'Trigger' && a.trig && a.trig.prob != null ? { key: 'prob', text: r2(+a.trig.prob) + ' %' } : o.risk ? { key: 'prob', text: '—' } : OFF('prob')); // a Trigger's own probability; anything else has none (a dash once a run exists)
  for (const k of ['npv', 'irr', 'mirr']) out.push(OFF(k, 'f73')); // project-level NPV / IRR / MIRR live in F73
  const ci = o.risk && o.risk.crit ? o.risk.crit[id] : undefined; // the criticality index is a Monte Carlo result: the share of iterations in which the activity is critical
  out.push(o.risk ? { key: 'critIndex', text: ci == null ? '—' : (Math.round(ci * 1e4) / 1e4).toFixed(4) } : OFF('critIndex', 'mc'));
  if (o.useTargets && o.cpm) { // T-07 (opt-in): plan minus target, in days of the day grid; ASSUMED sign: positive = later than the target; targetFin is stored exclusive like the plan's finish
    const v = (t: number | null | undefined, plan: number | null | undefined): string => (t == null || plan == null ? '—' : (plan - t > 0 ? '+' : '') + (plan - t) + ' d');
    out.push({ key: 'tgtStartVar', text: v(a.targetStart, o.cpm.ES[id]) }, { key: 'tgtFinVar', text: v(a.targetFin, o.cpm.EF[id]) });
  }
  return out;
}

const TYPE: Record<string, string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
const str = (v: unknown): string => (v == null ? '' : String(v));

/** the links into one activity: the live ones, then the ones kept off the schedule (a branch not taken, f_UseInSched = No). o = { cpm } for the driving flag */
export function linksOf(project: any, id: string, o: { cpm?: any } = {}): { rows: ActivityLinkDetail[]; off: string[] } | null {
  const a = project.activities.find((x: any) => x.id === id); if (!a) return null;
  const src = project.spiderSource, srcRows: any[] = src ? src.links || [] : [];
  const why: any = o.cpm ? explainWhy({ project, cpm: o.cpm, plan: null, id }) : null;
  const one = (l: any, state: string): ActivityLinkDetail => {
    const type = l.type || 'FS', s = srcRows.find(x => str(x.PredCode) === l.id && str(x.SuccCode) === id && (str(x.TypeSF) || TYPE.FS) === TYPE[type]), sp = l.spider || {};
    const w = state === 'live' && why && why.ok && why.links ? why.links.find((x: any) => x.id === l.id && x.type === type) : null;
    return {
      id: l.id, type, lag: l.lag || 0, state: s && str(s.f_BrokenLink) === 'Yes' ? 'broken' : state,
      cond: l.cond || (s && str(s.f_LinkCondition)) || 'Always',
      src: !!s, // a live row of the Spider source exists: unit, calendar and 2nd lag can be edited
      calendar: s ? str(s.Calen) || null : null, // Spider link calendar: only a Spider source has one
      lagUnit: sp.lagUnit ? (sp.lagType === 'Volume' && sp.lagUnit === 'Hour' ? 'Unit of volume' : sp.lagUnit) : null, lagType: sp.lagType || null, lagRaw: sp.lag != null ? sp.lag : null,
      lag2: s && str(s.f_Double) === 'Yes' ? { value: str(s.f_Lag2), unit: str(s.f_LagUnit2) || 'Hour', calendar: str(s.f_Calen2) || null } : null,
      drives: w ? !!w.drives : null,
    };
  };
  const rows = (a.preds || []).map((l: any) => one(l, 'live')).concat((a.predsOff || []).map((l: any) => one(l, l.cx ? 'condition' : 'off')));
  return { rows, off: ['remainingLag'] }; // the remaining lag after progress is not a quantity the engine computes
}

/** Additional page: the node of this activity in every structure (OBS / RBS / MBS ... besides the WBS), the phase manager of that node, and the work interruptions (F69) */
export function additionalOf(project: any, id: string): ActivityAdditionalInfo | null {
  const a = project.activities.find((x: any) => x.id === id); if (!a) return null;
  const attrs: Record<string, any> = (RM.extOf(project, 'F21') || {}).attrs || {}, m: Record<string, any> = ST.membership(project, a);
  const members = ST.structureList(project).map((s: any) => {
    const n = m[s.code];
    return { code: s.code, type: s.type, name: s.name, node: n ? n.name : null, nodeCode: n ? n.code : null, manager: n && attrs[s.code] && attrs[s.code][n.code] ? str(attrs[s.code][n.code].manager) : '' };
  });
  const i = IN.intrOf(a), stages = IN.stageRows(project, a);
  const has = !!(i.split || i.continuous || i.minChunk > 0 || stages.length);
  return { members, interruptions: has ? { split: !!i.split, continuous: !!i.continuous, minChunk: i.minChunk > 0 ? i.minChunk : null, minChunkUnit: i.minChunkUnit || 'Hour', stages, mode: IN.optionsOf(project).mode || 'off' } : null };
}
