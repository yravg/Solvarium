// Script commands that were stubs or unsupported (PRD §17, SCR-003): the handlers bound into the headless session (cmdSession.js).
// Each one calls the module a window already uses (eva.js, control.js, trendTable.js, ...), never a second calculation. The session hands in `a`, its helpers and state:
//   a: { S, E, cfg, cur, edit, openProject, calcSched, fail, dayOf, dateOfDay, dayFinish, readB, readDirB, readText, writeB, joinPath, planReport, r2, projectText }
// A rule that Spider's documentation does not state is marked ASSUMED: here and in the command note of cmdRegistry.js.
import { evaCompute } from './eva.js';
import { truncate } from './control.js';
import { makeCtx } from './ctx.js';
import { calcModel, normalizeModel } from './costModel.js';
import { normalizeCentres } from './costCentres.js';
import { normalizeMaterials } from './materials.js';
import { MAIN, mainTree } from './structures.js';
import { splitPhase, mergePreview, applyMerge } from './measure.js';
import { defaultOptions, planPayments, addMilestones, rerun } from './payments.js';
import { newProgramme, programmeDates, sharedLevel } from './portfolio.js';
import { MODELS } from './riskCurves.js';
import { scenOf, finishTriples } from './riskScenarios.js';
import { targetRows, probOfValue, DEFAULT_PROB } from './riskTargets.js';
import { simulate } from '../../analysis/risk/mc.js';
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
  const { S, cfg, cur, fail } = a;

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

  // ------------------------------------------------ phases: SETDISTRPROJ, SETPROJMERGEOPTIONS, PROJDISTRIBUTEPHASE, PROJCONSOLIDATEPHASE, PROJCREATEPAYMENTPHASE
  // Spider doc: PROJDISTRIBUTEPHASE / PROJCONSOLIDATEPHASE (phasecode, strcode), PROJCREATEPAYMENTPHASE (phasecode1 .. phasecodeN, strcode); phasecode = phase code, strcode = WBS code.
  // Only the main WBS (struct_main, "WBS 1") holds phases here. The phase is a project file <code>-<phase code>.<ver>.sprj.json (ASSUMED name; the "." of an outline code becomes "_").
  const DISTR_KEYS = ['RES', 'MAT', 'COST', 'CALEN', 'OPTIONS'];
  const yn = (k, v) => { if (!/^[YN]$/i.test(v)) fail(k + ' must be Y or N, not "' + v + '"'); return String(v).toUpperCase() === 'Y'; };
  const phaseOf = (code, str) => {
    if (code == null || str == null || code === '' || str === '') fail('needs the phase code and the WBS code: (phasecode, strcode)');
    if (str !== MAIN && String(str).toLowerCase() !== 'wbs 1') fail('WBS "' + str + '" is not the main WBS (struct_main or WBS 1): only its phases can be distributed');
    const t = mainTree(cur()), n = t.byCode.get(String(code)) || t.nodes.find(x => x.path === code || x.name === code);
    return n || fail('no phase "' + code + '" in WBS 1 (outline codes or phase names)');
  };
  const subName = (n) => S.code + '-' + n.code.replace(/\./g, '_');
  const subFile = (n) => a.joinPath('storage', subName(n) + '.' + S.ver + '.sprj.json');
  const setDistr = (st) => {
    const o = {}; for (const [k, v] of Object.entries(st.opts)) if (DISTR_KEYS.includes(k)) o[k] = yn(k, v);
    S.distr = { ...S.distr, ...o }; return { notes: [Object.keys(o).length + ' options kept for PROJDISTRIBUTEPHASE'] };
  };
  const MERGE_OBJECT = { MERGE: 'merge changes of existing objects', EXIST: 'leave existing objects, add new ones only', NEW: 'create changed objects as new ones' };
  const setMerge = (st) => {
    if (!('OBJECT' in st.opts)) fail('needs OBJECT : MERGE | EXIST | NEW');
    const v = String(st.opts.OBJECT).toUpperCase(); if (!MERGE_OBJECT[v]) fail('OBJECT must be MERGE, EXIST or NEW, not "' + st.opts.OBJECT + '"');
    S.merge = { ...S.merge, OBJECT: v }; return { notes: ['OBJECT ' + v + ': ' + MERGE_OBJECT[v]] };
  };
  const distribute = (st) => {
    const P = cur(), n = phaseOf(st.pos[0], st.pos[1]), o = { ...S.distr }, w = [];
    for (const k of ['MAT', 'COST', 'OPTIONS']) if (o[k]) w.push(k + ' : Y is not applied: the sub-project keeps the whole cost, material and option model of the master');
    const sp = splitPhase(P, n.path, { baseVersion: S.ver }); if (!sp.carries.activities) fail('the phase "' + n.path + '" holds no activities');
    const ids = new Set(sp.project.activities.map(x => x.id));
    const acts = sp.project.activities.map(x => ({ ...x, preds: x.preds.filter(p => ids.has(p.id)) })); // links to work outside the phase stay with the master (the base snapshot keeps them)
    const used = new Set(acts.flatMap(x => Object.keys(x.req || {}))), cals = new Set([P.defaultCal, ...acts.map(x => x.cal).filter(Boolean)]);
    const sub = { ...P, activities: acts, spiderSource: undefined, spiderFp: undefined, spiderFpR: undefined,
      resources: o.RES ? (P.resources || []).filter(r => used.has(r.id)) : P.resources,
      calendars: o.CALEN ? Object.fromEntries(Object.entries(P.calendars).filter(([k]) => cals.has(k) || (P.resources || []).some(r => r.cal === k && used.has(r.id)))) : P.calendars,
      ext: { ...(P.ext || {}), F67sub: { master: S.code, masterVer: S.ver, node: n.path, nodeCode: n.code, baseId: sp.baseId, base: sp.base } } };
    const file = subFile(n); a.writeB(file, a.projectText(sub, subName(n), S.ver));
    return { warnings: w, report: { distribute: { phase: n.path, code: n.code, file, activities: sp.carries.activities, links: sp.carries.links } }, notes: ['phase ' + n.path + ' written as ' + file] };
  };
  const consolidatePhase = (st) => {
    const P = cur(), n = phaseOf(st.pos[0], st.pos[1]), file = subFile(n), txt = a.readText(file), w = [];
    if (!txt) fail('no sub-project ' + file + ' (PROJDISTRIBUTEPHASE writes it)');
    let sub; try { sub = reviveProject(a.E, JSON.stringify(JSON.parse(txt).project)); } catch { fail('the sub-project ' + file + ' cannot be read'); }
    const f = sub.ext && sub.ext.F67sub; if (!f || f.master !== S.code) fail('the file ' + file + ' is not a sub-project of ' + S.code);
    const baseIds = new Set(f.base.map(x => x.id)), baseBy = new Map(f.base.map(x => [x.id, x]));
    const acts = sub.activities.map(x => { const b = baseBy.get(x.id); return b ? { ...x, preds: [...(x.preds || []), ...b.preds.filter(p => !baseIds.has(p.id))] } : x; }); // the links to work outside the phase come back from the base snapshot
    const sf = { kind: 'schedmate-subfile', node: f.node, baseId: f.baseId, base: f.base, project: { activities: acts } };
    const pv = mergePreview(P, sf); if (pv.stale) w.push('the master changed since the phase was distributed: both sides are compared with the state at the split');
    const mode = (S.merge && S.merge.OBJECT) || 'MERGE'; // ASSUMED default: MERGE
    const created = [];
    let mp = pv, merged;
    if (mode === 'EXIST') mp = { ...pv, rows: pv.rows.filter(r => r.kind === 'added') };
    if (mode === 'NEW') {
      const ids = [...new Set(pv.rows.filter(r => r.kind === 'changed' || r.kind === 'conflict').map(r => r.id))], taken = new Set(P.activities.map(x => x.id)), add = [];
      for (const id of ids) { let k = 2; while (taken.has(id + '_' + k)) k++; const nid = id + '_' + k; taken.add(nid); created.push(nid); add.push({ ...acts.find(x => x.id === id), id: nid }); }
      mp = { ...pv, rows: pv.rows.filter(r => r.kind === 'added') };
      merged = applyMerge(P, sf, mp); merged = { ...merged, activities: [...merged.activities, ...add] };
    } else merged = applyMerge(P, sf, mp);
    const c = (k) => mp.rows.filter(r => r.kind === k).length, conflicts = mode === 'MERGE' ? pv.conflicts : 0;
    if (conflicts) w.push(conflicts + ' conflict(s): changed on both sides, the master value was kept (' + pv.rows.filter(r => r.kind === 'conflict').map(r => r.item).join('; ') + ')');
    a.edit(() => merged);
    return { warnings: w, report: { consolidate: { phase: f.node, changed: c('changed'), added: c('added'), removed: c('removed'), linksAdded: c('link+'), linksRemoved: c('link-'), conflicts, created } }, notes: ['phase ' + f.node + ' merged back (OBJECT : ' + mode + ')'] };
  };
  const paymentPhase = (st) => {
    const P = cur(), w = [], strcode = st.pos[st.pos.length - 1], codes = st.pos.slice(0, -1); if (!codes.length) fail('needs one or more phase codes and the WBS code: (phasecode1, ..., phasecodeN, strcode)');
    const nodes = codes.map(c => phaseOf(c, strcode)); if (!S.plan) a.calcSched(w);
    const ext = (P.ext && P.ext.F73) || {}, of = (x) => nodes.find(n => x.wbs === n.path || String(x.wbs || '').startsWith(n.path + ' / '));
    const sub = { ...P, activities: P.activities.filter(of).map(x => ({ ...x, wbs: of(x).path })) }; // one payment per listed phase, its sub-phases included
    if (!sub.activities.length) fail('the listed phases hold no activities');
    const base = makeCtx(P, S.plan.cpm, P.startDate), ctx = { ...base, project: sub };
    const calc = calcModel(normalizeModel(P.ext && P.ext.F32, P), base, { materials: normalizeMaterials(P.ext && P.ext.F59) });
    const phaseCost = Object.fromEntries(nodes.map(n => [n.path, (calc.byPhase[n.path] || {}).total || 0]));
    let contract = +(ext.pay && ext.pay.contract) || 0;
    if (!(contract > 0)) {
      contract = a.r2(Object.values(phaseCost).reduce((x, y) => x + y, 0)); if (!(contract > 0)) fail('no contract value (F73 window) and no cost in the listed phases');
      w.push('no contract value set (F73 window): the payments are the planned costs of the phases (ASSUMED)');
    }
    const opts = { ...defaultOptions(contract), ...(ext.pay || {}), contract, mode: 'phases', advance: (ext.pay && ext.pay.advance) || { type: 'pct', value: 0 } };
    const plan = planPayments(ctx, opts, phaseCost), rows = ext.generated || [];
    const r = rows.length ? rerun(P, ctx, rows, plan, opts) : addMilestones(P, ctx, plan, opts);
    a.edit((Q) => ({ ...Q, activities: r.project.activities, ext: { ...(Q.ext || {}), F73: { ...ext, generated: r.rows, pay: opts } } }));
    return { warnings: w, report: { payments: { phases: nodes.length, contract, total: plan.total, created: r.rows.filter(x => x.source === 'generated').map(x => x.id) } }, notes: [r.rows.length + ' payment milestones in phase ' + opts.phaseName] };
  };

  // ------------------------------------------------ PROJPORTFOLIODISTRIBUTECURR / NEW
  // Spider doc: "distribute the portfolio projects as the current / the new version"; PROJSETSCHED PORTFOLIO : Y = "schedule as a part of project portfolio".
  // ASSUMED reading: the members share their resource pools (sharedLevel, portfolio.js); each member that the shared plan starts later gets a start-no-earlier-than
  // at that offset on its first activities, and is written back (CURR: same version, NEW: the next version of every member). Without PORTFOLIO : Y a session portfolio
  // has no cross-project links, so no member moves.
  const distributePortfolio = (next) => () => {
    const pf = S.portfolio || fail('no portfolio: CREATEPORTFOLIONEW first'), w = [], ok = pf.members.filter(m => m.status === 'ok');
    for (const m of pf.members) if (m.status !== 'ok') w.push('project ' + m.id + ' could not be read (' + m.error + '): skipped');
    if (!ok.length) fail('the portfolio holds no readable project');
    const shared = String(S.sched.PORTFOLIO || 'N').toUpperCase() === 'Y', facts = Object.fromEntries(ok.map(m => [m.id, m]));
    const prog = { ...newProgramme(pf.code), members: ok.map(m => ({ id: m.id })), sharedLevelling: shared };
    const plan = shared ? sharedLevel(prog, facts) : programmeDates(prog, facts); if (!plan.ok) fail(plan.error);
    if (!shared) w.push('PROJSETSCHED PORTFOLIO : Y is not set and a session portfolio has no cross-project links: no member moves');
    const moved = [], written = [];
    for (const m of ok) {
      const off = (plan.dates[m.id] || {}).offset | 0, path = a.joinPath(m.ref.dir, m.ref.code + '.' + m.ref.ver + '.sprj.json');
      if (!off && !next) continue;
      let P; try { P = reviveProject(a.E, JSON.stringify(JSON.parse(a.readText(path)).project)); } catch { w.push('project ' + m.id + ' could not be read again: skipped'); continue; }
      if (off) {
        moved.push({ member: m.id, offset: off });
        P = { ...P, activities: P.activities.map(x => ((x.preds || []).length || (x.cstr && x.cstr.type !== 'SNET') ? x : { ...x, cstr: { type: 'SNET', day: Math.max(off, (x.cstr && x.cstr.day) | 0) } })) };
      }
      const ver = next ? String(+m.ref.ver + 1 || m.ref.ver + '.1') : m.ref.ver, out = a.joinPath(m.ref.dir, m.ref.code + '.' + ver + '.sprj.json');
      a.writeB(out, a.projectText(P, m.ref.code, ver)); written.push(out); if (next) m.ref = { ...m.ref, ver };
    }
    return { warnings: w, report: { distribute: { mode: next ? 'NEW' : 'CURR', moved, written } }, notes: [moved.length + ' of ' + ok.length + ' projects moved, ' + written.length + ' file(s) written'] };
  };

  // ------------------------------------------------ PROJSETRISK / PROJCALCPROB / PROJCALCPROBMC
  // Spider doc: PROJSETRISK (PROBOPT, USEDIRFIN): PROBOPT Y = the optimistic (N = the most likely) schedule is the plan of the critical schedule calculation, USEDIRFIN Y = apply
  // the target finish dates; PROJCALCPROB = "perform success probabilities calculation", PROJCALCPROBMC = the Monte Carlo form. The three versions are the F60 risk scenarios.
  // ASSUMED: PROBOPT picks the plan the probability is measured from; USEDIRFIN applies the project target finish (deadlineWd) unless N; MODEL (SchedMate extension, default
  // spider = the curve calibrated on the Spider reference in riskCurves.js) picks the curve of PROJCALCPROB.
  const setRisk = (st) => {
    const o = {};
    for (const [k, v] of Object.entries(st.opts)) {
      if (k === 'PROBOPT' || k === 'USEDIRFIN') { if (!/^[YN]$/i.test(v)) fail(k + ' must be Y or N, not "' + v + '"'); o[k] = String(v).toUpperCase(); }
      else if (k === 'MODEL') { if (!MODELS.includes(String(v).toLowerCase())) fail('MODEL must be ' + MODELS.join(', ') + ', not "' + v + '"'); o[k] = String(v).toLowerCase(); }
    }
    Object.assign(S.risk, st.opts, o); return {};
  };
  const probInput = () => {
    const P = cur(), s = scenOf(P), has = (v) => Object.keys(v.durs).length || v.add.length || v.remove.length;
    if (!has(s.opt) && !has(s.pes)) fail('no optimistic or pessimistic version (F60 risk scenarios): there is nothing to calculate a probability from');
    const tr = finishTriples(P), basis = String(S.risk.PROBOPT || 'N').toUpperCase() === 'Y' ? 'opt' : 'ml';
    const useDir = String(S.risk.USEDIRFIN || 'Y').toUpperCase() !== 'N', deadline = useDir && P.deadlineWd != null ? P.deadlineWd : null;
    return { P, tr, basis, deadline, useDir };
  };
  const calcProb = () => {
    const { P, tr, basis, deadline, useDir } = probInput(), model = S.risk.MODEL || 'spider', w = [];
    const rows = targetRows(P, { model, base: basis, triples: tr }), top = rows.find(r => r.key === 'project'), q = (m) => (m ? { o: m.tp.o, ml: m.tp.ml, p: m.tp.p, plan: m.plan, planProb: a.r2(m.planProb), target75: a.r2(m.target) } : null);
    if (!top.finish) fail('the finish has no three-point values');
    if (deadline == null && useDir) w.push('no target finish date on the project: the probability of the plan finish is reported');
    const finish = { ...q(top.finish), deadline, deadlineProb: deadline == null ? null : a.r2(probOfValue(top, 'finish', deadline, model)) };
    const phases = rows.filter(r => r.kind === 'wbs' && r.finish).map(r => ({ phase: r.id, planProb: a.r2(r.finish.planProb), target75: a.r2(r.finish.target) }));
    return { warnings: w, report: { prob: { model, basis, requiredProb: DEFAULT_PROB, finish, cost: q(top.cost), phases } }, notes: ['analytic probabilities on the ' + model + ' curve, plan = ' + (basis === 'opt' ? 'optimistic' : 'most likely') + ' version'] };
  };
  const calcProbMc = () => {
    const { P, tr, basis, deadline } = probInput(), w = [], n = Math.min(5000, Math.max(50, +S.risk.NUMBER || 500));
    const inputs = Object.fromEntries(P.activities.filter(x => x.status !== 'Complete' && x.kind !== 'LOE' && tr.acts[x.id]).map(x => [x.id, tr.acts[x.id].dur]).filter(([, d]) => d.o != null && d.ml != null && d.p != null && (d.o < d.p)).map(([id, d]) => [id, { ...d, dist: 'tri' }]));
    if (!Object.keys(inputs).length) fail('no three-point durations (F60 risk scenarios) to sample');
    const m = simulate(P, { iterations: n, seed: cfg.seed, inputs }); if (!m.ok) fail('Monte Carlo failed: ' + (m.error || ''));
    const cal = P.calendars[P.defaultCal], pre = [0]; for (let t = 0; t < cal.isWork.length; t++) pre.push(pre[t] + (cal.isWork[t] ? 1 : 0));
    const wd = (d) => pre[Math.min(pre.length - 1, Math.ceil(d - 1e-9))], fin = Array.from(m.finish[0]).map(wd);
    const plan = tr.project.finish[basis === 'opt' ? 'o' : 'ml'], target = deadline == null ? plan : deadline, share = (x) => a.r2(100 * fin.filter(f => f <= x).length / fin.length);
    if (deadline == null) w.push('no target finish date on the project (or USEDIRFIN : N): the plan finish ' + plan + ' wd is the target');
    return { warnings: w, report: { probMc: { iterations: n, seed: cfg.seed, basis, plan, target, deadline, deadlineProb: share(target), planProb: share(plan) } }, notes: ['Monte Carlo, ' + n + ' iterations; cost probability: PROJCALCPROB'] };
  };

  const kept = (st) => { Object.assign(S.fileOptions, st.opts); return { notes: ['options kept'] }; }; // replaced in the selector stage
  return { PROJSETSCHEDCOST: kept, PROJSETSCHEDCOSTCENT: kept, PROJSETSCHEDMAT: kept, PROJSETSCHEDMATCENT: kept, PROJSETSCHEDMATSET: kept, PROJSETCOST: setCost, PROJCALCEVA: calcEva, PROJTRUNCATE: truncateCmd, PROJRECREATETRENDVAR: trendVar,
    SETDISTRPROJ: setDistr, SETPROJMERGEOPTIONS: setMerge, PROJDISTRIBUTEPHASE: distribute, PROJCONSOLIDATEPHASE: consolidatePhase, PROJCREATEPAYMENTPHASE: paymentPhase,
    PROJPORTFOLIODISTRIBUTECURR: distributePortfolio(false), PROJPORTFOLIODISTRIBUTENEW: distributePortfolio(true),
    PROJSETRISK: setRisk, PROJCALCPROB: calcProb, PROJCALCPROBMC: calcProbMc };
}
