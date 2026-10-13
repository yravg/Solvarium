// Script commands N..Z that were unsupported (parity/w4-regB), bound into the headless session (cmdSession.js). Each one calls a module a window already uses.
//   a: { S, E, cfg, cur, edit, openProject, calcSched, planCpm, fail, ... } as cmdParity.js gets it.
// A rule that Spider's documentation does not state is marked ASSUMED: here and in cmdRegBStatus.js.
import { executeCommand } from './cmdRef.js';
import { fromTable } from './docSheets.js';
import { structureList, treeOf } from './structures.js';
import { makeCtx } from './ctx.js';
import { levelledForApp } from '../../analysis/parity/spiderLevel.js';
import { spendReport, COMMON_FIELDS, PERIODS } from './spendReport.js';

const yn = (fail, k, v) => { if (!/^[YN]$/i.test(String(v))) fail(k + ' must be Y or N, not "' + v + '"'); return /^Y/i.test(String(v)); };

export function regBHandlers(a) {
  const { S, cur, fail } = a;

  // ------------------------------------------------ General Report (PROJSETSPENDREP*, PROJMAKESPENDREP*)
  // The parameters accumulate in S.spend until PROJSETSPENDREPRESET; PROJMAKESPENDREPWBS builds the table, stores it as a document and makes it current (the
  // PRD: "Report becomes current document afterwards"), so DOCFILEEXPORT / DOCJSONEXPORT write it. ASSUMED: document code SPENDREP_<structure code>.
  const fresh = () => ({ unit: 'DAY', cumulative: false, mats: [], costs: [], common: [], res: {}, delBlankRow: false, delBlankCol: false, ignored: [] });
  const sp = () => (S.spend || (S.spend = fresh()));
  const codes = (st) => st.pos.map(String);
  const known = (list, what, have) => list.map(c => { if (!have.includes(c)) fail(what + ' "' + c + '" is not in the project (have: ' + (have.join(', ') || 'none') + ')'); return c; });
  const matsOf = () => ((cur().ext && cur().ext.F59 && cur().ext.F59.materials) || []).map(m => m.code);
  const costsOf = () => ((cur().ext && cur().ext.F32 && cur().ext.F32.components) || []).filter(c => String(c.id).startsWith('sp_')).map(c => c.code);
  const resIds = () => (cur().resources || []).map(r => r.id);
  const field = (f) => { const hit = COMMON_FIELDS.find(x => x.toLowerCase() === String(f).toLowerCase()); if (!hit) fail('field "' + f + '" is not one of ' + COMMON_FIELDS.join(', ')); return hit; };
  const setSpend = (st) => {
    const d = sp();
    for (const [k, v] of Object.entries(st.opts)) {
      if (k === 'PERIOD') { const p = String(v).toUpperCase(); if (!PERIODS.includes(p)) fail('PERIOD must be ' + PERIODS.join(' | ') + ', not "' + v + '"'); d.unit = p; }
      else if (k === 'CUMULATIVE') d.cumulative = yn(fail, k, v);
      else if (k === 'DELBLANKROW') d.delBlankRow = yn(fail, k, v);
      else if (k === 'DELBLANKCOL') d.delBlankCol = yn(fail, k, v);
      else d.ignored.push(k); // FROMTO, DATEFROM, DATETO, ACTUAL, PLAN, USERFIELDS, REVPOSITIVE, DELONLYCHILDBLANKROW: kept, not applied
    }
    return d.ignored.length ? { warnings: ['not applied by the report: ' + [...new Set(d.ignored)].join(', ')] } : {};
  };
  // the day-grid shape of the plan on screen: the CPM, or the Spider levelled plan (S / F / pieces); ASSUMED: an AIRL plan reports its own S / F when it has them
  const planGrid = (P) => { const pl = S.plan; if (pl.kind === 'rsc' && pl.run) return levelledForApp(P, pl.run, { day0: Date.parse(P.startDate + 'T00:00:00Z') }); if (pl.kind === 'airl' && pl.res && pl.res.S) return pl.res; return a.planCpm(); };
  const makeSpend = (st) => {
    const P = cur(), code = String(st.pos[0] || ''), d = sp();
    const s = structureList(P).find(x => x.code === code);
    if (!s) fail('no structure "' + code + '" (have: ' + structureList(P).map(x => x.code).join(', ') + ')');
    if (!S.plan) a.calcSched([]);
    const cpm = planGrid(P), tree = treeOf(P, s, makeCtx(P, cpm, P.startDate)), byId = new Map(P.activities.map(x => [x.id, x])), layout = [];
    // ASSUMED: a node of the main WBS of an imported Spider file keeps the Spider code of the wbsCont row with its name (the outline code '1' is ours)
    const spiderCode = (n) => { const row = s.kind === 'main' && P.spiderSource && (P.spiderSource.wbsCont || []).find(r => String(r.Name) === n.name); return row ? String(row.Code) : n.code; };
    const resName = (r) => ((P.resources || []).find(y => y.id === r) || {}).name || r;
    const walk = (n) => {
      layout.push({ code: spiderCode(n), name: n.name, acts: n.all });
      for (const id of n.acts) {
        const x = byId.get(id); layout.push({ code: x.id, name: x.name, acts: [id], leaf: true });
        for (const r of Object.keys(x.req || {}).filter(k => x.req[k] > 0)) layout.push({ code: r, name: resName(r), acts: [id], res: r });
      }
      for (const c of n.children) walk(tree.byCode.get(c));
    };
    for (const n of tree.nodes.filter(x => !x.parent)) walk(n);
    const r = spendReport(P, cpm, d, layout);
    if (!r.ok) fail(r.error);
    const doc = fromTable({ title: 'General report ' + code, cols: r.cols, rows: r.rows }, { code: 'SPENDREP_' + code, key: 'CODE' });
    const ctx = { state: S.c07 }; executeCommand('CREATEDOCNEW', [doc.code, doc.ver], ctx); ctx.state.docs[doc.code] = { ...doc, ver: '1' }; ctx.state.cur = doc.code; S.c07 = ctx.state;
    return { warnings: r.warnings, notes: [r.rows.length + ' rows, ' + (r.cols.length - 2) + ' columns, document ' + doc.code], report: { rows: r.rows.length, columns: r.cols.length, document: doc.code } };
  };
  return {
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
    PROJMAKESPENDREPWBS: makeSpend,
  };
}
