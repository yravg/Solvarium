// Script commands that were stubs or unsupported (PRD §17, SCR-003): the handlers bound into the headless session (cmdSession.js).
// Each one calls the module a window already uses (eva.js, control.js, trendTable.js, ...), never a second calculation. The session hands in `a`, its helpers and state:
//   a: { S, E, cfg, cur, edit, openProject, calcSched, fail, dayOf, dateOfDay, dayFinish, readB, readDirB, readText, writeB, joinPath, planReport, r2 }
// A rule that Spider's documentation does not state is marked ASSUMED: here and in the command note of cmdRegistry.js.
import { evaCompute } from './eva.js';
import { truncate } from './control.js';
import { makeCtx } from './ctx.js';
import { calcModel, normalizeModel } from './costModel.js';
import { normalizeCentres } from './costCentres.js';
import { normalizeMaterials } from './materials.js';
import { revisions, trendObjects, trendTable, varianceTable } from './trendTable.js';
import { syncSpiderSource } from '../../io/spiderEdit.js';
import { reviveProject } from '../../projects/store.js';
import { isoAddDays } from '../../util/dates.js';

// Spider doc (PROJSETCOST): period MON | QUAR | YEAR; typeeva / typemirr COMMON (general field, code CostTotal) | COST (cost component) | COSTCENT (cost center)
const PERIODS = { MON: 'MON', M: 'MON', QUAR: 'QUAR', Q: 'QUAR', YEAR: 'YEAR', Y: 'YEAR' }; // the one-letter forms are what the NPV script commands of the app take
const YN_COST = ['USEDISCOUNT', 'SIMPLE', 'END', 'DEFPF', 'CALCEVA'];
const PARAM_TYPES = ['COMMON', 'COST', 'COSTCENT'];
const COST_KEYS = ['PERIOD', 'USEDISCOUNT', 'SIMPLE', 'END', 'PF', 'CODEEVA', 'TYPEEVA', 'CALCEVA', 'DEFPF', 'CODEMIRR', 'TYPEMIRR'];

export function parityHandlers(a) {
  const { S, cur, fail } = a;

  // ------------------------------------------------ PROJSETCOST / PROJCALCEVA
  // TYPEEVA COMMON (CODEEVA CostTotal) = the total cost; COST = one cost component; COSTCENT = one cost center (the F46 cost bases)
  const evaParam = (o) => {
    const type = o.TYPEEVA || 'COMMON', code = o.CODEEVA;
    if (type === 'COMMON') { if (code != null && code !== 'CostTotal') fail('CODEEVA ' + code + ' is not an EVA general field (CostTotal)'); return { param: { kind: 'cost' } }; }
    const P = cur(), cm = normalizeModel(P.ext && P.ext.F32, P), cc = normalizeCentres(P.ext && P.ext.F58);
    const hit = type === 'COST' ? cm.components.find(c => c.code === code) : cc.centres.find(c => c.code === code);
    if (!hit) fail('TYPEEVA : ' + type + ' needs CODEEVA : <' + (type === 'COST' ? 'cost component' : 'cost center') + ' code>; there is none called "' + code + '"');
    return { param: type === 'COST' ? { kind: 'component', component: hit.id } : { kind: 'centre', centre: hit.id }, cost: true };
  };
  const setCost = (st) => {
    const o = {};
    for (const [k, v] of Object.entries(st.opts)) {
      if (!COST_KEYS.includes(k)) continue; // the registry already warned about an unknown key
      if (k === 'PERIOD') { const p = PERIODS[String(v).toUpperCase()]; if (!p) fail('PERIOD must be MON, QUAR or YEAR, not "' + v + '"'); o[k] = p; }
      else if (k === 'TYPEEVA' || k === 'TYPEMIRR') { if (!PARAM_TYPES.includes(String(v).toUpperCase())) fail(k + ' must be COMMON, COST or COSTCENT, not "' + v + '"'); o[k] = String(v).toUpperCase(); }
      else if (YN_COST.includes(k)) { if (!/^[YN]$/i.test(v)) fail(k + ' must be Y or N, not "' + v + '"'); o[k] = String(v).toUpperCase(); }
      else if (k === 'PF') { const n = Number(v); if (!(n > 0) || !Number.isFinite(n)) fail('PF must be a number above zero, not "' + v + '"'); o[k] = n; }
      else o[k] = v;
    }
    S.costOpts = { ...S.costOpts, ...o };
    const npv = ['PERIOD', 'USEDISCOUNT', 'SIMPLE', 'END', 'CODEMIRR', 'TYPEMIRR'].filter(k => k in o);
    return { notes: [Object.keys(o).length + ' options kept; PF, DEFPF, TYPEEVA, CODEEVA feed PROJCALCEVA' + (npv.length ? '; ' + npv.join(', ') + ' are the NPV / IRR options (kept for that calculation)' : '')] };
  };
  const calcEva = () => {
    const P = cur(), w = [], o = S.costOpts || {}, { param, cost: needCost } = evaParam(o); if (!S.plan) a.calcSched(w);
    const base = S.base && S.base.project;
    if (!base) w.push('no baseline (PROJSETBASEPROJ): the project is its own baseline, so planned value follows its current plan');
    const pf = o.PF > 0 && o.DEFPF !== 'Y' ? o.PF : null; // PF wins unless DEFPF : Y asks for the default 1 / CPI
    const cost = needCost ? { calc: calcModel(normalizeModel(P.ext && P.ext.F32, P), makeCtx(P, S.plan.cpm, P.startDate), { materials: normalizeMaterials(P.ext && P.ext.F59) }), cmodel: normalizeCentres(P.ext && P.ext.F58) } : null;
    const r = evaCompute({ project: P, baseline: base || P, startDate: P.startDate, param, pf, cost });
    if (!r.ok) fail('EVA not calculated (' + r.reason + '): ' + (r.reason === 'no-cost' ? 'no activity carries a budget' : 'see the EVA window for this reason'));
    const e = r.project, f = (x) => (x == null ? null : a.r2(x)), g = (x) => (x == null ? null : Math.round(x * 1e4) / 1e4);
    if (e.noActual) w.push('no actual cost in the project (cost archive or imported actuals): CPI, CV and EAC are not defined');
    return { warnings: w, report: { ...a.planReport(), eva: { param: param.kind, bac: f(e.bac), bcws: f(e.bcws), bcwp: f(e.bcwp), acwp: f(e.acwp), sv: f(e.sv), cv: f(e.cv), spi: g(e.spi), cpi: g(e.cpi), pf: g(e.pf), eac: f(e.eac), vac: f(e.vac),
      plannedPct: e.bac ? f(100 * e.bcws / e.bac) : 0, earnedPct: e.bac ? f(100 * e.bcwp / e.bac) : 0 } }, notes: ['earned value against ' + (base ? 'the baseline project ' + S.base.code + ' ' + S.base.ver : 'the project itself') + ', parameter ' + param.kind] };
  };

  // ------------------------------------------------ PROJTRUNCATE
  const truncateCmd = (st) => {
    const P = cur(), [s0, f0] = st.pos; if (!s0 || !f0) fail('PROJTRUNCATE needs start and finish dates (dd/mm/yyyy)');
    const from = a.dayOf(P, s0), to = a.dayOf(P, f0); if (from == null || to == null) fail('start and finish must be dates (dd/mm/yyyy or yyyy-mm-dd): ' + s0 + ', ' + f0);
    const r = truncate(P, { mode: 'interval', from, to, link: 'snet' }); if (!r.ok) fail(r.error);
    const sync = syncSpiderSource(r.project), w = sync.unsupported && sync.unsupported.length ? ['the Spider source cannot carry the truncation: the Spider view is stale and the day grid is used'] : [];
    const code = S.code + '_TRUNC'; // ASSUMED: the Spider text does not name the truncated project; the original stays open under its code
    a.openProject(sync.project, code, S.ver);
    return { warnings: w, report: { truncate: { kept: r.kept, removed: r.removed, removedIds: r.removedIds, from: a.dateOfDay(P, from), to: a.dateOfDay(P, to) } }, notes: ['truncated project ' + code + ' is the current project; links from removed work start no earlier than ' + a.dateOfDay(P, from)] };
  };

  // ------------------------------------------------ PROJRECREATETRENDVAR
  const trendVar = () => {
    const P = cur(), w = []; if (!P.startDate) fail('the project has no start date');
    const vers = new Map(); // version -> { project }, saved versions of this code plus the open one
    for (const f of a.readDirB('storage')) {
      const m = f.name.startsWith(S.code + '.') && f.name.endsWith('.sprj.json') ? f.name.slice(S.code.length + 1, -'.sprj.json'.length) : null; if (!m || m === S.ver) continue;
      try { vers.set(m, reviveProject(a.E, JSON.stringify(JSON.parse(new TextDecoder().decode(f.bytes)).project))); } catch { w.push('version ' + m + ' could not be read: left out'); }
    }
    vers.set(S.ver, P);
    const list = [...vers].sort((x, y) => x[0].localeCompare(y[0], undefined, { numeric: true })).map(([ver, p]) => ({ label: ver, project: p, startDate: p.startDate || P.startDate, cutoff: isoAddDays(p.startDate || P.startDate, p.dataDate | 0) }));
    const { revs, skipped } = revisions(list); for (const s of skipped) w.push('version ' + s + ' does not solve: left out');
    if (revs.length < 2) w.push('only one version of ' + S.code + ' (save the versions with PROJSAVEAS): the trend has one point');
    const objects = trendObjects(revs); if (!objects.length) fail('no version to follow');
    const groups = trendTable(revs, objects).map(g => ({ object: g.object.code, rows: varianceTable(revs, g).map(p => ({ version: p.version, date: p.date, dPrev: p.dPrev, dBase: p.dBase })) }));
    S.trend = groups;
    return { warnings: w, report: { trend: { ...groups[0], more: groups.slice(1) } }, notes: ['variance of ' + groups.length + ' object(s) over ' + revs.length + ' version(s), in working days of the activity calendar'] };
  };

  const kept = (st) => { Object.assign(S.fileOptions, st.opts); return { notes: ['options kept'] }; }; // replaced in the selector stage
  return { PROJSETSCHEDCOST: kept, PROJSETSCHEDCOSTCENT: kept, PROJSETSCHEDMAT: kept, PROJSETSCHEDMATCENT: kept, PROJSETSCHEDMATSET: kept, PROJSETCOST: setCost, PROJCALCEVA: calcEva, PROJTRUNCATE: truncateCmd, PROJRECREATETRENDVAR: trendVar };
}
