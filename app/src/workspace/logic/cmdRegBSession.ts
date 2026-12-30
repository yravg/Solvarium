// Script commands N..Z bound over logic the app already has (parity/w4-regB): opening and saving, risk versions, comparison, the Performance Input table.
// Session internals (save, monitor rows, ...) are declared after this module is wired in cmdSession.js, so a handler reads them through a.lib() when it runs.
// A rule that Spider's documentation does not state is marked ASSUMED: here and in cmdRegBStatus.js.
import { executeCommand } from './cmdRef.ts';
import { fromTable, docTable } from './docSheets.ts';
import { scenOf, setDur, threeVersions, onlyIn, orderIssues } from './riskScenarios.ts';
import { runCompare, sideOf, resultRecord } from './compare.ts';
import { readRecord, withRecord } from './perfInput.ts';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { withPanes } from '../../analysis/gantt/diagrams.js';
import { paneDescription, placeInDashboard, stackPanes, modesOf } from '../../dashboard/panes.js';

export interface SessionCmdStatement {
  name: string;
  pos: unknown[];
  opts: Record<string, unknown>;
}

export type SessionCmdHandler = (st: SessionCmdStatement, api?: any) => Record<string, unknown>;

/** a table as the current document of the session (the PRD: "becomes the current document afterwards") */
export function putDoc(S: Record<string, any>, table: Record<string, any>, code: string, key: string) {
  const doc = fromTable(table, { code, key: key as any });
  const ctx: { state: any } = { state: S.c07 }; executeCommand('CREATEDOCNEW', [doc.code, doc.ver], ctx);
  ctx.state.docs[doc.code] = { ...doc, ver: '1' }; ctx.state.cur = doc.code; S.c07 = ctx.state;
  return doc;
}

export function sessionHandlers(a: Record<string, any>): Record<string, SessionCmdHandler> {
  const { S, cur, fail } = a, L = () => a.lib();
  const pathOf = (code: string, ver: string, storage?: unknown) => L().joinPath(storage || 'storage', code + '.' + ver + '.sprj.json');
  const need = (st: SessionCmdStatement, what: string): string => { if (!st.pos[0]) fail(what + ' needs a project code'); return String(st.pos[0]); };
  /** the project of file <storage>/<code>.<ver>.sprj.json; ver -1 is the last version (the highest whole number found) */
  const loadVersion = (code: string, ver?: unknown, storage?: unknown, what?: string) => {
    let v = String(ver == null || ver === '' ? '1' : ver);
    if (v === '-1') {
      const pre = code + '.', suf = '.sprj.json', nums: number[] = (L().readDirB(L().joinPath(storage || 'storage', '')) || []).map((f: any) => f.name).filter((n: string) => n.startsWith(pre) && n.endsWith(suf))
        .map((n: string) => n.slice(pre.length, n.length - suf.length)).filter((x: string) => /^\d+$/.test(x)).map(Number);
      if (!nums.length) fail('no saved version of project ' + code + ' in ' + (storage || 'storage'));
      v = String(Math.max(...nums));
    }
    const path = pathOf(code, v, storage), t = L().readText(path);
    if (!t) fail((what || 'project') + ' file not found: ' + path);
    return { path, ver: v, project: L().reviveProject(L().E, JSON.stringify(JSON.parse(t).project)) };
  };

  // ------------------------------------------------ opening and saving
  const open: SessionCmdHandler = (st) => { const code = need(st, st.name), r = loadVersion(code, st.pos[1], st.pos[2]); return L().KNOWN.OPENFILE({ pos: [r.path] }); };
  // ASSUMED: documents live in the session only (DOCSAVE keeps them there), so storage is not read; the document must be there, with that version unless ver is -1
  const docOf: SessionCmdHandler = (st) => {
    const code = String(st.pos[0] || ''), d = S.c07 && S.c07.docs[code], v = String(st.pos[1] ?? '-1');
    if (!d) fail('no document ' + code + ' in this session (documents are kept in the session: CREATEDOC* first)');
    if (v !== '-1' && String(d.ver) !== v) fail('document ' + code + ' has version ' + d.ver + ', not ' + v);
    S.c07.cur = code; return {};
  };

  // ------------------------------------------------ risk versions (F60)
  // ASSUMED: the optimistic / pessimistic project version is read from its file, and every activity whose duration differs from the open (most likely) project becomes a
  // duration override of that version; activities only in the other file are named in a warning, not carried. The set replaces the earlier overrides of that version.
  const setVersion = (which: string): SessionCmdHandler => (st) => {
    const P = cur(), r = loadVersion(need(st, st.name), st.pos[1], st.pos[2], 'version'), by = new Map<string, any>(r.project.activities.map((x: any) => [x.id, x]));
    const w: string[] = [], only = r.project.activities.filter((x: any) => !P.activities.some((y: any) => y.id === x.id)).map((x: any) => x.id), changed: string[] = [];
    L().edit((Q: any) => {
      let out = Q; for (const id of Object.keys((scenOf(out) as any)[which].durs)) out = setDur(out, which, id, null);
      for (const x of Q.activities) { const b = by.get(x.id); if (b && b.dur !== x.dur) { out = setDur(out, which, x.id, b.dur); changed.push(x.id); } }
      return out;
    });
    if (only.length) w.push('only in ' + st.pos[0] + ' ' + r.ver + ', not carried: ' + only.join(', '));
    return { warnings: w, notes: [changed.length + ' duration overrides in the ' + (which === 'opt' ? 'optimistic' : 'pessimistic') + ' version'] };
  };
  const has = (v: any) => Object.keys(v.durs).length || v.add.length || v.remove.length;
  // ASSUMED: "perform risk analysis" = the three versions of the F60 risk window evaluated by the engine CPM (finish in working days, cost, activity count)
  const calcRisk: SessionCmdHandler = () => {
    const P = cur(), s = scenOf(P);
    if (!has(s.opt) && !has(s.pes)) fail('no optimistic or pessimistic version (PROJSETOPTPROJ / PROJSETPESSPROJ): there is nothing to analyse');
    const v: Record<string, any> = threeVersions(P), w: string[] = [], risk: Record<string, any> = {};
    for (const k of ['opt', 'exp', 'pes']) {
      if (!v[k].ok) fail('the ' + k + ' version has no CPM: ' + v[k].error);
      risk[k] = { wd: v[k].wd, cost: v[k].cost, direct: v[k].direct, indirect: v[k].indirect, activities: v[k].n };
    }
    for (const x of onlyIn(P)) w.push(x.id + ' is only in the ' + x.in.join(', ') + ' version(s)');
    for (const x of orderIssues(P)) w.push(x.id + ': ' + (x.kind === 'optAboveMl' ? 'optimistic ' + x.opt + ' above most likely ' + x.ml : 'pessimistic ' + x.pes + ' below most likely ' + x.ml));
    S.riskResult = risk;
    return { warnings: w, report: { risk }, notes: ['finish ' + risk.opt.wd + ' / ' + risk.exp.wd + ' / ' + risk.pes.wd + ' wd (optimistic / most likely / pessimistic)'] };
  };

  // ------------------------------------------------ comparison (F36)
  // The compared project is the "from" side, the open one the "to" side (as the F36 window reads it). The result is kept in the session (S.compare) and reported; the project is not changed.
  const compareWith = (kind: string, label: string, Q: any): SessionCmdHandler => (_st, api) => {
    const P = cur(), d = runCompare(sideOf(label, Q, Q.startDate), sideOf(S.code + ' ' + S.ver, P, P.startDate));
    S.compare = { kind, result: resultRecord(kind, d, { at: api.now() }) };
    return { report: { compare: S.compare.result }, notes: [d.total + ' differences against ' + label] };
  };
  const compare = (kind: string, pick: (st: SessionCmdStatement) => { label: string; project: any }): SessionCmdHandler => (st, api) => { const { label, project } = pick(st); return compareWith(kind, label, project)(st, api); };

  // ------------------------------------------------ Performance Input table
  const jsonPath = (p: unknown) => L().monDir(p) + (S.code || 'PROJ') + '_monit.json';
  const rowsOfTable = (w: string[]) => { const P = L().monInclude(w); return L().monRows(P, P.activities.filter((x: any) => S.monitor.include.includes(x.id))); };
  const MON_COLS = ['Code', 'Name', 'VolPlan', 'VolDone', 'VolRest', 'DurDone', 'DurRest', 'Fin'];

  return {
    OPENPROJ: open,
    PROJOPENPROJ: (st) => {
      const code = need(st, st.name), m = (S.portfolio ? S.portfolio.members : []).find((x: any) => x.id === code);
      if (!S.portfolio) fail('no portfolio: CREATEPORTFOLIONEW first');
      if (!m) fail('project ' + code + ' is not in the portfolio (have: ' + (S.portfolio.members.map((x: any) => x.id).join(', ') || 'none') + ')');
      if (!m.ref) fail('portfolio project ' + code + ' has no saved file to open');
      return L().KNOWN.OPENFILE({ pos: [L().joinPath(m.ref.dir, m.ref.code + '.' + m.ref.ver + '.sprj.json')] });
    },
    OPENDOC: docOf, SETCURRDOC: docOf,
    // ASSUMED: the performance archive (F34) of the other version is merged in: a period (start and finish) the open project does not have is added with the next free id, a period it has is kept
    PROJIMPORTFACT: (st) => {
      const r = loadVersion(need(st, st.name), st.pos[1], st.pos[2], 'source project'), src = readRecord(r.project).archive;
      if (!src.length) return { warnings: ['project ' + st.pos[0] + ' ' + r.ver + ' has no performance archive: nothing imported'] };
      let added = 0;
      L().edit((Q: any) => {
        const rec = readRecord(Q), have = new Set(rec.archive.map((p: any) => p.start + '|' + p.finish)); let id = Math.max(0, ...rec.archive.map((p: any) => p.id || 0));
        const more = src.filter((p: any) => !have.has(p.start + '|' + p.finish)).map((p: any) => ({ ...p, id: ++id })); added = more.length;
        return withRecord(Q, { ...rec, archive: [...rec.archive, ...more] });
      });
      return { notes: [added + ' of ' + src.length + ' periods imported from ' + st.pos[0] + ' ' + r.ver] };
    },
    SAVEALL: () => { const all = Object.entries(S.open) as [string, any][]; for (const [code, o] of all) L().writeProj(o.project, code, o.ver); return { notes: [all.length + ' projects saved'] }; },
    // ASSUMED: the docs say only "increase project version by 1": the open version label moves, nothing is written (PROJSAVE writes the new version)
    PROJVERINC: () => {
      cur(); if (!/^\d+$/.test(String(S.ver))) fail('version "' + S.ver + '" is not a whole number: it cannot be raised by 1');
      S.ver = String(+S.ver + 1); if (S.open[S.code]) S.open[S.code].ver = S.ver; return { notes: ['version ' + S.ver] };
    },

    PROJSETOPTPROJ: setVersion('opt'), PROJSETPESSPROJ: setVersion('pes'),
    PROJSETPROBPROJ: (st) => { S.risk.probRef = { code: need(st, st.name), ver: st.pos[1] || '1' }; return {}; }, // the open project is the most likely version here; the reference is kept, not read
    PROJCALCRISK: calcRisk,
    PROJDELRISK: () => { S.riskResult = null; return {}; },
    PROJDELPROB: () => ({}), PROJDELPROBMC: () => ({}), // PROJCALCPROB / PROJCALCPROBMC report, they write no project fields: there is nothing to clear

    PROJCOMPAREPROJ: (st, api) => { const code = need(st, st.name), r = loadVersion(code, st.pos[1], st.pos[2], 'compared project'); return compareWith('project', code + ' ' + r.ver, r.project)(st, api); },
    PROJCOMPAREBASEPROJ: compare('baseline', () => { if (!S.base) fail('no baseline: PROJSETBASEPROJ first'); return { label: S.base.code + ' ' + S.base.ver, project: S.base.project }; }),
    PROJCOMPAREPREVPROJ: compare('previous', () => { if (!S.prec) fail('no preceding version: PROJSETPRECPROJ first'); return { label: S.prec.code + ' ' + S.prec.ver, project: S.prec.project }; }),
    PROJDELCOMPARE: () => { S.compare = null; return {}; },
    // DSH step 3: the panes of the Gantt (the app passes its settings as env.gantt; headless = the default panes: Spider's three on a Spider project) as dashboard widgets
    PROJGANTTPLACEDIAGRAMSTODASHBOARD: () => {
      const P = cur(), gs = normalizeSettings(S.gantt || {}), panes = withPanes(gs, !!P.spiderSource).panels;
      if (!panes.length) fail('no pane on the Gantt to place: add one (Diagrams) or pick a Mode first');
      const descs = stackPanes(panes.map((e: any) => paneDescription(e, gs, P)), (modesOf(P).find((m: any) => 'm:' + m.code === gs.layoutId) || {}).name); // a Mode's panes that share source and period: one stacked tile (D05)
      L().edit((Q: any) => ({ ...Q, ext: { ...(Q.ext || {}), DASH: placeInDashboard(Q.ext && Q.ext.DASH, descs) } }));
      return { notes: [descs.length + ' panes placed in the dashboard'] };
    },

    PROJMONITORJSONEXPORT: (st) => {
      const w: string[] = [], P = cur(), rows = rowsOfTable(w), per = S.monitor.period, path = jsonPath(st.pos[0]);
      L().writeB(path, JSON.stringify({ kind: 'schedmate-monitor', period: per ? { from: L().dateOfDay(P, per.from), to: L().dateOfDay(P, per.to) } : null, rows }, null, 1));
      return { warnings: w, notes: [rows.length + ' rows written to ' + path] };
    },
    PROJMONITORJSONIMPORT: (st) => {
      cur(); const path = jsonPath(st.pos[0]), t = L().readText(path); if (t == null) fail('file not found: ' + path);
      S.monitor.rows = L().monJson(t) || fail('not a Performance Input JSON file (kind schedmate-monitor with rows)');
      return { notes: [S.monitor.rows.length + ' rows read from ' + path] };
    },
    // ASSUMED: the export makes the table the current document MONIT_<project code> (path is not used: documents live in the session); the import reads the document named by filename
    PROJMONITORDOCEXPORT: () => {
      const w: string[] = [], rows = rowsOfTable(w), code = 'MONIT_' + (S.code || 'PROJ');
      putDoc(S, { title: 'Performance Input ' + (S.code || ''), cols: MON_COLS, rows: rows.map((r: any) => [r.code, r.name, r.volPlan, r.volDone, r.volRest, r.durDone, r.durRest, r.fin]) }, code, 'CODE');
      return { warnings: w, notes: [rows.length + ' rows, document ' + code] };
    },
    PROJMONITORDOCIMPORT: (st) => {
      cur(); const code = String(st.pos[0] || ''), d = S.c07 && S.c07.docs[code]; if (!d) fail('no document ' + code + ' in this session');
      const t = docTable(d); S.monitor.rows = L().monParse([t.cols.join('\t'), ...t.rows.map((r: any[]) => r.join('\t'))].join('\n')) || fail('document ' + code + ' is not a Performance Input table (Code and VolDone columns)');
      return { notes: [S.monitor.rows.length + ' rows read from document ' + code] };
    },
    PROJMONITORREMOVEOPER: (st) => {
      const w: string[] = [], P = L().monInclude(w), ids = st.pos.map(String), gone = ids.filter(id => S.monitor.include.includes(id));
      for (const id of ids) if (!P.activities.some((x: any) => x.id === id)) w.push('no activity ' + id); else if (!gone.includes(id)) w.push(id + ' is not in the performance input table');
      S.monitor.include = S.monitor.include.filter((id: string) => !gone.includes(id)); if (S.monitor.rows) S.monitor.rows = S.monitor.rows.filter((r: any) => !gone.includes(r.code));
      return { warnings: w, notes: [gone.length + ' activities removed from the table'] };
    },
    PROJSETMONITORFILEIMPORT: (st) => { // kept for the import; PROJMONITORAPPLY has fixed F34 rules
      for (const [k, v] of Object.entries(st.opts)) if (!/^[YN]$/i.test(String(v))) fail(k + ' must be Y or N, not "' + v + '"');
      S.monitor.importOpts = { ...(S.monitor.importOpts || {}), ...st.opts }; return {};
    },
  };
}
