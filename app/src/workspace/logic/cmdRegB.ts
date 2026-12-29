// Script commands N..Z that were unsupported (parity/w4-regB), bound into the headless session (cmdSession.js). Each one calls a module a window already uses.
//   a: { S, E, cfg, cur, edit, openProject, calcSched, planCpm, fail, ... } as cmdParity.js gets it.
// A rule that Spider's documentation does not state is marked ASSUMED: here and in cmdRegBStatus.js.
import { structureList, treeOf } from './structures.js';
import { makeCtx } from './ctx.js';
import { levelledForApp } from '../../analysis/parity/spiderLevel.js';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { workPerDay } from '../../analysis/parity/spiderFloats.ts';
import { spendReport, COMMON_FIELDS, PERIODS } from './spendReport.ts';
import { sessionHandlers, putDoc } from './cmdRegBSession.ts';
import { structHandlers } from './cmdRegBStruct.ts';

export interface CmdStatement {
  name: string;
  pos: unknown[];
  opts: Record<string, unknown>;
}

export interface RegBSpendState {
  unit: string;
  cumulative: boolean;
  mats: string[];
  costs: string[];
  common: string[];
  res: Record<string, string[]>;
  delBlankRow: boolean;
  delBlankCol: boolean;
  plan: boolean;
  actual: boolean;
  fromTo: boolean;
  from: string;
  to: string;
  userFields: boolean;
  ignored: string[];
}

export interface RegBArgs {
  S: Record<string, any>;
  E?: Record<string, any>;
  cfg?: Record<string, any>;
  cur: () => Record<string, any>;
  edit?: (...args: any[]) => any;
  openProject?: (...args: any[]) => any;
  calcSched: (args: any[]) => any;
  planCpm: () => Record<string, any>;
  fail: (msg: string) => never;
  [k: string]: any;
}

export type RegBHandler = (st: CmdStatement) => Record<string, unknown>;

const yn = (fail: (msg: string) => never, k: string, v: unknown): boolean => { if (!/^[YN]$/i.test(String(v))) fail(k + ' must be Y or N, not "' + v + '"'); return /^Y/i.test(String(v)); };

export function regBHandlers(a: RegBArgs): Record<string, RegBHandler> {
  const { S, cfg, cur, fail } = a;

  // ------------------------------------------------ General Report (PROJSETSPENDREP*, PROJMAKESPENDREP*)
  // The parameters accumulate in S.spend until PROJSETSPENDREPRESET; PROJMAKESPENDREPWBS builds the table, stores it as a document and makes it current (the
  // PRD: "Report becomes current document afterwards"), so DOCFILEEXPORT / DOCJSONEXPORT write it. ASSUMED: document code SPENDREP_<structure code>.
  const fresh = (): RegBSpendState => ({ unit: 'DAY', cumulative: false, mats: [], costs: [], common: [], res: {}, delBlankRow: false, delBlankCol: false, plan: true, actual: true, fromTo: false, from: '', to: '', userFields: false, ignored: [] });
  const sp = (): RegBSpendState => (S.spend || (S.spend = fresh()));
  const codes = (st: CmdStatement): string[] => st.pos.map(String);
  const known = (list: string[], what: string, have: string[]): string[] => list.map(c => { if (!have.includes(c)) fail(what + ' "' + c + '" is not in the project (have: ' + (have.join(', ') || 'none') + ')'); return c; });
  const matsOf = (): string[] => ((cur().ext && cur().ext.F59 && cur().ext.F59.materials) || []).map((m: any) => m.code);
  const costsOf = (): string[] => ((cur().ext && cur().ext.F32 && cur().ext.F32.components) || []).filter((c: any) => String(c.id).startsWith('sp_')).map((c: any) => c.code);
  const resIds = (): string[] => (cur().resources || []).map((r: any) => r.id);
  const field = (f: unknown): string => { const hit = COMMON_FIELDS.find(x => x.toLowerCase() === String(f).toLowerCase()); if (!hit) return fail('field "' + f + '" is not one of ' + COMMON_FIELDS.join(', ')); return hit; };
  // ASSUMED: DATEFROM / DATETO are YYYY-MM-DD or DD/MM/YYYY (the script date of the standard variables); the PRD gives no format
  const isoDate = (k: string, v: unknown): string => {
    const s = String(v).trim(), a = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s), b = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(s), [y, m, dd] = a ? a.slice(1) : b ? [b[3], b[2], b[1]] : [], iso = y + '-' + m + '-' + dd;
    if (!y || new Date(Date.parse(iso + 'T00:00:00Z')).toISOString().slice(0, 10) !== iso) fail(k + ' must be a date (YYYY-MM-DD or DD/MM/YYYY), not "' + v + '"');
    return iso;
  };
  const setSpend = (st: CmdStatement) => {
    const d = sp();
    for (const [k, v] of Object.entries(st.opts)) {
      if (k === 'PERIOD') { const p = String(v).toUpperCase(); if (!PERIODS.includes(p)) fail('PERIOD must be ' + PERIODS.join(' | ') + ', not "' + v + '"'); d.unit = p; }
      else if (k === 'CUMULATIVE') d.cumulative = yn(fail, k, v);
      else if (k === 'DELBLANKROW') d.delBlankRow = yn(fail, k, v);
      else if (k === 'DELBLANKCOL') d.delBlankCol = yn(fail, k, v);
      else if (k === 'FROMTO') d.fromTo = yn(fail, k, v);
      else if (k === 'DATEFROM') d.from = isoDate(k, v);
      else if (k === 'DATETO') d.to = isoDate(k, v);
      else if (k === 'ACTUAL') d.actual = yn(fail, k, v);
      else if (k === 'PLAN') d.plan = yn(fail, k, v);
      else if (k === 'USERFIELDS') { const y = yn(fail, k, v); d.userFields = y && !!(cfg && cfg.spendUserFields); if (y && !d.userFields) d.ignored.push(k); } // Y: applied only when the session switch is on (the window's User fields checkbox), else kept and warned as before
      else d.ignored.push(k); // REVPOSITIVE, DELONLYCHILDBLANKROW and the layout keys: kept, not applied
    }
    if (!d.plan && !d.actual) fail('ACTUAL and PLAN cannot both be N: the report would have no data');
    return d.ignored.length ? { warnings: ['not applied by the report: ' + [...new Set(d.ignored)].join(', ')] } : {};
  };
  // the day-grid shape of the plan on screen: the CPM, or the Spider levelled plan (S / F / pieces); ASSUMED: an AIRL plan reports its own S / F when it has them
  // a Spider plan also carries the working time of each activity per day (slices: id -> [[project day, ms]]): the report splits an amount by it, as Spider does (MAT02, CPM42)
  const withSlices = (P: Record<string, any>, grid: Record<string, any>, net: any, span: (code: string) => [number, number] | []) => {
    const day0 = Date.parse(P.startDate + 'T00:00:00Z') / 86400000, slices = new Map<string, Array<[number, number]>>();
    net.tasks.forEach((t: any) => { const [s, e] = span(t.code); if (s != null && e != null) slices.set(t.code, workPerDay(net.cals[t.cal], s, e).map(([d, ms]: [number, number]) => [d - day0, ms])); });
    return { ...grid, slices };
  };
  const planGrid = (P: Record<string, any>) => { const pl = S.plan; if (pl.kind === 'rsc' && pl.run) return withSlices(P, levelledForApp(P, pl.run, { day0: Date.parse(P.startDate + 'T00:00:00Z') }), pl.run.net, (c: string) => { const r = pl.run.rows.get(c); return r ? [r.S, r.F] : []; }); if (pl.kind === 'airl' && pl.res && pl.res.S) return pl.res; if (pl.engine === 'spider') { const an = spiderAnalysis(P as any); return withSlices(P, a.planCpm(), an.net, (c: string) => { const r = an.byCode.get(c); return r ? [r.ES, r.EF] : []; }); } return a.planCpm(); };
  // the table of the report becomes the current document; ASSUMED layouts of the row sets other than WBS (the engine under them is the one checked against MAT01):
  // a structure (WBS, OBS): its groups, each followed by its activities and their assignments; PHASE: the chosen groups of a structure; OPER: the chosen activities;
  // RES: the chosen resources, each over every activity that needs it
  const resName = (P: Record<string, any>, r: string): string => ((P.resources || []).find((y: any) => y.id === r) || {}).name || r;
  const actRows = (P: Record<string, any>, x: any) => [{ code: x.id, name: x.name, acts: [x.id], leaf: true }, ...Object.keys(x.req || {}).filter(k => x.req[k] > 0).map(r => ({ code: r, name: resName(P, r), acts: [x.id], res: r }))];
  const spend = (P: Record<string, any>, cpm: Record<string, any>, layout: any[], docCode: string) => {
    const d = sp();
    if (d.fromTo && !d.from && !d.to) fail('FROMTO : Y needs DATEFROM or DATETO');
    if (d.fromTo && d.from && d.to && d.from > d.to) fail('DATEFROM must be on or before DATETO');
    const r: any = spendReport(P, cpm, d, layout);
    if (!r.ok) fail(r.error);
    const doc = putDoc(S, { title: 'General report ' + docCode, cols: r.cols, rows: r.rows }, 'SPENDREP_' + docCode, 'CODE');
    return { warnings: r.warnings, notes: [r.rows.length + ' rows, ' + (r.cols.length - 2) + ' columns, document ' + doc.code], report: { rows: r.rows.length, columns: r.cols.length, document: doc.code } };
  };
  // kind: 'WBS' (any structure, as the first version did), 'OBS' (type must fit), 'PHASE' (group codes, then the structure), 'DEPT' (ASSUMED: PHASE over an OBS: a department is an OBS node)
  const makeSpend = (kind: string): RegBHandler => (st) => {
    const grp = kind === 'PHASE' || kind === 'DEPT', P = cur(), pos = st.pos.map(String), strCode = grp ? pos[pos.length - 1] : pos[0];
    if (grp && pos.length < 2) fail(st.name + ' needs at least one group code and the structure code');
    const s = structureList(P).find((x: any) => x.code === strCode);
    if (!s) fail('no structure "' + strCode + '" (have: ' + structureList(P).map((x: any) => x.code).join(', ') + ')');
    if ((kind === 'OBS' || kind === 'DEPT') && s.type !== 'OBS') fail('structure ' + strCode + ' is a ' + s.type + ', not OBS');
    if (!S.plan) a.calcSched([]);
    const cpm = planGrid(P), tree = treeOf(P, s, makeCtx(P, cpm, P.startDate)), byId = new Map<string, any>(P.activities.map((x: any) => [x.id, x])), layout: any[] = [];
    // ASSUMED: a node of the main WBS of an imported Spider file keeps the Spider code of the wbsCont row with its name (the outline code '1' is ours)
    const spiderCode = (n: any): string => { const row = s.kind === 'main' && P.spiderSource && (P.spiderSource.wbsCont || []).find((r: any) => String(r.Name) === n.name); return row ? String(row.Code) : n.code; };
    const walk = (n: any) => {
      layout.push({ code: spiderCode(n), name: n.name, acts: n.all });
      for (const id of n.acts) layout.push(...actRows(P, byId.get(id)));
      for (const c of n.children) walk(tree.byCode.get(c));
    };
    if (grp) pos.slice(0, -1).forEach(c => walk(tree.byCode.get(c) || fail('no group ' + c + ' in structure ' + strCode)));
    else for (const n of tree.nodes.filter((x: any) => !x.parent)) walk(n);
    return spend(P, cpm, layout, strCode + (kind === 'PHASE' ? '_PHASE' : kind === 'DEPT' ? '_DEPT' : ''));
  };
  const makeOper: RegBHandler = (st) => {
    const P = cur(), ids = st.pos.map(String); if (!ids.length) fail(st.name + ' needs at least one activity code');
    if (!S.plan) a.calcSched([]);
    return spend(P, planGrid(P), ids.flatMap(id => actRows(P, P.activities.find((x: any) => x.id === id) || fail('no activity ' + id))), 'OPER');
  };
  const makeRes: RegBHandler = (st) => {
    const P = cur(), ids = st.pos.map(String); if (!ids.length) fail(st.name + ' needs at least one resource code');
    if (!S.plan) a.calcSched([]);
    const rows = ids.map(r => { const x = (P.resources || []).find((y: any) => y.id === r) || fail('no resource ' + r); return { code: r, name: x.name || r, acts: P.activities.filter((y: any) => (y.req || {})[r] > 0).map((y: any) => y.id), res: r }; });
    return spend(P, planGrid(P), rows, 'RES');
  };
  // ASSUMED layouts: PROJ = one row per chosen project, and only the open project can be reported (no other is loaded); MAT = a row per chosen material, which shows that material's
  // consumption and nothing else (cost and hours are not split by material in the model)
  const makeProj: RegBHandler = (st) => {
    const P = cur(), open = S.code || P.key, ids = st.pos.map(String); if (!ids.length) fail(st.name + ' needs at least one project code');
    if (!S.plan) a.calcSched([]);
    return spend(P, planGrid(P), ids.map(c => (c === open ? { code: c, name: P.name, acts: P.activities.map((x: any) => x.id) } : fail('project "' + c + '" is not the open project (open: ' + open + ')'))), 'PROJ');
  };
  const makeMat: RegBHandler = (st) => {
    const P = cur(), ids = known(codes(st), 'material', matsOf()); if (!ids.length) fail(st.name + ' needs at least one material code');
    if (!S.plan) a.calcSched([]);
    const all = P.activities.map((x: any) => x.id), mats = (P.ext && P.ext.F59 && P.ext.F59.materials) || [];
    return spend(P, planGrid(P), ids.map(c => ({ code: c, name: (mats.find((m: any) => m.code === c) || {}).name || c, acts: all, mat: c })), 'MAT');
  };
  const h: Record<string, RegBHandler> = {
    ...sessionHandlers(a),
    ...structHandlers(a),
    PROJSETSPENDREPRESET: () => { S.spend = fresh(); return {}; },
    PROJSETSPENDREP: setSpend,
    PROJSETSPENDREPMATALL: () => { sp().mats = matsOf(); return {}; },
    PROJSETSPENDREPMAT: (st) => { sp().mats = known(codes(st), 'material', matsOf()); return {}; },
    PROJSETSPENDREPCOSTALL: () => { sp().costs = costsOf(); return {}; },
    PROJSETSPENDREPCOST: (st) => { sp().costs = known(codes(st), 'cost component', costsOf()); return {}; },
    PROJSETSPENDREPCOMMONALL: () => { sp().common = COMMON_FIELDS.slice(); return {}; },
    PROJSETSPENDREPCOMMON: (st) => { sp().common = codes(st).map(field); return {}; },
    // ASSUMED: RESALL (code) gives every resource that general field; RESCOMMON (rescode, code) one resource one field; RES (codes) the workload of those resources
    PROJSETSPENDREPRESALL: (st) => { const f = field(st.pos[0] || 'WorkLoadSum'); sp().res = Object.fromEntries(resIds().map(r => [r, [f]])); return {}; },
    PROJSETSPENDREPRESCOMMON: (st) => { const [r] = known([String(st.pos[0] || '')], 'resource', resIds()), d = sp(); d.res[r] = [...new Set([...(d.res[r] || []), field(st.pos[1])])]; return {}; },
    PROJSETSPENDREPRES: (st) => { const d = sp(); for (const r of known(codes(st), 'resource', resIds())) d.res[r] = [...new Set([...(d.res[r] || []), 'WorkLoadSum'])]; return {}; },
    PROJMAKESPENDREPWBS: makeSpend('WBS'), PROJMAKESPENDREPOBS: makeSpend('OBS'), PROJMAKESPENDREPPHASE: makeSpend('PHASE'), PROJMAKESPENDREPDEPT: makeSpend('DEPT'), PROJMAKESPENDREPPROJ: makeProj, PROJMAKESPENDREPMAT: makeMat, PROJMAKESPENDREPOPER: makeOper, PROJMAKESPENDREPRES: makeRes,
  };
  // ASSUMED: PROJSETSPENDREPPAR (RES : r, MAT : m, COST : c, COMMON : f) is the keyed form of the single commands above (the PRD list of its values is cut off);
  // the other keys (RESCENT, MATCENT, MATSET, COSTCENT, TYPE, CALEN, USERFIELD, BASELINE, CREDIT, PERC, ALAP) have no counterpart in the report and are named in a warning
  const PAR: Record<string, string> = { RES: 'PROJSETSPENDREPRES', MAT: 'PROJSETSPENDREPMAT', COST: 'PROJSETSPENDREPCOST', COMMON: 'PROJSETSPENDREPCOMMON' };
  h.PROJSETSPENDREPPAR = (st) => {
    const left: string[] = [];
    for (const [k, v] of Object.entries(st.opts)) { if (PAR[k]) h[PAR[k]]({ ...st, pos: [v], opts: {} }); else left.push(k); }
    return left.length ? { warnings: ['not applied by the report: ' + left.join(', ')] } : {};
  };
  return h;
}
