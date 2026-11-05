// Headless command session (F30 / F35: SP-15-03, SP-15-04, SP-15-05, SP-AB-02, SP-AB-04, SP-AB-05, SP-AB-08, SP-15-16): runs a Spider-compatible script on one
// engine with no UI and no storage but the file system the caller hands in. The UI console, the editor and the CLI (scripts/schedmate-cli.mjs) are the same call.
//
//   const s = createSession({ E, fs, now, user, role, readOnly, archived, hidden, dryRun, skipUnsupported, macros, profile, seed, iters, audit, project })
//   s.run(text, { file })  -> { exit: 0 | 1 | 2, log, reports, files, audit, planned, stats, parse }
//   s.step(statement)      -> one log entry (the editor's Step); s.finish() -> the same summary as run()
//   s.command(name, args)  -> one command without a script (the JS binding)
//
// fs: { readFile(path) -> Uint8Array | null, readDir(dir) -> [{ name, bytes }], writeFile(path, bytes) } (memFs here, the real folder under --root in the CLI).
// Engines: with a Spider source (and no stale edit) the Spider minute CPM / RSC (analysis/parity), else the day grid (engine.js). The plan, finish and cost of a
// calculation are what the Gantt shows for the same file: the session calls the same functions and never a second calculation.
// Exit code: 0 clean, 1 finished with warnings (a shortened command, a tolerant key, a skipped unsupported command), 2 a command aborted or was refused (the run stops).
// A dry run works on a copy: nothing is written, the audit rows that a real run would write are listed in `planned`.
import { parseScript, expandStd, fmtScriptDate } from './cmdScript.js';
import { entryOf, checkArgs, policyOf, argDigest } from './cmdRegistry.js';
import { executeCommand } from './cmdRef.js';
import { readTsvSet, projectToTsv } from './spiderTsv.js';
import { spiderAnalysis } from '../../analysis/parity/api.js';
import { runSpiderLevel, levelledForApp, previousVersionOf, LEVEL_FIELDS } from '../../analysis/parity/spiderLevel.js';
import { spiderCostRollup } from '../../analysis/parity/spiderProject.js';
import { readSkills, fixSkills } from './crews.js';
import * as K from './financeCommands.js';
import { syncSpiderSource } from '../../io/spiderEdit.js';
import { serializeProject, reviveProject } from '../../projects/store.js';
import { costFields, stripCosts } from './versions.js';
import { simulate } from '../../analysis/risk/mc.js';
import { pct } from '../../analysis/risk/sample.js';
import { readMember, consolidate } from './portfolio.js';
import { parityHandlers } from './cmdParity.js';
import { regBHandlers } from './cmdRegB.js';
import { readRecord, evaluateRow, planOf, hpdOf } from './perfInput.js';
import { defaultManagers, phaseOf } from './measure.js';
import { schedHandlers } from './cmdSched.js';
import { deadlineWdOf, newProjectPayload } from './projectProps.js';
import { isoAddDays as addDays } from '../../util/dates.js'; // CODE-17

const enc = (s) => new TextEncoder().encode(s), dec = (b) => new TextDecoder().decode(b);
const p2 = (n) => String(n).padStart(2, '0');
const DAY = 86400000;
/** 'YYYY-MM-DD HH:MM' of a UTC wall-clock moment (the way the Spider engine keeps them) */
export const fmtMs = (ms) => (ms == null ? null : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const r2 = (x) => Math.round(x * 100) / 100;
class Abort extends Error {}
const fail = (m) => { throw new Abort(m); };

// ---------------------------------------------------------------- paths and a file system in memory
/** 'C:\\out\\x.txt' -> 'out/x.txt' (the drive is dropped, backslash is a separator, '.' is nothing); null when the path climbs out with '..' */
export function normPath(p) {
  const parts = String(p == null ? '' : p).replace(/\\/g, '/').replace(/^[A-Za-z]:/, '').split('/').filter(x => x && x !== '.');
  return parts.includes('..') ? null : parts.join('/');
}
const joinPath = (dir, name) => [normPath(dir), normPath(name)].filter(Boolean).join('/');

/** { files: { path: string | Uint8Array } } -> fs; `list()` / `text(path)` are for tests and the UI */
export function memFs(init = {}) {
  const m = new Map();
  const put = (p, v) => { const k = normPath(p); if (!k) throw new Error('path refused: ' + p); m.set(k, typeof v === 'string' ? enc(v) : v); };
  for (const [k, v] of Object.entries(init)) put(k, v);
  return {
    readFile: (p) => { const k = normPath(p); return k && m.has(k) ? m.get(k) : null; },
    readDir: (d) => { const k = normPath(d); if (k == null) return []; const pre = k ? k + '/' : ''; return [...m].filter(([n]) => n.startsWith(pre) && !n.slice(pre.length).includes('/')).map(([n, bytes]) => ({ name: n.slice(pre.length), bytes })); },
    writeFile: put, deleteFile: (p) => m.delete(normPath(p)), list: () => [...m.keys()].sort(), text: (p) => { const b = m.get(normPath(p)); return b ? dec(b) : null; },
  };
}

// ---------------------------------------------------------------- dates
/** dd/mm/yyyy [hh:mm] | yyyy-mm-dd -> day index from the project start (null when it is not a date) */
function dayOf(P, s) {
  const t = String(s == null ? '' : s).trim(); let y, mo, d;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(t);
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; } else if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; } else return null;
  return Math.round((Date.UTC(y, mo - 1, d) - Date.parse(P.startDate + 'T00:00:00Z')) / DAY);
}
const dateOfDay = (P, i) => addDays(P.startDate, i);

// ---------------------------------------------------------------- the session
export function createSession(env = {}) {
  const E = env.E, fs = env.fs || memFs(), now = env.now || (() => Date.now());
  const S = { project: env.project ? structuredClone(env.project) : null, code: env.code || (env.project && env.project.key) || null, ver: env.ver || '1', open: {}, fileOptions: {}, sched: {}, resSel: null, calcRes: { all: false },
    risk: {}, monitor: { include: null, rows: null }, plan: null, cost: null, base: null, trend: [], costOpts: {}, c07: undefined, mc: null, gantt: env.gantt || null }; // gantt: the app's Gantt settings (its panes)
  const injected = !!(S.project && !S.project.startDate && env.startDate); if (injected) S.project.startDate = env.startDate; // the open app project carries no date of its own: day 0 is the KPI start date
  if (S.project) S.open[S.code] = { project: S.project, ver: S.ver };
  const cfg = { role: env.role || 'admin', readOnly: !!env.readOnly, archived: !!env.archived, hidden: env.hidden || null, dryRun: !!env.dryRun, skip: !!env.skipUnsupported, profile: env.profile || 'auto', seed: env.seed ?? 12, iters: env.iters || 300, spendUserFields: !!env.spendUserFields };
  const out = { log: [], reports: [], files: [], audit: [], planned: [], writes: [], warnings: 0, skipped: 0, aborted: false, executed: 0 };

  // ------------------------------------------------ file helpers (a dry run writes into an overlay: later OPENFILE still sees the file, nothing reaches the real fs)
  const overlay = new Map();
  const readB = (p) => { const k = normPath(p); return (k && overlay.has(k) ? overlay.get(k) : null) || fs.readFile(p); };
  const readDirB = (d) => { const base = new Map((fs.readDir(d) || []).map(f => [f.name, f])); const k = normPath(d) || '', pre = k ? k + '/' : ''; for (const [n, bytes] of overlay) if (n.startsWith(pre) && !n.slice(pre.length).includes('/')) base.set(n.slice(pre.length), { name: n.slice(pre.length), bytes }); return [...base.values()]; };
  const writeB = (p, v) => { const k = normPath(p); if (!k) fail('path refused (outside the folder): ' + p); const bytes = typeof v === 'string' ? enc(v) : v; if (cfg.dryRun) overlay.set(k, bytes); else fs.writeFile(k, bytes); out.files.push({ path: k, bytes: bytes.length, dry: cfg.dryRun }); };
  const readText = (p) => { const b = readB(p); return b ? dec(b) : null; };

  const cur = () => S.project || fail('no open project: CREATEPROJFILE or OPENFILE first');
  const openProject = (P, code, ver, path) => { S.path = path || null; S.project = P; S.code = String(code || P.key || 'PROJ'); S.ver = String(ver || '1'); S.open[S.code] = { project: P, ver: S.ver }; S.plan = null; S.cost = null; S.monitor = { include: null, rows: null }; };
  const edit = (fn) => { const P = cur(), Q = fn({ ...P }) || P; const sync = syncSpiderSource(Q); S.project = sync.project; if (S.code && S.open[S.code]) S.open[S.code].project = S.project; S.plan = null; S.cost = null; return sync; };
  const calOf = (P) => P.calendars[P.defaultCal];
  const std = () => { const P = S.project; return { CurrentDate: fmtScriptDate(new Date(now())), DataDate: P ? fmtScriptDate(new Date(Date.parse(P.startDate + 'T00:00:00Z') + (P.dataDate | 0) * DAY)) : '', ProjCode: S.code || '' }; };

  // ------------------------------------------------ engines
  const engineOf = (P, warn) => {
    if (cfg.profile === 'day' || !P.spiderSource) return 'day';
    const a = spiderAnalysis(P);
    if (a && a.stale) { if (warn) warn.push('the Spider source is stale (edits it cannot carry): the day grid is used'); return 'day'; }
    return 'spider';
  };
  const sourceFor = (P) => { // resources chosen by PROJSETSCHEDRES: the others do not take part in levelling
    if (!S.resSel || !P.spiderSource) return P;
    const keep = new Set(S.resSel);
    return { ...P, spiderSource: { ...P.spiderSource, assigns: (P.spiderSource.assigns || []).filter(a => keep.has(String(a.ResCode))) } };
  };
  const dayFinish = (P, makespan) => dateOfDay(P, Math.max(0, makespan - 1));
  const calcSched = (warn) => {
    const P = cur();
    if (engineOf(P, warn) === 'spider') {
      const a = spiderAnalysis(P); if (!a.ok) fail('the Spider CPM failed: ' + a.error);
      S.plan = { kind: 'cpm', engine: 'spider', finish: fmtMs(a.finish), wd: a.project.durPlanD, critical: a.rows.filter(r => r.critical).map(r => r.code), cpm: E.solveCPM(P) };
    } else {
      const c = E.solveCPM(P); if (!c.ok) fail('CPM failed: ' + (c.error || 'logic loop'));
      S.plan = { kind: 'cpm', engine: 'day', finish: dayFinish(P, c.makespan), wd: c.makespanWd, critical: [...c.critical], cpm: c };
    }
    S.cost = null; return S.plan;
  };
  const planCpm = () => S.plan.cpm || (S.plan.cpm = E.solveCPM(cur())); // a levelled plan (PROJCALCSCHEDRES) carries no CPM: the commands that read one build it from the project
  const dayOrder = (P, spec) => {
    if (spec.search) {
      const opt = E.createOptimizer(P, { objective: 'time', seed: cfg.seed, iters: cfg.iters * (spec.deep ? 4 : 1) }), target = opt.total ?? cfg.iters;
      while (opt.iter < target) opt.step();
      return { order: opt.best.order, optimized: true };
    }
    return { order: E.makeOrder(P, 'LST'), optimized: false };
  };
  const sched = schedHandlers({ S, E, cur, edit, fail });
  const calcSchedRes = (warn) => {
    const P = cur(), notes = [], engine = engineOf(P, warn), spec = sched.levelSpec(P, engine, warn);
    if (engine === 'spider') {
      const run = runSpiderLevel(sourceFor(P), spec);
      if (!run.ok) fail('Spider RSC failed: ' + run.error);
      if (run.picked) notes.push('the best priority variant: ' + run.picked.field + ' ' + run.picked.direction);
      S.lastRun = { code: S.code, run };
      S.plan = { kind: 'rsc', engine: 'spider', finish: fmtMs(run.finish), wd: run.summary.durPlanD, critical: run.resourceCritical, run, picked: run.picked || null, optim: spec.variant !== 'advance' };
    } else {
      const { order, optimized } = dayOrder(P, spec);
      const capOverride = S.resSel ? Object.fromEntries((P.resources || []).filter(r => !S.resSel.includes(r.id)).map(r => [r.id, 1e9])) : undefined;
      const plan = E.airl(P, order, capOverride ? { capOverride } : {});
      const again = E.airl(P, order, capOverride ? { capOverride } : {});
      S.plan = { kind: 'airl', engine: 'day', finish: dayFinish(P, plan.makespan), wd: plan.makespanWd, critical: E.airlCritical ? [...(E.airlCritical(P, plan) || [])] : [], res: plan, optim: optimized,
        bestOrder: { makespan: plan.makespanWd, replaysThroughAirl: JSON.stringify(plan.S) === JSON.stringify(again.S) && again.makespanWd === plan.makespanWd } };
    }
    S.cost = null; return { notes };
  };
  const costOf = () => {
    const P = cur(); if (!S.plan) calcSched([]);
    let total = null; const notes = [];
    if (S.plan.engine === 'spider' && P.spiderSource) { total = r2(spiderCostRollup(P.spiderSource).sum); notes.push('cost roll-up of the Spider file'); }
    else {
      const plan = S.plan.res && S.plan.res.usage ? S.plan.res : E.airl(P, E.makeOrder(P, 'LST'));
      total = r2(E.computeCosts(P, plan).total); notes.push('engine costs');
    }
    S.cost = total; return { total, notes };
  };
  /** usage per resource per day of the latest plan: AIRL usage, the Spider RSC booking, or the early plan of the day-grid CPM */
  const usageOf = () => {
    const P = cur(), pl = S.plan; const horizon = (calOf(P) && calOf(P).isWork ? calOf(P).isWork.length : 400);
    if (pl.kind === 'airl') return pl.res.usage;
    if (pl.kind === 'rsc') return levelledForApp(P, pl.run, { day0: Date.parse(P.startDate + 'T00:00:00Z') }).usage;
    const u = Object.fromEntries((P.resources || []).map(r => [r.id, new Float32Array(horizon)]));
    for (const a of P.activities) for (const [rid, n] of Object.entries(a.req || {})) if (u[rid]) for (let t = pl.cpm.ES[a.id]; t < pl.cpm.EF[a.id] && t < horizon; t++) u[rid][t] += n;
    return u;
  };

  const planReport = () => ({ finish: S.plan ? S.plan.finish : null, makespan: S.plan ? S.plan.wd : null });
  const slip = (extra) => { if (S.base && S.plan) extra.slipWd = S.plan.wd - S.base.wd; return extra; };

  // ------------------------------------------------ commands (the registry says which of them exist; test:ws-c11 holds the two lists equal)
  const consolidateTo = (next) => {
    if (!S.portfolio) fail('no portfolio: CREATEPORTFOLIONEW first');
    const c = consolidate(S.portfolio.members), ver = next ? String(+S.portfolio.ver + 1 || S.portfolio.ver + '.1') : S.portfolio.ver;
    writeB(joinPath('storage', S.portfolio.code + '.' + ver + '.portfolio.json'), JSON.stringify({ kind: 'schedmate-portfolio', code: S.portfolio.code, ver, consolidated: c, members: S.portfolio.members.map(m => ({ id: m.id, status: m.status, version: m.version, dataDate: m.dataDate, start: m.start, finish: m.finish, cost: m.cost == null ? null : m.cost, error: m.error || null })) }, null, 1));
    if (next) S.portfolio.ver = ver;
    return { report: { finish: c.finish, makespan: c.makespan, cost: c.cost, portfolio: { members: c.members, failed: c.failed } }, notes: ['members untouched; portfolio file ' + S.portfolio.code + '.' + ver + '.portfolio.json'] };
  };
  const KNOWN = {
    SETFILEEXPIMP: (st) => {
      Object.assign(S.fileOptions, st.opts);
      const used = ['TEXT', 'MONITOR', 'DELIMITER', 'DATEORDER'], other = Object.keys(st.opts).filter(k => !used.includes(k));
      return { notes: other.length ? ['kept, not used by the session: ' + other.join(', ')] : [] };
    },
    CREATEPROJFILE: () => {
      const dir = S.fileOptions.TEXT; if (dir == null) fail('no table files: SETFILEEXPIMP (TEXT : folder) first');
      const files = readDirB(dir); if (!files.length) fail('no table files in "' + dir + '"');
      const r = readTsvSet(files, { dateOrder: S.fileOptions.DATEORDER });
      if (!r.ok) fail(r.needsDateOrder ? r.error + ' Add DATEORDER : MDY (or DMY) to SETFILEEXPIMP.' : r.error);
      const code = (r.carry && r.carry.tables && r.carry.tables.proj && r.carry.tables.proj.rows[0] && r.carry.tables.proj.rows[0][0]) || r.project.name || 'PROJ';
      openProject(r.project, code, '1');
      return { notes: [r.summary.activities + ' activities, ' + r.summary.links + ' links, ' + r.summary.resources + ' resources, ' + r.summary.tables + ' tables'] };
    },
    OPENFILE: (st) => {
      const name = st.pos[0]; if (!name) fail('OPENFILE needs a file name');
      const b = readB(name); if (!b) fail('file not found: ' + name);
      if (b[0] !== 0x7B && !/\.(json|xer|xml)$/i.test(name)) fail('not a file this session reads: ' + name + ' (a binary .sprj opens from Projects, Open file, not from this command; or export Spider tables or JSON, or use a .sprj.json written by PROJSAVEAS)');
      let j = null; try { j = JSON.parse(dec(b)); } catch { j = null; }
      if (j && j.kind === 'schedmate-project') { openProject(reviveProject(E, JSON.stringify(j.project)), j.code, j.ver, name); return { notes: ['project ' + j.code + ' version ' + j.ver] }; }
      const r = executeCommand('CREATEPROJJSON', [name], c07ctx()); if (!r.ok) fail(r.error);
      openProject(r.project, r.project.name || name, '1'); return { notes: ['imported ' + name] };
    },
    PROJSAVEAS: (st) => { const P = cur(), code = st.pos[0] || S.code, ver = st.pos[1] || S.ver; return save(P, code, ver, st.pos[2]); },
    PROJSAVE: () => save(cur(), S.code, S.ver),
    PROJSAVEWITHOUTCOSTS: (st) => {
      const P = cur(), code = st.pos[0] || S.code, ver = String(st.pos[1] || S.ver);
      // ASSUMED: the docs do not say; the copy has no costs, so it never replaces the open version's file (the file it was opened from or last saved to, else storage/<code>.<ver>)
      const target = joinPath(st.pos[2] || 'storage', code + '.' + ver + '.sprj.json');
      if (code === S.code && ver === S.ver && target === (S.path || joinPath('storage', S.code + '.' + S.ver + '.sprj.json'))) fail('this would overwrite the open version ' + code + '.' + ver + ' with a copy that has no costs: give another code or version');
      const gone = costFields(P).map(f => f.field), path = writeProj(stripCosts(P), code, ver, st.pos[2]);
      return { notes: ['saved ' + path + (gone.length ? ' without: ' + gone.join(', ') : ' (the project held no costs)') + '; the open project keeps its costs'] };
    },
    CREATEPROJNEW: (st) => { // an empty plan (the New project step of F23: one root milestone), day 0 = today; not written until PROJSAVE / PROJSAVEAS
      const [code, ver] = st.pos; if (!code) fail('CREATEPROJNEW needs a project code');
      if (S.open[code]) fail('project ' + code + ' is already open: close it or use another code');
      const day = new Date(now()).toISOString().slice(0, 10), P = newProjectPayload(E, { code, name: code, dataDate: day }); P.startDate = day;
      openProject(P, code, ver || '1'); return { notes: ['new project ' + code + ' version ' + S.ver + ', data date ' + day + (st.pos[2] ? '; the storage name applies when it is saved with PROJSAVEAS' : '')] };
    },
    DELETEPROJ: (st) => {
      const [code, ver, storage] = st.pos; if (!code) fail('DELETEPROJ needs a project code');
      const path = joinPath(storage || 'storage', code + '.' + (ver || '1') + '.sprj.json'); if (!readB(path)) fail('no file ' + path);
      if (cfg.dryRun) return { notes: ['dry run: ' + path + ' would be deleted'] };
      if (!fs.deleteFile) fail('this file system cannot delete files');
      fs.deleteFile(path); const open = S.open[code] && S.open[code].ver === String(ver || '1');
      return { warnings: open ? ['project ' + code + ' is still open in the session; only the stored file is gone'] : [], notes: ['deleted ' + path] };
    },
    CLOSE: () => { if (S.project) delete S.open[S.code]; S.project = null; S.plan = null; return {}; },
    PROJCLOSE: () => KNOWN.CLOSE(),
    CLOSEALL: (st) => { const yes = /^Y/i.test(st.opts.SAVE || st.pos[0] || ''); if (yes) for (const [code, o] of Object.entries(S.open)) save(o.project, code, o.ver); S.open = {}; S.project = null; S.plan = null; return {}; },
    SETCURRPROJ: (st) => {
      const code = st.pos[0]; if (!code) fail('SETCURRPROJ needs a project code');
      if (S.open[code]) { S.project = S.open[code].project; S.code = code; S.ver = S.open[code].ver; S.plan = null; return {}; }
      const ver = st.pos[1] || '1', path = joinPath(st.pos[2] || 'storage', code + '.' + ver + '.sprj.json');
      if (!readB(path)) fail('no open project ' + code + ' and no file ' + path);
      return KNOWN.OPENFILE({ pos: [path] });
    },
    // portfolios (F75): members are only READ; a consolidation writes the portfolio file, never a member
    CREATEPORTFOLIONEW: (st) => { S.portfolio = { code: st.pos[0] || 'PORT', ver: String(st.pos[1] || '1'), members: [] }; return { notes: ['portfolio ' + S.portfolio.code + ' version ' + S.portfolio.ver] }; },
    PROJADDPROJ: (st) => {
      if (!S.portfolio) fail('no portfolio: CREATEPORTFOLIONEW first');
      const code = st.pos[0], ver = st.pos[1] || '1'; if (!code) fail('PROJADDPROJ needs a project code');
      const path = joinPath(st.pos[2] || 'storage', code + '.' + ver + '.sprj.json');
      const f = readMember(E, { id: code, name: code, version: ver }, () => { const t = readText(path); if (!t) throw new Error('file not found: ' + path); return reviveProject(E, JSON.stringify(JSON.parse(t).project)); });
      f.ref = { code, ver: String(ver), dir: st.pos[2] || 'storage' }; // where PROJPORTFOLIODISTRIBUTE* writes the member back
      S.portfolio.members.push(f);
      return { warnings: f.status === 'ok' ? [] : ['project ' + code + ' could not be read (' + f.error + '): kept as a failed row, no figure is counted'], notes: [f.status === 'ok' ? code + ' read: ' + f.start + ' to ' + f.finish : code + ' failed read'] };
    },
    CREATEPORTFOLIOJSON: (st) => { // ASSUMED: the members' files are in the default storage folder (the portfolio file does not keep the folder)
      const name = st.pos[0]; if (!name) fail('CREATEPORTFOLIOJSON needs a file name');
      const t = readText(name); if (!t) fail('file not found: ' + name);
      let j = null; try { j = JSON.parse(t); } catch { j = null; }
      if (!j || j.kind !== 'schedmate-portfolio' || !Array.isArray(j.members)) fail(name + ' is not a portfolio file (the one PROJPORTFOLIOCONSOLIDATE writes)');
      S.portfolio = { code: j.code, ver: String(j.ver), members: [] };
      const w = []; for (const m of j.members) w.push(...(KNOWN.PROJADDPROJ({ pos: [m.id, m.version] }).warnings || []));
      return { warnings: w, notes: ['portfolio ' + S.portfolio.code + ' version ' + S.portfolio.ver + ', ' + j.members.length + ' members read again'] };
    },
    PROJPORTFOLIOCONSOLIDATE: () => consolidateTo(false),
    PROJPORTFOLIOCONSOLIDATENEW: () => consolidateTo(true),
    PROJSETSCHEDRESALL: () => { S.resSel = null; return {}; },
    PROJSETSCHEDRES: (st) => { const P = cur(), ids = (P.resources || []).map(r => r.id), bad = st.pos.filter(c => !ids.includes(c)); S.resSel = st.pos.filter(c => ids.includes(c)); return { warnings: bad.map(c => 'no resource ' + c) }; },
    PROJSETCALCRES: (st) => { S.calcRes = { all: /^Y/i.test(st.opts.ALL || 'N') }; return {}; },
    PROJCALCSCHED: () => { const w = []; calcSched(w); return { warnings: w, report: slip(planReport()), notes: [S.plan.engine === 'spider' ? 'Spider minute CPM' : 'day-grid CPM'] }; },
    PROJCALCSCHEDRES: () => {
      const w = []; const { notes } = calcSchedRes(w); const extra = planReport();
      if (S.plan.bestOrder) extra.bestOrder = S.plan.bestOrder; else if (S.plan.picked) extra.bestOrder = { makespan: S.plan.wd, replaysThroughAirl: null, variant: S.plan.picked.field + ' ' + S.plan.picked.direction };
      return { warnings: w, report: slip(extra), notes: [...notes, S.plan.engine === 'spider' ? 'Spider RSC' : 'AIRL' + (S.plan.optim ? ' with the memetic search' : '')] };
    },
    PROJCALCRES: () => {
      const P = cur(), w = []; if (!S.plan) calcSched(w);
      const u = usageOf(), sel = S.calcRes.all ? null : S.calcResSel ? new Set(S.calcResSel) : S.resSel ? new Set(S.resSel) : null, peaks = [];
      for (const r of P.resources || []) { if (sel && !sel.has(r.id)) continue; const a = u[r.id]; if (!a) continue; let peak = 0, over = 0; for (let t = 0; t < a.length; t++) { peak = Math.max(peak, a[t]); if (a[t] > r.cap + 1e-9) over++; } peaks.push({ res: r.id, cap: r.cap, peak: r2(peak), overDays: over }); }
      return { warnings: w, report: { ...planReport(), peaks }, notes: [peaks.length + ' resources, plan: ' + S.plan.kind] };
    },
    PROJCALCCOST: () => { const c = costOf(); return { report: { ...planReport(), cost: c.total }, notes: c.notes }; },
    PROJSCHEDSTATISTIC: () => { const P = cur(), w = []; if (!S.plan) calcSched(w); return { warnings: w, report: { ...planReport(), stats: { activities: P.activities.length, links: P.activities.reduce((n, a) => n + (a.preds || []).length, 0), resources: (P.resources || []).length, critical: S.plan.critical.length } }, notes: [] }; },
    PROJCRITICAL: () => { const w = []; if (!S.plan) calcSched(w); return { warnings: w, report: { ...planReport(), critical: S.plan.critical }, notes: [S.plan.critical.length + ' critical activities'] }; },
    PROJSETPROP: (st) => {
      const w = [], o = st.opts;
      edit((P) => {
        if (o.NAME != null) P.name = o.NAME;
        if (o.NOTES != null) P.notes = o.NOTES;
        if (o.CURTIME != null) { const d = /^\d+$/.test(o.CURTIME) ? +o.CURTIME : dayOf(P, o.CURTIME); if (d == null) fail('CURTIME is neither a working day nor a date: ' + o.CURTIME); else P.dataDate = Math.max(0, d); }
        if (o.DIRFIN != null) { // a number is working days, a date (dd/mm/yyyy [hh:mm:ss]) is the finish day of the target: deadlineWd = the working days up to and including it
          P.dirFin = o.DIRFIN; const wd = /^\d+$/.test(o.DIRFIN) ? +o.DIRFIN : deadlineWdOf(P, dayOf(P, o.DIRFIN));
          if (wd == null) w.push('DIRFIN "' + o.DIRFIN + '" is neither a number of working days nor a date inside the project: kept, no target finish'); else P.deadlineWd = wd;
        }
        return P;
      });
      if (o.CODE != null) { const old = S.code; S.code = o.CODE; S.open[o.CODE] = S.open[old]; if (old !== o.CODE) delete S.open[old]; }
      if (o.VER != null) S.ver = String(o.VER);
      if (S.project.spiderSource && o.CURTIME != null) w.push('the Spider source keeps its own current time: the day-grid data date moved');
      return { warnings: w };
    },
    PROJSETPRECPROJ: (st) => { // the preceding version of TYPE : PREVVER: its project and the levelling saved with it (PROJSAVEAS after a levelling)
      const code = st.pos[0], ver = st.pos[1] || '1', path = joinPath(st.pos[2] || 'storage', code + '.' + ver + '.sprj.json'), t = readText(path);
      if (!t) fail('preceding version file not found: ' + path);
      const j = JSON.parse(t); S.prec = { code, ver, project: reviveProject(E, JSON.stringify(j.project)), prev: j.prev || null };
      return { notes: ['preceding version ' + code + ' ' + ver + (S.prec.prev ? ' (levelling saved with it)' : ' (no saved levelling)')] };
    },
    PROJSETBASEPROJ: (st) => {
      const code = st.pos[0], ver = st.pos[1] || '1', path = joinPath(st.pos[2] || 'storage', code + '.' + ver + '.sprj.json'), t = readText(path);
      if (!t) fail('baseline file not found: ' + path);
      const j = JSON.parse(t), B = reviveProject(E, JSON.stringify(j.project)), c = E.solveCPM(B);
      S.base = { code, ver, wd: c.makespanWd, finish: dayFinish(B, c.makespan), project: B }; return { notes: ['baseline ' + code + ' ' + ver + ': ' + c.makespanWd + ' working days'] };
    },
    PROJMONITORINCLUDE: (st) => {
      const P = cur(), w = []; if (!S.plan) calcSched(w);
      const DD = P.dataDate | 0, o = st.opts;
      const s0 = o.START ? dayOf(P, o.START) : DD, f0 = o.FINISH ? dayOf(P, o.FINISH) : s0 + (o.PERIOD ? +o.PERIOD : 14);
      if (s0 == null || f0 == null || Number.isNaN(f0)) fail('START / FINISH are not dates (dd/mm/yyyy), PERIOD is a number of days');
      const inProg = !/^N/i.test(o.SCHEDULING || 'Y'), c = planCpm();
      const ids = P.activities.filter(a => a.status !== 'Complete' && ((c.ES[a.id] <= f0 && c.EF[a.id] > s0) || (inProg && a.status === 'Active'))).map(a => a.id);
      S.monitor.include = ids; S.monitor.period = { from: s0, to: f0 }; return { warnings: w, notes: [ids.length + ' activities in the performance input table'] };
    },
    PROJMONITORFILEEXPORT: (st) => {
      const P = cur(), w = []; if (!S.plan) calcSched(w); if (!S.monitor.include) KNOWN.PROJMONITORINCLUDE({ opts: {} });
      const rows = monRows(P, P.activities.filter(x => S.monitor.include.includes(x.id)));
      const path = monitorPath(st.pos[0]); writeB(path, monTsv(rows)); return { warnings: w, notes: [rows.length + ' rows written to ' + path] };
    },
    PROJMONITORFILEIMPORT: (st) => {
      cur(); const path = monitorPath(st.pos[0]), t = readText(path); if (t == null) fail('file not found: ' + path);
      S.monitor.rows = monParse(t) || fail('not a Performance Input table (Code and VolDone columns)');
      return { notes: [S.monitor.rows.length + ' rows read from ' + path] };
    },
    // ASSUMED: the bare DISTRIBUTE / CONSOLIDATE use the text form (the spec shows no arguments; the document form of F67 is not produced by the session)
    PROJMONITORDISTRIBUTE: (st) => monDistribute(st, false), PROJMONITORDISTRIBUTEFILES: (st) => monDistribute(st, false), PROJMONITORDISTRIBUTEJSON: (st) => monDistribute(st, true),
    PROJMONITORCONSOLIDATE: (st) => monConsolidate(st, false), PROJMONITORCONSOLIDATEFILES: (st) => monConsolidate(st, false), PROJMONITORCONSOLIDATEJSON: (st) => monConsolidate(st, true),
    // The progress rules are F34's (perfInput.evaluateRow): Duration = volume done + actual finish (DurDone / WorkLoadDone ignored and flagged), Productivity = volume done and
    // remaining (DurRest ignored and flagged), remaining duration from the remaining volume. The data date stays (the script sets CURTIME itself); the period is the INCLUDE one.
    PROJMONITORAPPLY: () => {
      const rows = S.monitor.rows; if (!rows) fail('PROJMONITORFILEIMPORT first');
      const w = []; if (!S.plan) calcSched(w); const c = planCpm(), P0 = cur(), rec = readRecord(P0), plan = { ...rec.plan }, by = new Map(rows.map(r => [r.code, r]));
      const dd = P0.dataDate | 0, per = S.monitor.period || { from: dd, to: dd + 14 }, ctx = { project: P0, plan, archive: [], mode: 'cum', ddFrom: per.from, ddTo: per.to, startDate: P0.startDate };
      const res = new Map(), errs = [], diff = (x, y) => x != null && Math.abs(x - y) > 1e-6;
      for (const a of P0.activities) {
        const r = by.get(a.id); if (!r || !(a.dur > 0)) continue;
        const b = monBase(P0, a, rec.plan, c), hpd = hpdOf(P0, a), fin = r.fin && r.fin !== b.fin ? dayOf(P0, r.fin) : null;
        // ASSUMED: every column is on every row of the file, so a column is an input only when the planner changed it from what the export wrote (Fin: from the planned finish);
        // VolRest counts only when it contradicts VolPlan - VolDone (it then re-estimates a Productivity activity, and is flagged on a Duration one)
        const rest = diff(r.volRest, b.volRest) && diff(r.volRest, r.volPlan - r.volDone) ? r.volRest : null, spent = diff(r.durDone, b.durDone) ? r.durDone * hpd : null, remainH = diff(r.durRest, b.durRest) ? r.durRest * hpd : null;
        if (!(diff(r.volDone, b.volDone) || rest != null || spent != null || remainH != null || fin != null || r.workload > 0)) continue;
        if (planOf(a, rec.plan).vol == null && r.volPlan > 0) plan[a.id] = { ...plan[a.id], vol: r.volPlan };
        const x = evaluateRow(a, { volDone: r.volDone, volRem: rest, durSpentH: spent, durRemainH: remainH, workload: r.workload > 0 ? r.workload : null, actFinish: fin != null ? dateOfDay(P0, fin) : '' }, ctx);
        if (!x) continue;
        for (const e of x.errors) errs.push(a.id + ': ' + e.text);
        for (const f of x.flags) w.push(a.id + ': ' + f.text);
        if (x.changed && x.status !== 'NotStart') res.set(a.id, { ...x, finGiven: fin != null });
      }
      if (errs.length) fail(errs.join('; '));
      const sync = edit((P) => { P.activities = P.activities.map(a => {
        const x = res.get(a.id); if (!x) return a;
        const base = { ...a, status: x.status, p6: { ...(a.p6 || {}), phys: x.pct }, actStart: a.actStart ?? c.ES[a.id] };
        return x.status === 'Complete' ? { ...base, actFinish: x.finGiven ? x.actFinish : c.EF[a.id], remain: 0 } : { ...base, remain: x.remain };
      }); return P; });
      if (S.project.spiderSource && sync.unsupported.length) w.push('progress is not carried into the Spider source: the Spider view is stale');
      return { warnings: w, notes: [res.size + ' activities updated'] };
    },
    PROJFILEEXPORT: (st) => {
      const P = cur(), raw = String(st.pos[0] || '').replace(/\\/g, '/'), cut = raw.lastIndexOf('/'), dir = cut >= 0 ? raw.slice(0, cut) : '', prefix = cut >= 0 ? raw.slice(cut + 1) : raw;
      const r = projectToTsv(P, { prefix: prefix || undefined, delimiter: S.fileOptions.DELIMITER === 'TAB' || !S.fileOptions.DELIMITER ? '\t' : S.fileOptions.DELIMITER, dateOrder: S.fileOptions.DATEORDER });
      for (const f of r.files) writeB(joinPath(dir, f.name), f.bytes);
      return { warnings: r.report.warnings, notes: [r.files.length + ' table files (' + r.report.source + ')'] };
    },
    PROJSETRISK: (st) => { Object.assign(S.risk, st.opts); return {}; },
    PROJSETRISKMC: (st) => { Object.assign(S.risk, st.opts); return {}; },
    PROJCALCRISKMC: () => {
      const P = cur(), w = [], n = Math.min(5000, Math.max(50, +S.risk.NUMBER || 500)), c = E.solveCPM(P); if (!c.ok) fail('CPM failed');
      const inputs = Object.fromEntries(P.activities.filter(a => a.dur > 0 && a.status !== 'Complete').map(a => [a.id, { o: Math.max(1, Math.round(a.dur * 0.9)), ml: a.dur, p: Math.round(a.dur * 1.3) + (a.dur >= 2 ? 0 : 1), dist: 'tri' }]));
      const m = simulate(P, { iterations: n, seed: cfg.seed, inputs }); if (!m.ok) fail('Monte Carlo failed: ' + (m.error || ''));
      const sorted = Array.from(m.finish[0]).sort((a, b) => a - b), cal = calOf(P);
      const wd = (d) => { let k = 0; for (let t = 0; t < Math.ceil(d); t++) if (cal.isWork[t]) k++; return k; };
      S.mc = { iterations: n, seed: cfg.seed, p50: wd(pct(sorted, 0.5)), p80: wd(pct(sorted, 0.8)), deterministic: c.makespanWd };
      w.push('no three-point estimates in the file: 90 % / 100 % / 130 % of the duration is sampled');
      return { warnings: w, report: { ...planReport(), finish: dayFinish(P, c.makespan), makespan: c.makespanWd, risk: S.mc }, notes: ['P50 ' + S.mc.p50 + ' wd, P80 ' + S.mc.p80 + ' wd of ' + n + ' iterations'] };
    },
    SM_SETDUR: (st) => { const [code, days] = st.pos; actOf(code); const d = intOf(days, 'days'); edit(P => { P.activities = P.activities.map(a => (a.id === code ? { ...a, dur: d } : a)); return P; }); return {}; },
    SM_DELAY: (st) => {
      const [code, days] = st.pos, d = intOf(days, 'days'), a0 = actOf(code); let how = '';
      edit(P => {
        if ((a0.preds || []).length) { P.activities = P.activities.map(a => (a.id === code ? { ...a, preds: a.preds.map(p => ({ ...p, lag: (p.lag || 0) + d })) } : a)); how = 'lag of ' + a0.preds.length + ' incoming links'; }
        else { const es = E.solveCPM(P).ES[code], day = Math.max(es, a0.cstr && a0.cstr.type === 'SNET' ? a0.cstr.day : 0) + d; P.activities = P.activities.map(a => (a.id === code ? { ...a, cstr: { type: 'SNET', day } } : a)); how = 'start-no-earlier-than day ' + day; }
        return P;
      });
      return { notes: [code + ' delayed ' + d + ' wd: ' + how] };
    },
    SM_SETLAG: (st) => { const [pred, succ, days] = st.pos, d = intOf(days, 'days'), a = actOf(succ); if (!(a.preds || []).some(p => p.id === pred)) fail('no link ' + pred + ' -> ' + succ); edit(P => { P.activities = P.activities.map(x => (x.id === succ ? { ...x, preds: x.preds.map(p => (p.id === pred ? { ...p, lag: d } : p)) } : x)); return P; }); return {}; },
    SM_SETDEMAND: (st) => {
      const [code, res, units] = st.pos, n = Number(units); actOf(code); if (!(cur().resources || []).some(r => r.id === res)) fail('no resource ' + res); if (!Number.isFinite(n) || n < 0) fail('units must be a number >= 0');
      edit(P => { P.activities = P.activities.map(a => { if (a.id !== code) return a; const req = { ...(a.req || {}) }; if (n === 0) delete req[res]; else req[res] = n; return { ...a, req }; }); return P; }); return {};
    },
    SM_CREATERESDEPS: () => {
      const P = cur(); if (!P.spiderSource) fail('needs a Spider source: the resource dependencies come from the Spider RSC run');
      const run = runSpiderLevel(sourceFor(P), { variant: 'advance', field: 'alapFinish', direction: 'asc' }); if (!run.ok) fail(run.error);
      const have = new Set(); for (const a of P.activities) for (const p of a.preds || []) have.add(p.id + '>' + a.id);
      let n = 0;
      edit(Q => { Q.activities = Q.activities.map(a => { const add = run.links.filter(l => (l.succ || l.to) === a.id).map(l => l.pred || l.from).filter(pid => !have.has(pid + '>' + a.id)); if (!add.length) return a; n += add.length; return { ...a, preds: [...(a.preds || []), ...add.map(id => ({ id, type: 'FS', lag: 0 }))] }; }); return Q; });
      return { notes: [n + ' resource dependencies created as finish-to-start links'] };
    },
  };
  Object.assign(KNOWN, sched.handlers);
  Object.assign(KNOWN, parityHandlers({ S, E, cfg, cur, edit, openProject, calcSched, planCpm, fail, dayOf, dateOfDay, dayFinish, readB, readDirB, readText, writeB, joinPath, planReport, r2, projectText }));
  // lib(): session internals declared further down; a handler reads them when it runs
  Object.assign(KNOWN, regBHandlers({ S, cfg, cur, fail, calcSched, planCpm, lib: () => ({ E, KNOWN, edit, joinPath, readDirB, readText, writeB, reviveProject, writeProj, monDir, monInclude, monRows, monParse, monJson, dateOfDay }) }));
  // investment analysis (F73): the three set commands change one settings object per open project (starting from its F73 settings), the three calculations read it
  // the settings belong to the open project (S.open[code].fin): another project, a re-open or a close never inherits them
  const finSet = (st) => {
    const P = cur(), o = S.open[S.code], r = K.applySet(st.name, st.pos, st.opts, (o && o.fin) || K.normalizeInvestment(P.ext && P.ext.F73, P).settings);
    if (r.errors.length) fail(r.errors.join('; '));
    if (o) o.fin = r.settings; return { notes: r.output };
  };
  const costKept = KNOWN.PROJSETCOST; // parityHandlers: validates and keeps the options for PROJCALCEVA; the same options also set the investment analysis (F73)
  KNOWN.PROJSETCOST = (st) => { const r = costKept(st), f = finSet(st); return { ...r, notes: [...(r.notes || []), ...(f.notes || [])] }; };
  KNOWN.PROJSETNPV = finSet; KNOWN.PROJSETPAYBACK = finSet;
  const invest = (name, pick) => () => {
    const P = cur(), cpm = E.solveCPM(P); if (!cpm.ok) fail('CPM failed: ' + (cpm.error || 'logic loop'));
    const { settings, result: r } = K.analyseProject(P, cpm, P.startDate, S.open[S.code] && S.open[S.code].fin), line = K.resultLine(name, r, settings), [value, info] = pick(r);
    return { report: value, warnings: info.status === 'ok' ? [] : [line], notes: [line] };
  };
  KNOWN.PROJCALCIRR = invest('PROJCALCIRR', r => [{ irr: r.irr, irrStatus: r.irrInfo.status, roots: r.irrInfo.roots, irrAnnual: r.irrAnnual }, r.irrInfo]);
  KNOWN.PROJCALCMIRR = invest('PROJCALCMIRR', r => [{ mirr: r.mirr, mirrStatus: r.mirrInfo.status, financeRate: r.financeRate, reinvestRate: r.reinvestRate }, r.mirrInfo]);
  KNOWN.PROJCALCPAYBACK = invest('PROJCALCPAYBACK', r => [{ payback: r.payback, paybackStatus: r.paybackInfo.status, discountedPayback: r.discountedPayback, discountedPaybackStatus: r.discountedPaybackInfo.status }, r.paybackInfo]);
  KNOWN.PROJSETCALCRESRES = (st) => { const P = cur(), ids = (P.resources || []).map(r => r.id); S.calcResSel = st.pos.filter(c => ids.includes(c)); return { warnings: st.pos.filter(c => !ids.includes(c)).map(c => 'no resource ' + c) }; };
  KNOWN.SM_FIXSKILLS = () => { // a report only (viewers may run it): the fixing is SM_FIXSKILLSBYWBS
    const P = cur(), ids = new Set((P.resources || []).map(r => r.id)), problems = [];
    for (const sk of readSkills(P)) { if (!sk.members.length) problems.push({ pool: sk.code, problem: 'empty pool: no resource can do its work' }); for (const m of sk.members) if (!ids.has(m.res)) problems.push({ pool: sk.code, problem: 'member ' + m.res + ' is not a resource of the project' }); }
    return { warnings: problems.map(x => 'skill pool ' + x.pool + ': ' + x.problem), notes: [problems.length ? problems.length + ' skill problems' : 'no skill problems'] };
  };
  KNOWN.SM_FIXSKILLSBYWBS = (st) => {
    const P = cur(), notes = [];
    const given = st.pos[0], level = given === undefined || given === '' ? undefined : Number(given);
    if (level !== undefined && !(Number.isInteger(level) && level >= 0)) fail('level must be a whole number >= 0 (the WBS depth of a phase), not "' + given + '"');
    if (P.spiderSource) { // fix the skills of the levelled plan: one resource per skill within a WBS phase
      const run = runSpiderLevel(sourceFor(P), { variant: 'advance', field: 'alapFinish', direction: 'asc' }); if (!run.ok) fail(run.error);
      const r = fixSkills(P, new Map(run.net.tasks.map((tk, i) => [tk.code, run.res.assigned[i]])), { level, starts: new Map(run.net.tasks.map(tk => [tk.code, run.rows.get(tk.code).S])) });
      if (r.fixed) edit(() => r.project);
      notes.push(r.fixed ? r.fixed + ' skill demands fixed to resources, ' + r.plan.rows.filter(x => x.changed).length + ' changed' : 'no skill demand to fix');
    } else notes.push('skill fixing needs a Spider source (the pools are picked by the Spider RSC levelling)');
    return { notes };
  };
  KNOWN.PROJCALCLOADOPER = () => {
    const P = cur(), w = []; if (!S.plan) calcSched(w);
    const loads = P.activities.map(a => ({ code: a.id, units: Object.values(a.req || {}).reduce((x, y) => x + y, 0), unitDays: r2(Object.values(a.req || {}).reduce((x, y) => x + y, 0) * (a.dur || 0)) })).filter(x => x.units > 0);
    return { warnings: w, report: { ...planReport(), loads }, notes: [loads.length + ' activities with a workload'] };
  };
  const intOf = (v, what) => { const n = Number(v); if (!Number.isInteger(n)) fail(what + ' must be a whole number of working days, not "' + v + '"'); return n; };
  const actOf = (code) => cur().activities.find(a => a.id === code) || fail('no activity ' + code);
  // the figures a Performance Input row starts from, as PROJMONITORFILEEXPORT writes them: volume by the F34 plan (else the duration), durations in working days, Fin = the planned finish
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  const monBase = (P, a, plan, c) => { const d = a.dur || 0, done = a.status === 'Active' ? Math.max(0, d - (a.remain ?? d)) : 0, V = planOf(a, plan).vol ?? d, vd = d > 0 ? V * done / d : 0;
    return { V, volDone: r6(vd), volRest: r6(V - vd), durDone: done, durRest: d - done, fin: dateOfDay(P, Math.max(0, c.EF[a.id] - 1)) }; };
  // Performance Input rows (columns of the monitoring file): text file = tab-separated with the Spider header, JSON file = the same rows as objects
  const MON_HEAD = ['Level', 'Code', 'Name', 'VolPlan', 'VolDone', 'VolRest', 'DurDone', 'DurRest', 'Fin'];
  const MON_KEYS = { Code: 'code', VolPlan: 'volPlan', VolDone: 'volDone', VolRest: 'volRest', DurDone: 'durDone', DurRest: 'durRest', WorkLoadDone: 'workload', Fin: 'fin' };
  const monRows = (P, acts) => { const c = planCpm(), plan = readRecord(P).plan;
    return acts.map(a => { const b = monBase(P, a, plan, c); return { code: a.id, name: a.name || a.id, volPlan: b.V, volDone: b.volDone, volRest: b.volRest, durDone: b.durDone, durRest: b.durRest, fin: b.fin }; }); };
  const monTsv = (rows) => [MON_HEAD, ...rows.map(r => ['1', r.code, r.name, r.volPlan, r.volDone, r.volRest, r.durDone, r.durRest, r.fin])].map(r => r.join('\t')).join('\r\n') + '\r\n';
  // one row from an object keyed like MON_KEYS values; `bad` names the first numeric column holding text (a trust boundary: the file comes from a manager)
  const monRow = (o) => { const bad = [], n = (col) => { const v = o[MON_KEYS[col]]; if (v == null || v === '') return null; if (Number.isFinite(+v)) return +v; bad.push(col); return null; };
    const r = { code: String(o.code ?? ''), volPlan: n('VolPlan') || 0, volDone: n('VolDone') || 0, volRest: n('VolRest'), durDone: n('DurDone'), durRest: n('DurRest'), workload: n('WorkLoadDone'), fin: String(o.fin ?? '') };
    return bad.length ? { ...r, bad: bad[0] } : r; };
  const monParse = (t) => { const lines = t.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean), head = (lines[0] || '').split('\t');
    if (!head.includes('Code') || !head.includes('VolDone')) return null;
    return lines.slice(1).map(l => { const c = l.split('\t'); return monRow(Object.fromEntries(Object.entries(MON_KEYS).map(([col, k]) => [k, c[head.indexOf(col)]]))); }); };
  const monJson = (t) => { try { const j = JSON.parse(t); return Array.isArray(j && j.rows) ? j.rows.map(monRow) : null; } catch { return null; } };
  // the folder of the monitoring files: SETFILEEXPIMP MONITOR (the Spider way; the commands take no arguments), a path argument wins (SchedMate extension)
  const monDir = (p) => { const raw = String(p ?? S.fileOptions.MONITOR ?? '').replace(/\\/g, '/'); return raw && !raw.endsWith('/') ? raw + '/' : raw; };
  // ASSUMED: the spec gives no file names; one file per phase manager is <project code>_<manager id>_<phase>_monit.txt (.json for the JSON form), a manager with no activity in the table gets none
  const monFileName = (m, json) => [S.code || 'PROJ', m.id, m.phase.replace(/[^A-Za-z0-9_-]+/g, '_')].filter(Boolean).join('_') + '_monit.' + (json ? 'json' : 'txt');
  const monInclude = (w) => { cur(); if (!S.plan) calcSched(w); if (!S.monitor.include) KNOWN.PROJMONITORINCLUDE({ opts: {} }); return cur(); };
  const monDistribute = (st, json) => {
    const w = [], P = monInclude(w), dir = monDir(st.pos[0]), table = P.activities.filter(a => S.monitor.include.includes(a.id)), per = S.monitor.period; let n = 0;
    for (const m of defaultManagers(P)) {
      const mine = table.filter(a => phaseOf(a) === m.phase); if (!mine.length) continue;
      const rows = monRows(P, mine), body = json ? JSON.stringify({ kind: 'schedmate-monitor', manager: { id: m.id, phase: m.phase }, period: per ? { from: dateOfDay(P, per.from), to: dateOfDay(P, per.to) } : null, rows }, null, 1) : monTsv(rows);
      writeB(joinPath(dir, monFileName(m, json)), body); n++;
    }
    return { warnings: w, notes: [n + ' performance input files written to ' + (dir || '.')] };
  };
  // ASSUMED merge rule: files are read in name order; the first return of a row is kept, an identical repeat is ignored, a different one is reported as a conflict and dropped;
  // a row for an unknown activity, one outside the manager's phase or outside the table, or with a non-numeric figure, is refused and reported. A manager with rows in the table and no file is named.
  const monConsolidate = (st, json) => {
    const w = [], P = monInclude(w), dir = monDir(st.pos[0]), ext = json ? '.json' : '.txt', pre = (S.code || 'PROJ') + '_', managers = defaultManagers(P), seen = new Set();
    const files = (readDirB(dir) || []).filter(f => f.name.startsWith(pre) && f.name.endsWith('_monit' + ext) && /^M\d+(_|$)/.test(f.name.slice(pre.length))).sort((a, b) => (a.name < b.name ? -1 : 1));
    if (!files.length) fail('no returned performance input file (' + pre + 'M#_..._monit' + ext + ') in ' + (dir || '.'));
    const merged = new Map(), refused = [], conflicts = [], same = ['volDone', 'volRest', 'durDone', 'durRest', 'workload', 'fin'];
    for (const f of files) {
      const m = managers.find(x => x.id === f.name.slice(pre.length).split('_')[0]), rows = m && (json ? monJson(dec(f.bytes)) : monParse(dec(f.bytes)));
      if (!rows) { refused.push({ file: f.name, code: '', reason: m ? 'not a Performance Input file' : 'unknown manager' }); continue; }
      seen.add(m.id);
      for (const r of rows) {
        const a = P.activities.find(x => x.id === r.code), no = (reason) => refused.push({ file: f.name, code: r.code, reason });
        if (!a) no('unknown activity'); else if (phaseOf(a) !== m.phase) no('outside the phase of ' + m.id + (m.phase ? ' (' + m.phase + ')' : ''));
        else if (!S.monitor.include.includes(a.id)) no('not in the performance input table'); else if (r.bad) no(r.bad + ' is not a number');
        else if (!merged.has(r.code)) merged.set(r.code, { r, file: f.name });
        else { const k = merged.get(r.code), diff = same.filter(c => k.r[c] !== r[c]); if (diff.length) conflicts.push({ code: r.code, kept: k.file, dropped: f.name, fields: diff }); }
      }
    }
    const missing = managers.filter(m => !seen.has(m.id) && P.activities.some(a => S.monitor.include.includes(a.id) && phaseOf(a) === m.phase)).map(m => m.id + (m.phase ? ' (' + m.phase + ')' : ''));
    for (const x of refused) w.push(x.file + (x.code ? ': ' + x.code : '') + ' refused, ' + x.reason);
    for (const x of conflicts) w.push('conflict on ' + x.code + ': ' + x.kept + ' kept, ' + x.dropped + ' differs in ' + x.fields.join(', '));
    if (missing.length) w.push('no return from ' + missing.join(', '));
    S.monitor.rows = [...merged.values()].map(x => x.r);
    return { warnings: w, report: { consolidate: { files: files.length, rows: merged.size, refused, conflicts, missing } }, notes: [merged.size + ' rows merged from ' + files.length + ' files'] };
  };
  const monitorPath = (p) => monDir(p) + (S.code || 'PROJ') + '_monit.txt';
  function projectText(P, code, ver, prev) { return JSON.stringify({ kind: 'schedmate-project', code, ver: String(ver), saved: new Date(now()).toISOString(), project: JSON.parse(serializeProject(P)), ...(prev ? { prev } : {}) }); }
  function writeProj(P, code, ver, storage) {
    const path = joinPath(storage || 'storage', code + '.' + ver + '.sprj.json');
    writeB(path, projectText(P, code, ver, P === S.project && S.lastRun && S.lastRun.code === S.code ? previousVersionOf(S.lastRun.run) : null)); // a version keeps the levelling of the session (PREVVER reads it)
    return path;
  }
  function save(P, code, ver, storage) {
    const path = writeProj(P, code, ver, storage);
    S.code = code; S.ver = String(ver); S.path = path; S.open[code] = { project: P, ver: S.ver }; return { notes: ['saved ' + path] };
  }
  function c07ctx() {
    const P = S.project;
    return { project: P, cpm: P ? E.solveCPM(P) : null, E, state: S.c07, readFile: readB, readDir: readDirB, stamp: '', startISO: P && P.startDate,
      loadStored: (code, ver, storage) => { // a project file of the storage for DOCAPPLYPROJ: the project and a writer that keeps the file's own code, version and levelling
        const path = joinPath(storage || 'storage', code + '.' + ver + '.sprj.json'), t = readText(path); if (!t) return null;
        const j = JSON.parse(t); return { project: reviveProject(E, JSON.stringify(j.project)), dump: (Q) => ({ name: path, bytes: enc(projectText(Q, j.code, j.ver, j.prev)) }) };
      } };
  }

  // commands that other clusters own: the c07 document / copy / export runner (cmdRef.js); a returned project replaces the open one
  const viaC07 = (entry, st) => {
    const args = [...st.pos, ...st.optKeys.map(k => k + ' : ' + st.opts[k])], ctx = c07ctx(), r = executeCommand(entry.name, args, ctx); S.c07 = ctx.state;
    if (!r.ok) fail(r.error);
    for (const f of r.files || []) writeB(f.name, f.bytes);
    if (r.project) { if (/^CREATEPROJ/.test(entry.name)) openProject(r.project, r.project.name || 'PROJ', '1'); else edit(() => r.project); }
    return { warnings: r.warnings || [], notes: [] };
  };
  const BOUND_NAMES = Object.keys(KNOWN);
  const hooks = env.handlers || {}; // F74 / F75 register theirs: { NAME: (st, api) => result }

  // ------------------------------------------------ one statement
  const entryLog = (n, st, o) => { const e = { n, line: st.line, file: st.file, command: st.name, status: 'ok', ms: 0, warnings: [], notes: [], ...o }; out.log.push(e); return e; };
  function step(st) {
    const n = out.log.length + 1, t0 = Date.now();
    if (out.aborted) return entryLog(n, st, { status: 'skipped', message: 'not run: an earlier command aborted' });
    const entry = entryOf(st.name);
    const fin = (e) => { e.ms = Date.now() - t0; return e; };
    if (!entry) { out.aborted = true; return fin(entryLog(n, st, { status: 'error', code: 2, message: st.name + ' is not a command (line ' + st.line + ')' })); }
    if (entry.status === 'unsupported') {
      const msg = entry.name + ' is not supported (' + entry.groupLabel + ', line ' + st.line + '): ' + entry.statusNote;
      if (cfg.skip) { out.skipped++; out.warnings++; return fin(entryLog(n, st, { status: 'skipped', message: msg, warnings: [msg] })); }
      out.aborted = true; return fin(entryLog(n, st, { status: 'unsupported', code: 2, message: msg }));
    }
    const ex = std(), x = { ...st, pos: st.pos.map(v => expandStd(v, ex)), opts: Object.fromEntries(Object.entries(st.opts).map(([k, v]) => [k, expandStd(v, ex)])) };
    const refused = policyOf(entry, { role: cfg.role, readOnly: cfg.readOnly, archived: cfg.archived, hidden: cfg.hidden }, x) || (env.guard ? env.guard(entry, x, S) : null); // guard: F74 access rights -> { status, reason } | null
    if (refused) { out.aborted = true; return fin(entryLog(n, st, { status: 'refused', code: refused.status, message: 'HTTP ' + refused.status + ': ' + refused.reason })); }
    const chk = checkArgs(entry, x);
    if (chk.errors.length) { out.aborted = true; return fin(entryLog(n, st, { status: 'error', code: 2, message: entry.name + ': ' + chk.errors.join('; ') })); }
    const w = [...chk.warnings];
    try {
      const h = hooks[entry.name] || KNOWN[entry.name];
      const r = h ? h(x, { S, fs: { readB, readDirB, writeB, readText }, E, cfg, now, fail, std: ex }) : viaC07(entry, x);
      w.push(...(r.warnings || []));
      if (entry.status === 'stub') w.push(entry.name + ' ran a shortened version: ' + entry.statusNote);
      out.warnings += w.length; out.executed++;
      const e = entryLog(n, st, { status: w.length ? 'warn' : 'ok', warnings: w, notes: r.notes || [], message: r.message || '' });
      if (r.report) {
        const rep = { command: entry.name, line: st.line, ok: true, finish: null, makespan: null, cost: S.cost, warnings: w, elapsedMs: 0, ...r.report, warnings_: undefined };
        rep.warnings = w; delete rep.warnings_; e.report = rep; out.reports.push(rep);
      }
      if (entry.audit) {
        const row = { project: S.code, version: S.ver, user: env.user || 'cli', command: entry.name, digest: argDigest(entry, x), at: new Date(now()).toISOString(), line: st.line };
        if (cfg.dryRun) out.planned.push(row); else { out.audit.push(row); if (env.audit) env.audit(row); }
      }
      fin(e); if (e.report) e.report.elapsedMs = e.ms; return e;
    } catch (e) {
      if (!(e instanceof Abort)) { /* an engine fault is an abort too, with its message */ }
      out.aborted = true; return fin(entryLog(n, st, { status: 'error', code: 2, warnings: w, message: entry.name + ': ' + ((e && e.message) || e) }));
    }
  }

  function finish() {
    const exit = out.aborted ? 2 : out.warnings > 0 ? 1 : 0;
    return { exit, log: out.log, reports: out.reports, files: out.files, audit: out.audit, planned: out.planned, dryRun: cfg.dryRun, stats: { statements: out.log.length, executed: out.executed, warnings: out.warnings, skipped: out.skipped, files: out.files.length }, project: S.project ? { code: S.code, ver: S.ver } : null };
  }
  function run(text, o = {}) {
    const parsed = parseScript(text, { file: o.file || 'script', macros: env.macros || {}, readFile: (p) => readText(p) });
    if (parsed.errors.length) {
      out.aborted = true;
      for (const e of parsed.errors) out.log.push({ n: out.log.length + 1, line: e.line, file: e.file, command: '', status: 'error', code: 2, message: e.message, warnings: [], notes: [], ms: 0 });
      return { ...finish(), parse: parsed };
    }
    for (const w of parsed.warnings) { out.warnings++; out.log.push({ n: out.log.length + 1, line: w.line, file: w.file, command: '', status: 'warn', message: w.message, warnings: [w.message], notes: [], ms: 0 }); }
    for (const st of parsed.statements) { if (env.shouldStop && env.shouldStop()) { out.aborted = true; out.log.push({ n: out.log.length + 1, line: st.line, file: st.file, command: st.name, status: 'error', code: 2, message: 'stopped', warnings: [], notes: [], ms: 0 }); break; } step(st); if (out.aborted) break; }
    return { ...finish(), parse: parsed };
  }
  const command = (name, args = []) => {
    const pos = [], opts = {}, optKeys = [];
    for (const a of args) { const m = /^\s*([A-Za-z][A-Za-z0-9_]+)\s*:\s*([\s\S]*)$/.exec(String(a)); if (m) { opts[m[1].toUpperCase()] = m[2].trim(); optKeys.push(m[1].toUpperCase()); } else pos.push(String(a)); }
    const e = step({ name: String(name).toUpperCase(), pos, opts, optKeys, raw: name, file: 'api', line: 0 }); return e;
  };
  return { run, step, finish, command, state: S, bound: BOUND_NAMES, plan: () => S.plan, project: () => { const P = S.project; if (!injected || !P || P.startDate !== env.startDate) return P; const { startDate, ...rest } = P; return rest; } };
}

// ---------------------------------------------------------------- text of a run (the console and the CLI print the same lines)
/** one line per log entry: '[line 3] PROJCALCSCHED ok  2024-01-05 17:00 | 5 wd' */
export function logLine(e) {
  const tag = { ok: 'ok', warn: 'warning', error: 'ERROR', refused: 'REFUSED', unsupported: 'UNSUPPORTED', skipped: 'skipped' }[e.status] || e.status;
  const rep = e.report ? ' ' + [e.report.finish, e.report.makespan != null ? e.report.makespan + ' wd' : null, e.report.cost != null ? 'cost ' + e.report.cost : null].filter(Boolean).join(' | ') : '';
  return '[' + (e.file && e.file !== 'script' ? e.file + ':' : '') + 'line ' + e.line + '] ' + (e.command || 'script') + ' ' + tag + rep + (e.message ? ' - ' + e.message : '') + (e.warnings || []).filter(w => w !== e.message).map(w => '\n    warning: ' + w).join('') + (e.notes || []).map(n => '\n    ' + n).join('');
}
/** the JSON report of a run: one object per PROJCALC* command, in the key order of SP-15-05 */
export const reportJson = (r) => JSON.stringify({ exit: r.exit, reports: r.reports, stats: r.stats }, null, 2);
