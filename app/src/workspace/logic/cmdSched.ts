// Scheduling options of the script (PRD §17, SCH-*): PROJSETSCHED and the selectors PROJSETSCHEDCOST / COSTCENT / MAT / MATCENT / MATSET, and the levelling
// options they stand for (levelSpec). The session hands in `a` = { S, E, cur, edit, fail }. The options reach the same functions the Level window calls
// (analysis/parity/spiderLevel.js runSpiderLevel on the Spider profile, E.airl on the day grid); nothing is calculated here.
// A rule that Spider's documentation does not state is marked ASSUMED: here and in the command notes of cmdRegistry.js.
import { SCRIPT_PRIOR, normalizeRcsOptions } from './calcOptions.js';
import { limitsForEngine } from './limitUse.ts';
import { phaseValues } from './priorityModel.ts';
import * as IN from './interruptions.js';
import { MAIN, structureList } from './structures.ts';
import { normalizeModel } from './costModel.js';
import { normalizeCentres } from './costCentres.js';
import { normalizeMaterials } from './materials.js';
import { previousVersionOf, runSpiderLevel, LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';

// Spider doc (PROJSETSCHED): TYPE is the scheduling method; PREVVER is how the Spider text spells the previous-version method (the app writes PREVVERSION)
const TYPES = ['STANDARD', 'ADVANCED', 'OPTIM', 'OPTIMPLUS', 'PREVVERSION'];
const YN = ['PRIORPHASE', 'PRIOROPER', 'MINPARALL', 'DIRFORW', 'ORDERASC', 'SPLITDIS', 'WORKMIN', 'WORKMINDAY', 'TOTALCOST', 'COST', 'COSTCENT', 'MAT', 'MATCENT', 'MATSET', 'WITHOUTFLOAT', 'PORTFOLIO', 'DETAIL', 'IGNFACTLINK', 'POOLORDERASC'];
const NO_ENGINE = ['WITHOUTFLOAT', 'DETAIL', 'IGNFACTLINK']; // Y switches on something neither engine has
// PROJSETSCHED SPLITDIS : Y | N (disable interruptions) and WORKMIN : Y | N, WORKMINDUR : n, WORKMINDAY : Y (days) | N (hours) -> the F69 interruption option (the Spider file
// carries these in the script, not in the export). ASSUMED: WORKMINDAY left out means hours; SPLITDIS : N keeps a 'restrict' limit already set, else allows.
const spiderInterruptions = (cur?: any, o?: any) => {
  const yes = (v?: any) => /^Y/i.test(String(v)), v = { ...cur };
  if (o.SPLITDIS !== undefined) v.mode = yes(o.SPLITDIS) ? 'off' : cur.mode === 'restrict' ? 'restrict' : 'allow';
  if (o.WORKMIN !== undefined) { if (yes(o.WORKMIN) && +o.WORKMINDUR > 0) { v.minChunk = +o.WORKMINDUR; v.minChunkUnit = yes(o.WORKMINDAY) ? 'Day' : 'Hour'; } else { delete v.minChunk; delete v.minChunkUnit; } }
  return v;
};
const DEFAULT_PRIOR = 'alapStart'; // Spider doc (PROJSETSCHED, RCS-007, probe RSC03): PRIOR defaults to AlapStart, ascending
const same = (a?: any, b?: any) => String(a).toLowerCase() === String(b).toLowerCase();

export function schedHandlers(a?: any) {
  const { S, cur, edit, fail } = a;
  const yes = (k?: any, d = 'N') => String(S.sched[k] || d).toUpperCase() === 'Y';

  const setSched = (st?: any) => {
    const o: Record<string, any> = {}, w: any[] = [], notes: any[] = [];
    for (const [k, v] of (Object.entries(st.opts) as [string, any][])) {
      if (k === 'TYPE') { let t = String(v).toUpperCase(); if (t === 'PREVVER') t = 'PREVVERSION'; if (!TYPES.includes(t)) fail('TYPE must be ' + TYPES.join(', ') + ' (or PREVVER), not "' + v + '"'); o[k] = t; }
      else if (YN.includes(k)) { if (!/^[YN]$/i.test(v)) fail(k + ' must be Y or N, not "' + v + '"'); o[k] = String(v).toUpperCase(); }
      else if (k === 'WORKMINDUR') { if (String(v).trim() === '' || !Number.isFinite(+v) || +v < 0) fail('WORKMINDUR must be a number of 0 or more, not "' + v + '"'); o[k] = +v; }
      else {
        o[k] = v;
        if (k === 'STRUCT' && S.project) {
          const s = structureList(S.project).find((x?: any) => same(x.code, v) || same(x.name, v));
          if (!s) w.push('STRUCT : ' + v + ' is not a structure of the project: the main WBS gives the phase priority');
          else if (s.code !== MAIN) w.push('STRUCT : ' + v + ' is not the main WBS: the phase priority is read from the main WBS only');
        }
      }
    }
    Object.assign(S.sched, o);
    if (o.SPLITDIS !== undefined || o.WORKMIN !== undefined) edit((P?: any) => IN.setOptions(P, spiderInterruptions(IN.optionsOf(P), o)).project); // F69
    const wk = Object.keys(o).filter((k?: any) => (NO_ENGINE.includes(k) && o[k] === 'Y') || ((k === 'PRIORPOOLFIELD' || k === 'PRIORPOOL') && String(o[k]).trim() !== ''));
    if (wk.length) w.push(wk.join(', ') + ' switch on something the levelling does not have: kept, not applied');
    const used = new Set(['TYPE', 'DIRFORW', 'PRIOR', 'ORDERASC', 'MINPARALL', 'PRIORPHASE', 'PRIOROPER', 'COST', 'TOTALCOST', 'MAT', 'PORTFOLIO', 'STRUCT', 'SPLITDIS', 'WORKMIN', 'WORKMINDUR', 'WORKMINDAY']);
    const rest = Object.keys(o).filter((k?: any) => !used.has(k) && !wk.includes(k));
    if (rest.length) notes.push('kept, no effect on the levelling: ' + rest.join(', ') + (rest.some((k?: any) => /^(COSTCENT|MATCENT|MATSET)$/.test(k)) ? ' (the selection is made by PROJSETSCHEDCOSTCENT / MATCENT / MATSET)' : ''));
    return { warnings: w, notes };
  };

  // ------------------------------------------------ selectors
  const resolve = (what?: any, list?: any, codes?: any) => codes.map((c?: any) => list.find((x?: any) => same(x.code, c) || x.id === c) || fail('no ' + what + ' ' + c));
  // Spider doc: "select cost components / cost centers ... for leveling". The leveller draws funding from the F32 components flagged use-in-scheduling (limitUse.js), so the selection is that flag.
  const flagComponents = (ids?: any) => edit((P?: any) => { const m = normalizeModel(P.ext && P.ext.F32, P); return { ...P, ext: { ...(P.ext || {}), F32: { ...m, components: m.components.map((c?: any) => ({ ...c, sched: ids.has(c.id) })) } } }; });
  const compsOf = (cc?: any, c?: any, seen = new Set<any>()) => { // components of a centre; a derived centre counts the components of its parts
    if (seen.has(c.id)) return [];
    seen.add(c.id);
    return [...(c.members || []).filter((x?: any) => x.type === 'component').map((x?: any) => x.id), ...(c.derived || []).flatMap((d?: any) => { const x = cc.centres.find((y?: any) => y.id === d.centre); return x ? compsOf(cc, x, seen) : []; })];
  };
  const byCost = (st?: any) => { const P = cur(), ids = new Set(resolve('cost component', normalizeModel(P.ext && P.ext.F32, P).components, st.pos).map((c?: any) => c.id)); flagComponents(ids); return { notes: [ids.size + ' cost components take part in the levelling'] }; };
  const byCostCentre = (st?: any) => {
    const P = cur(), cc = normalizeCentres(P.ext && P.ext.F58), ids = new Set(resolve('cost centre', cc.centres, st.pos).flatMap((c?: any) => compsOf(cc, c)));
    flagComponents(ids); return { notes: [ids.size + ' cost components of ' + st.pos.length + ' cost centres take part in the levelling'] };
  };
  const byMat = (key?: any, what?: any) => (st?: any) => { // ASSUMED: each of the three commands replaces the selection (the last one wins)
    const g = resolve(what, normalizeMaterials(cur().ext && cur().ext.F59)[key], st.pos);
    S.matSel = [...new Set(key === 'materials' ? g.map((x?: any) => x.id) : g.flatMap((x?: any) => x.members || []))];
    return { notes: [S.matSel.length + ' materials take part in the levelling'] };
  };

  // ------------------------------------------------ the levelling options
  /** What the options say for one levelling: the runSpiderLevel options (engine 'spider') or { search, deep } for the day grid. Warnings go to `warn`. */
  const levelSpec = (P?: any, engine?: any, warn?: any) => {
    const sc = S.sched, type = sc.TYPE || 'STANDARD', spider = engine === 'spider';
    // DIRFORW : N = levelling from the project DirTime (unix seconds, like CurTime) on the Spider profile; the day grid has no backward levelling (the F19 direction reaches the Spider profile only)
    const dirTime = Number(P.spiderSource && P.spiderSource.project && P.spiderSource.project.DirTime), back = !yes('DIRFORW', 'Y') && spider && Number.isFinite(dirTime) && dirTime > 0;
    if (!yes('DIRFORW', 'Y') && !back) warn.push('DIRFORW : N (backward scheduling) needs the Spider profile and a target finish (the project DirTime): forward scheduling is used');
    const lim = normalizeRcsOptions(P.ext && P.ext.F18).limits.filter((l?: any) => (l.kind === 'funding' ? yes('COST', 'Y') || yes('TOTALCOST') : yes('MAT', 'Y') && (!S.matSel || S.matSel.includes(l.mat))));
    if (!spider) {
      if (type === 'ADVANCED' || type === 'PREVVERSION') fail('TYPE : ' + type + ' needs the Spider profile: the day grid has no ' + (type === 'ADVANCED' ? 'Advanced method' : 'previous version to start from'));
      for (const k of ['MINPARALL', 'PRIORPHASE', 'PRIOROPER']) if (yes(k) || (k === 'PRIOROPER' && sc.PRIOROPER === 'N')) warn.push(k + ' : ' + sc[k] + ' is an option of the Spider profile: not applied on the day grid');
      if (lim.length) warn.push('the funding / material limits of the Level window are applied on the Spider profile only: not applied on the day grid');
      return { search: type === 'OPTIM' || type === 'OPTIMPLUS', deep: type === 'OPTIMPLUS' }; // ASSUMED: OPTIMPLUS = the memetic search with four times the iterations
    }
    let field = DEFAULT_PRIOR;
    if (sc.PRIOR) {
      const w = String(sc.PRIOR), f = [w.charAt(0).toLowerCase() + w.slice(1), Object.keys(SCRIPT_PRIOR).find((k?: any) => same((SCRIPT_PRIOR as Record<string, any>)[k], w))].find((x?: any) => LEVEL_FIELDS.includes(x));
      if (f) field = f; else warn.push('PRIOR : ' + w + ' is not a priority field of the levelling: "' + DEFAULT_PRIOR + '" is used');
    }
    // ASSUMED: ADVANCED is the same pass as STANDARD (the engine has one kernel), OPTIMPLUS is the variants plus the local search (spiderLevel.js "optimise")
    const spec = { variant: type === 'OPTIM' ? 'best' : type === 'OPTIMPLUS' ? 'optimise' : 'advance', field, direction: yes('ORDERASC', 'Y') ? 'asc' : 'desc' };
    // MINPARALL is not applied: Spider's probes RSC09 (Y) and RSC23 (N) both level the variable work in parallel at its minimum load and the plain leveller equals both; Y is the default of every batch run. minimizeParallel stays an explicit F18 extension
    if (yes('MINPARALL')) warn.push('MINPARALL : ' + sc.MINPARALL + ' is not applied: the Spider probes show no effect; tick "Minimize parallel activities" in the Level window (F18) to use it as an extension');
    if (back) { (spec as any).backward = true; (spec as any).targetFinish = dirTime * 1000; }
    const pm: Record<string, any> = {};
    // PRIOROPER : N = the Prior column is ignored (probe RSC31). Y = priorityModel.first, the same as the F18 PRIOROPER Y box (the harness proved it reproduces Spider PRIOROPER Y on Bridge / RSC02 / RSC30: the propagated Prior outranks the field); without the key the Prior is a plain tie-break
    if (sc.PRIOROPER === 'N') (spec as any).ignorePrior = true; else if (yes('PRIOROPER')) pm.first = true;
    if (yes('PRIORPHASE')) { const ph = phaseValues(P); if (ph) pm.phase = ph; else warn.push('PRIORPHASE : Y, but no phase of the main WBS has a priority (F21): not applied'); }
    if (pm.first || pm.phase) (spec as any).priorityModel = pm;
    if (type === 'PREVVERSION') {
      if (S.prec) { // Spider doc: PROJSETPRECPROJ (code, ver, storage) names the preceding version; its levelling is the one saved with it (PROJSAVEAS after a levelling)
        if (S.prec.prev) (spec as any).previous = S.prec.prev;
        else { // ASSUMED: a version saved before any levelling is levelled here with the default options
          const r = runSpiderLevel(S.prec.project, { field: DEFAULT_PRIOR });
          if (!r.ok) fail('PROJSETPRECPROJ ' + S.prec.code + ' ' + S.prec.ver + ' cannot be levelled: ' + r.error);
          (spec as any).previous = previousVersionOf(r); warn.push('the preceding version ' + S.prec.code + ' ' + S.prec.ver + ' holds no saved levelling: it is levelled with the default options (ASSUMED)');
        }
      } else { // ASSUMED fallback without PROJSETPRECPROJ: the latest PROJCALCSCHEDRES of this project in the session is the previous version
        if (!S.lastRun || S.lastRun.code !== S.code) fail('TYPE : PREVVER needs PROJSETPRECPROJ (code, ver, storage) naming the preceding version (or, ASSUMED, an earlier PROJCALCSCHEDRES of this project in the session)');
        (spec as any).previous = previousVersionOf(S.lastRun.run);
      }
    }
    if (lim.length) {
      const cpm = a.E.solveCPM(P), api = { project: () => P, cpm: () => cpm, app: { startUTC: () => Date.parse(P.startDate + 'T00:00:00Z') }, ext: (id?: any) => (P.ext || {})[id] };
      const l = limitsForEngine(lim, api); if (l.length) (spec as any).limits = l; else warn.push('the funding / material limits could not be applied (no schedule to read the amounts from)');
    }
    // MAT / TOTALCOST / COST : Y named in the script with no limit in the Level window: the limits come from the material and cost rows of the Spider file (analysis/parity/spiderLimits.js, probes MAT02..COMBO02). ASSUMED: the flags are read on a v26 file only in the harness; here any Spider source
    if (!(spec as any).limits && P.spiderSource && (sc.MAT === 'Y' || sc.TOTALCOST === 'Y' || sc.COST === 'Y')) (spec as any).fileLimits = { mat: sc.MAT === 'Y', totalCost: sc.TOTALCOST === 'Y', cost: sc.COST === 'Y' };
    return spec;
  };

  return { levelSpec, handlers: { PROJSETSCHED: setSched, PROJSETSCHEDCOST: byCost, PROJSETSCHEDCOSTCENT: byCostCentre, PROJSETSCHEDMAT: byMat('materials', 'material'), PROJSETSCHEDMATCENT: byMat('centres', 'material centre'), PROJSETSCHEDMATSET: byMat('sets', 'material set') } };
}
