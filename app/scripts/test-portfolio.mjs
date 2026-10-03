// Portfolio suite: snapshot shape and values (src/portfolio/schema.js, portfolioRow). Usage: npm run test:portfolio
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { portfolioRow, sortBy } from '../src/analysis/reports/portfolio.js';
import { SNAPSHOT_FIELDS, TREND_MAX, makeSnapshot, failedSnapshot, checkSnapshot } from '../src/portfolio/schema.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const load = async (st, row) => Promise.all(row.cutoffs.map(async c => ({ cutoff: c, ...(await st.loadVersion(c.id)) })));

const st = createStore({ E, storage: mem() });
const pr = await st.createProject({ project: E.datasets.construction(), code: 'RIV', name: 'Riv', startDate: '2024-07-01', cutoff_date: '2024-07-01' });
const p2 = E.datasets.construction(); p2.activities = p2.activities.map(a => (a.dur > 3 ? { ...a, dur: a.dur + 2 } : a));
await st.saveVersion(pr.cutoffs[0].id, { project: p2, startDate: '2024-07-01' });
const row = (await st.projects()).find(r => r.id === pr.id);

console.log('snapshot shape');
const snap = portfolioRow(E, row, await load(st, row), null);
ok(SNAPSHOT_FIELDS.every(k => k in snap) && checkSnapshot(snap) === null, 'portfolioRow returns every snapshot field and passes checkSnapshot');
ok(snap.code === 'RIV' && snap.version.label === 'Update 2' && /^\d{4}-\d{2}-\d{2}$/.test(snap.version.dataDate) && snap.updatedAt === row.updated_at, 'code, latest version with its data date, last update');
ok(snap.score >= 0 && snap.score <= 100 && snap.trend.length === 2 && snap.slipWd > 0 && ['red', 'amber', 'green'].includes(snap.rag), `score ${snap.score}, trend of 2, slip ${snap.slipWd} wd, ${snap.rag}`);
ok(snap.next && snap.next.id && /^\d{4}-/.test(snap.next.date), 'next milestone with a date: ' + (snap.next && snap.next.id));
ok(snap.p80 === null && snap.exposure === null, 'no simulation → P80 and exposure null');
const sim = portfolioRow(E, row, await load(st, row), { p80: '2024-12-12', exposure: 5 });
ok(sim.p80 === '2024-12-12' && sim.exposure === 5 && checkSnapshot(sim) === null, 'with a simulation → P80 and exposure carried');
ok(makeSnapshot({ trend: [1, 2, 3, 4, 5, 6, 7, 8] }).trend.join() === '3,4,5,6,7,8' && TREND_MAX === 6, 'trend keeps the last ' + TREND_MAX);

console.log('refused shapes');
const f = failedSnapshot(row, 'bad file');
ok(f.error === 'bad file' && f.score === null && f.name === 'Riv' && checkSnapshot(f) === null, 'failed snapshot: name and error, no figures');
ok(/score/.test(checkSnapshot({ ...snap, score: 140 })) && /data date/.test(checkSnapshot({ ...snap, version: { dataDate: 'soon' } })) && /exposure/.test(checkSnapshot({ ...snap, exposure: 3 })) && /missing/.test(checkSnapshot({ name: 'x' })), 'bad score, data date, exposure without P80 and missing fields are named');

console.log('store portfolio API');
{ const empty = await createStore({ E, storage: mem() }).portfolio();
  ok(empty.snapshots.length === 0 && empty.failures.length === 0, 'empty store → no snapshots, no failures'); }
{ const m = mem(), s = createStore({ E, storage: m });
  const a = await s.createProject({ project: E.datasets.construction(), code: 'ONE', name: 'Single', startDate: '2024-07-01', cutoff_date: '2024-07-01' });
  const b = await s.createProject({ project: E.datasets.construction(), code: 'BAD', name: 'Broken', startDate: '2024-07-01', cutoff_date: '2024-07-01' });
  const c = await s.createProject({ project: E.datasets.construction(), code: 'TWO', name: 'Two', startDate: '2024-07-01', cutoff_date: '2024-07-01' });
  await s.saveVersion(c.cutoffs[0].id, { project: p2, startDate: '2024-07-01' });
  m.setItem('airl.projects.v1.p.' + b.cutoffs[0].id, '{not json');
  const before = m.getItem('airl.projects.v1');
  const pf = await s.portfolio({ sim: r => (r.code === 'TWO' ? { p80: '2025-01-10', exposure: 2 } : null) });
  const by = Object.fromEntries(pf.snapshots.map(x => [x.code, x]));
  ok(pf.snapshots.length === 3 && pf.snapshots.every(x => checkSnapshot(x) === null), 'one valid snapshot per project, the corrupt one included');
  ok(pf.failures.length === 1 && pf.failures[0].name === 'Broken' && by.BAD.error && by.BAD.score === null, 'corrupt project reported in failures: ' + (pf.failures[0] || {}).error);
  ok(by.ONE.trend.length === 1 && by.ONE.slipWd === 0 && by.ONE.p80 === null, 'single version: trend of 1, slip 0, no simulation');
  ok(by.TWO.trend.length === 2 && by.TWO.slipWd > 0 && by.TWO.p80 === '2025-01-10' && by.TWO.exposure === 2, 'two versions with a simulation: slip and P80 carried');
  const one = await s.refreshPortfolio(a.id);
  ok(one.code === 'ONE' && checkSnapshot(one) === null && m.getItem('airl.projects.v1') === before, 'refresh one project; the store index is not written (read-only)');

  console.log('snapshot cache');
  const PF = 'airl.projects.v1.portfolio', cache = () => JSON.parse(m.getItem(PF) || '{}');
  ok(cache()[a.id] && cache()[c.id] && !cache()[b.id], 'cache in localStorage beside the store: good projects kept, the failed one not cached');
  const t = cache(); t[a.id].snap = { ...t[a.id].snap, score: 1 }; m.setItem(PF, JSON.stringify(t));
  ok((await s.portfolio()).snapshots.find(x => x.code === 'ONE').score === 1, 'unchanged project is read from the cache');
  ok((await s.refreshPortfolio(a.id)).score !== 1 && cache()[a.id].snap.score !== 1, 'refresh rebuilds and rewrites the cached snapshot');
  await s.saveVersion(a.cutoffs[0].id, { project: p2, startDate: '2024-07-01' });
  ok((await s.portfolio()).snapshots.find(x => x.code === 'ONE').trend.length === 2, 'saving a version rebuilds that project (trend now 2)');
  await s.deleteProject(c.id, 'TWO');
  const after = await s.portfolio();
  ok(after.snapshots.length === 2 && !cache()[c.id], 'deleting a project drops it from the list and the cache');
  const seen = []; await s.portfolio({ force: true, onProgress: (d, n) => seen.push(d + '/' + n) });
  ok(seen.join() === '1/2,2/2', 'progress count per project: ' + seen.join(' '));
  m.setItem(PF, '{broken');
  ok((await s.portfolio()).snapshots.length === 2, 'a corrupt cache is ignored and rebuilt'); }

console.log('column sort');
{ const R = [{ name: 'b', score: '78.0', slip: '+11 wd', p80: '12/12/2024', at: '15/10/2024 08:00', rag: 'amber' }, { name: 'A', score: 88, slip: '−2 wd', p80: null, at: '02/09/2024 08:55', rag: 'green' }, { name: 'c', error: 'x' }, { name: 'd', score: 69, slip: '+3 wd', p80: '28/01/2025', at: '09/09/2024 11:20', rag: 'red' }];
  const names = (k, d) => sortBy(R, k, d).map(r => r.name).join('');
  ok(names('name', 1) === 'Abdc' && names('name', -1) === 'dbAc', 'name ↑ / ↓, the unreadable row last either way');
  ok(names('score', 1) === 'dbAc' && names('slip', -1) === 'bdAc', 'score and slip sort as numbers ("78.0", "−2 wd")');
  ok(names('p80', 1) === 'bdAc' && names('at', -1) === 'bdAc', 'P80 and update dates sort by date; no simulation last');
  ok(sortBy(R, 'rag', 1) === R && names('rag', -1) === 'Abdc', 'RAG ↑ keeps the default order; ↓ green first'); }

console.log('Portfolio tab (server render)');
{ const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const { makeAnalysisContext } = await import('../src/analysis/context.js');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.pf-'));
  const src = JSON.stringify(join(here, '../src/views/analysis/projects/Portfolio.jsx').split(String.fromCharCode(92)).join('/'));
  const agent = JSON.stringify(join(here, '../src/views/analysis/reports/Agent.jsx').split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Portfolio } from ${src};\nexport { default as Agent } from ${agent};\nexport { default as GateEditor } from ${src.replace('Portfolio.jsx', 'GateEditor.jsx')};\nexport { default as Deficiencies } from ${src.replace('Portfolio.jsx', 'Deficiencies.jsx')};\nexport { renderToString } from 'react-dom/server';\nexport { createElement } from 'react';`);
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*', 'fflate'], logLevel: 'error' });
  const M = await import(pathToFileURL(join(tmp, 'b.mjs')).href);
  rmSync(tmp, { recursive: true, force: true });
  globalThis.__pf = { M, makeAnalysisContext };
}
// the Portfolio screen remembers its view (dashboard | full) in localStorage; the older checks below are about the Full view
const withView = (pfView, fn) => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => ({ getItem: (k) => (k === 'airl.portfolio.view.v1' ? pfView : null), setItem() {}, removeItem() {} }) });
  try { return fn(); } finally { if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage; }
};
const render = async ({ demo, rows = [], an = {}, sub = {}, view = 'Portfolio', openId = null, pfView = 'full' }) => {
  const { M, makeAnalysisContext } = globalThis.__pf;
  const ctx = makeAnalysisContext({ tab: 'projects', subState: sub, go: () => {}, v: {}, E, project: demo ? null : E.datasets.construction(), cpm: null, startDate: '2024-07-01', datasetKey: demo ? 'construction' : 'mine', realMeta: { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024', source: 'test' }, an, setAn: () => {}, toast: () => {}, store: { api: st, rows, open: () => {}, reload: () => {}, openId } });
  try { return withView(pfView, () => M.renderToString(M.createElement(M[view], { ctx }))); } catch (e) { return 'THROW ' + e.message; }
};
const count = (html, id) => (html.match(new RegExp('data-testid="' + id + '"', 'g')) || []).length;
{ const html = await render({ demo: true });
  ok(count(html, 'portfolio-row') === 9 && count(html, 'portfolio-row-failed') === 1, 'demo: 9 readable rows and 1 unreadable');
  ok(/Could not read project/.test(html) && /stale/.test(html) && /1 version/.test(html) && /No simulation/.test(html) && /Run simulation/.test(html), 'demo covers unreadable, stale, single-version and no-simulation projects');
  ok(!/not run</.test(html), 'no-simulation cells say "No simulation", not a blank or zero'); }
// Dashboard view (PortfolioBoard): five tiles, one row per project, the unreadable one flagged, Reading the row
{ const html = await render({ demo: true, pfView: 'dashboard' }), t = html.replace(/<!-- -->/g, '');
  ok(count(html, 'portfolio-dash') === 1 && count(html, 'portfolio-row') === 9 && count(html, 'portfolio-row-failed') === 1, 'dashboard: 9 readable rows and 1 unreadable');
  ok(['pd-projects', 'pd-health', 'pd-slip', 'pd-p80', 'pd-exposure'].every(id => count(html, id) === 1), 'dashboard: the five summary tiles');
  ok(/Average health/.test(t) && /Worst slip/.test(t) && /Latest P80/.test(t) && /Total exposure/.test(t) && /1 could not be read/.test(t), 'dashboard: tile labels and the unreadable count');
  ok(/Latest version/.test(t) && /Next milestone/.test(t) && /Reading the row/.test(t) && /No simulation/.test(t) && /Run simulation/.test(t), 'dashboard: table columns, Reading the row, no-simulation rows say so');
  ok(count(html, 'edit-gates') === 0 && count(html, 'pd-open-gate') === 1, 'dashboard: the gate and progress panels sit in the Full view, one click away'); }
{ const rows = await st.projects();
  const pf = await st.portfolio();
  const bad = failedSnapshot(rows[0], 'boom'); bad.projectId = 999; bad.name = 'Broken one';
  const sig = rows.map(r => r.id + ':' + r.updated_at + ':' + (r.archived_at || '')).join('|');
  const html = await render({ demo: false, rows, an: { reports: { portfolio: { sig, snapshots: [...pf.snapshots, bad], failures: [] } } } });
  ok(!html.startsWith('THROW') && count(html, 'portfolio-row') === pf.snapshots.length && count(html, 'portfolio-row-failed') === 1 && /Retry/.test(html), 'real: store snapshots listed, the unreadable one with Retry' + (html.startsWith('THROW') ? ' · ' + html : '')); }

{ const html = await render({ demo: false, rows: [], an: { reports: { portfolio: { sig: '', snapshots: [], failures: [] } } } });
  ok(count(html, 'portfolio-empty') === 1 && /No projects yet/.test(html) && /Open Projects tab/.test(html) && /Load demo/.test(html), 'empty store: "No projects yet" with Open Projects tab and Load demo');
  ok(count(html, 'portfolio-row') === 0 && !/kpi/.test(html) && !/>0</.test(html) && !/error/i.test(html), 'empty store: no table, no zeros, no error text'); }

{ const html = await render({ demo: true });
  ok(/Open in Projects tab/.test(html) && /Ask the agent/.test(html), 'rows carry Open in Projects tab and Ask the agent');
  const ag = await render({ demo: false, rows: await st.projects(), an: { reports: { draft: 'Why is Riv red at Update 2?' } }, view: 'Agent' });
  ok(/value="Why is Riv red at Update 2\?"/.test(ag), 'Ask the agent hands the question to Reports › Agent' + (ag.startsWith('THROW') ? ' · ' + ag : '')); }

console.log('gate rules editor');
{ const { M } = globalThis.__pf; const { DEFAULT_GATES, CATEGORIES } = await import('../src/analysis/reports/portfolio.js');
  const html = M.renderToString(M.createElement(M.GateEditor, { gates: { ...DEFAULT_GATES, name: 'Contract A · set A' }, onSave: () => null, onCancel: () => {} }));
  const boxes = (html.match(/type="checkbox"/g) || []).length, checked = (html.match(/type="checkbox" checked=""/g) || []).length;
  ok(boxes === Object.values(CATEGORIES).flat().length && checked === DEFAULT_GATES.hardStops.length, `a hard-stop checkbox per check (${boxes}), the scheme's ${checked} ticked`);
  ok((html.match(/type="number"/g) || []).length === 1 + Object.keys(CATEGORIES).length && /value="Contract A · set A"/.test(html) && /value="75"/.test(html), 'scheme name, minimum score and one minimum field per category, filled from the scheme');
  const pf = await render({ demo: true });
  ok(/data-testid="edit-gates"/.test(pf) && /Contract A · set A|Depot B/.test(pf), 'Submittals panel has Edit gates and shows the mock scheme'); }

console.log('submittal register');
{ const { compareSubmittals, filterSubmittals } = await import('../src/analysis/reports/portfolio.js');
  const rec = (rev, score, disposition, checks, deciding = '') => ({ rev, score, disposition, deciding, file: rev + '.xer', res: { deficiencies: checks.map(check => ({ check })) } });
  const L = [rec('rev 04', 81, 'Return', ['negative float', 'high float'], 'hard-stop · negative float'), rec('rev 03', 74, 'Conditional', ['short durations', 'high float'], 'durations 55 < 60'), rec('rev 02', 77, 'Pass', [])];
  const c = compareSubmittals(L[0], L[1]);
  ok(c.from === 'rev 03' && c.to === 'rev 04' && c.scoreDelta === 7 && c.was === 'Conditional' && c.now === 'Return', 'compare: revisions, score +7, disposition change');
  ok(c.fixed.join() === 'short durations' && c.added.join() === 'negative float' && c.still.join() === 'high float', 'compare: fixed, new and still-open checks');
  ok(compareSubmittals(L[2], undefined) === null, 'no previous revision → no strip');
  ok(filterSubmittals(L, 'durations', 'all').map(x => x.rev).join() === 'rev 03' && filterSubmittals(L, '', 'Pass').length === 1 && filterSubmittals(L, 'REV 0', 'Return').length === 1 && filterSubmittals(L, 'zzz', 'all').length === 0, 'search on rev, file and deciding gate; disposition filter');
  const html = await render({ demo: true });
  ok(/data-testid="submittal-compare"/.test(html) && /rev 03 → rev 04/.test(html.replace(/<!-- -->/g, "")) && /data-testid="submittal-search"/.test(html), 'demo register shows search, filter and the Compare with previous strip'); }

console.log('scored submittal view');
{ const { M } = globalThis.__pf; const { scoreSubmission } = await import('../src/analysis/reports/portfolio.js'); const { runHealth } = await import('../src/agent/dcma.js');
  const P = E.datasets.construction(), f = runHealth(P, E.solveCPM(P)).map(x => (x.id === 'dcma-negative-float' ? { ...x, status: 'fail', ids: ['A1', 'A2'] } : x.id === 'dcma-high-float' ? { ...x, status: 'warn' } : { ...x, status: 'pass' }));
  const res = scoreSubmission(f);
  const html = M.renderToString(M.createElement(M.Deficiencies, { res })).replace(/<!-- -->/g, '');
  const at = (id) => html.indexOf('data-testid="deficiency-group-' + id + '"');
  ok(count(html, 'category-score') === Object.values(res.categories).filter(v => v != null).length && at('hard') >= 0 && at('warn') > at('hard') && at('fail') < 0, 'a score per category; hard stops, then warnings (no empty fail group)');
  ok(/Hard stop/.test(html) && /A1 A2/.test(html) && /threshold/.test(html), 'lines carry the Hard stop tag, example IDs, threshold and measured value');
  const demo = await render({ demo: true });
  ok(count(demo, 'category-score') === 4 && /deficiency-group-hard/.test(demo) && /deficiency-group-fail/.test(demo) && /deficiency-group-warn/.test(demo), 'demo submittal shows category scores and the grouped list'); }

console.log('submittal and gate records on the store API (T-57-05)');
{ const PF = await import('../src/analysis/reports/portfolio.js');
  const { latestCutoff } = await import('../src/projects/store.js');
  const r0 = (await st.projects()).find(r => r.id === pr.id), cid = latestCutoff(r0).id;
  const sub = PF.submittalRecords(st, cid);
  const { runHealth } = await import('../src/agent/dcma.js'); const cp = E.datasets.construction();
  const res = PF.scoreSubmission(runHealth(cp, E.solveCPM(cp)), PF.DEFAULT_GATES);
  const a = PF.submittalRecord({ rev: 'Update 3', file: 'u3.xer', received: '01/10/2026 09:00', res }), b = PF.submittalRecord({ rev: 'Update 4', received: '02/10/2026 09:00', res });
  sub.add(a); const l = sub.add(b);
  ok(Array.isArray(l) && l.map(x => x.rev).join() === 'Update 4,Update 3' && l[1].file === 'u3.xer' && l[1].res.score === res.score, 'add stores the scored submittal; list is newest first with its result');
  ok(sub.add({ rev: 'x' }).error && sub.list().length === 2, 'a record without a scored result is refused and nothing is written');
  ok(sub.gates() === PF.DEFAULT_GATES, 'no saved rule set → default gates');
  ok(/minimum score/.test(sub.saveGates({ ...PF.DEFAULT_GATES, minScore: 140 }).error) && sub.gates() === PF.DEFAULT_GATES, 'a bad rule set is refused and not stored');
  ok(sub.saveGates({ ...PF.DEFAULT_GATES, name: 'Contract B', minScore: 75 }).ok && sub.gates().name === 'Contract B' && sub.gates().minScore === 75 && !('id' in sub.gates()), 'saveGates stores the rule set');
  const nv = await st.saveVersion(cid, { project: E.datasets.construction(), startDate: '2024-07-01' });
  const sub2 = PF.submittalRecords(st, nv.id);
  ok(sub2.list().length === 2 && sub2.gates().name === 'Contract B', 'register and rule set carry into the next version');
  for (let i = 0; i < PF.SUBMITTAL_CAP + 3; i++) sub2.add(PF.submittalRecord({ rev: 'U' + i, received: '', res }));
  ok(sub2.list().length === PF.SUBMITTAL_CAP && sub2.list()[0].rev === 'U' + (PF.SUBMITTAL_CAP + 2), `register keeps the newest ${PF.SUBMITTAL_CAP}`);
  const broken = PF.submittalRecords({ ...st, loadRecords: () => [], saveRecord: () => { throw new Error('Storage is full'); } }, cid);
  ok(/Storage is full/.test(broken.add(a).error) && /Storage is full/.test(broken.saveGates(PF.DEFAULT_GATES).error), 'a store failure comes back as an error, not a throw');
  // T-57-08: the Submittals view reads the register and the rule set from the store, not from localStorage
  const rows = await st.projects();
  const html = await render({ demo: false, rows, openId: pr.id });
  ok(/Contract B/.test(html) && html.includes('U' + (PF.SUBMITTAL_CAP + 2)) && !/Riverside|Contract A · set A/.test(html.match(/data-testid="edit-gates"[\s\S]{0,4000}/)?.[0] || ''), 'Submittals view shows the stored rule set and register of the open project');
  ok(globalThis.localStorage == null || !globalThis.localStorage.getItem(PF.SUBMITTAL_KEY), 'nothing written to the old localStorage keys'); }


console.log('US-PD01 top risks, days to next milestone, click-through to the scorecard');
{
  const PD = await import('../src/analysis/reports/portfolio.js');
  const rk = [{ id: 'R1', prob: 60, ml: 12, status: 'accepted', postProb: 10, postMl: 2 }, { id: 'R2', prob: 80, ml: 25, status: 'closed' }, { id: 'R3', prob: 20, ml: 3, status: 'proposed' }, { id: 'R4', prob: 90, ml: 30, status: 'accepted' }];
  ok(PD.TOP_RISK_SCORE === 15, 'the top-risk threshold is one constant (score 15 of 25, where the heat map turns red)');
  const c = PD.topRiskCount(rk);
  ok(c.top === 2 && c.open === 3 && c.threshold === 15, 'open risks at or above the threshold: R1 (16) and R4 (25) count, closed R2 does not, R3 (4) is open but below');
  ok(PD.topRiskCount(rk, 25).top === 1 && PD.topRiskCount(rk, 1).top === 3 && PD.topRiskCount(rk, 15, true).top === 1 && PD.topRiskCount([]).top === 0 && PD.topRiskCount(null).open === 0, 'a different threshold, post-mitigation scoring, and an empty register');
  ok(PD.daysToNext({ next: { date: '2024-10-30' }, version: { dataDate: '2024-10-15' } }) === 15 && PD.daysToNext({ next: { date: '2024-10-10' }, version: { dataDate: '2024-10-15' } }) === -5 && PD.daysToNext({ next: null, version: { dataDate: '2024-10-15' } }) === null && PD.daysToNext(null) === null, 'days to the next milestone from the version data date (negative = past), null without one');
  const snapN = portfolioRow(E, row, await load(st, row), null);
  ok(PD.daysToNext(snapN) === Math.round((Date.parse(snapN.next.date) - Date.parse(snapN.version.dataDate)) / 86400000), 'the figure is read off the snapshot: ' + PD.daysToNext(snapN) + ' d to ' + snapN.next.id);

  const demo = await render({ demo: true });
  ok(/Top risks/.test(demo) && count(demo, 'portfolio-top-risks') === 9 && count(demo, 'portfolio-score') === 9 && count(demo, 'portfolio-days-to-next') === 9 && /in 15 d/.test(demo) && /3 d past the data date/.test(demo), 'demo table: Top risks column on every row, days to next milestone (past ones said so), score cell that opens the scorecard');
  ok(/Open the scorecard/.test(demo), 'the score cell\'s tooltip says it opens the scorecard');
  // real rows: the register of each project's latest version is read
  const pf0 = await st.portfolio({ force: true }), tgt = pf0.snapshots.find(x => x.projectId === pr.id).version.id; // the version the snapshot's numbers come from
  for (const r of rk) st.saveRecord(tgt, 'risk', r, { carry: true });
  const pf = await st.portfolio({ force: true });
  const sig = (await st.projects()).map(r => r.id + ':' + r.updated_at + ':' + (r.archived_at || '')).join('|');
  const real = await render({ demo: false, rows: await st.projects(), openId: pr.id, an: { reports: { portfolio: { sig, snapshots: pf.snapshots, failures: [] } } } });
  const cell = (real.match(/data-testid="portfolio-top-risks"[^>]*>(.*?)<\/div>/) || [])[1] || '';
  ok(!real.startsWith('THROW') && /<b[^>]*>2<\/b>/.test(cell) && /\/ 3/.test(cell.replace(/<!-- -->/g, '')), 'real row: 2 top risks of 3 open, from the register store' + (real.startsWith('THROW') ? ' · ' + real : ''));
  ok(/portfolio-days-to-next/.test(real), 'real row: days to next milestone shown');
  // click-through: the handler goes through ctx.go('assurance', 'scorecard') after opening the project
  const src = (await import('node:fs')).readFileSync(new URL('../src/views/analysis/projects/Portfolio.jsx', import.meta.url), 'utf8');
  ok(/where === 'scorecard'\) ctx\.go\('assurance', 'scorecard'\)/.test(src) && /onScore: \(\) => openAt\(r\.projectId, 'scorecard'\)/.test(src) && /e\.stopPropagation\(\); r\.onScore/.test(src), 'the score opens the project at Assurance › Scorecard (the row itself still opens the Gantt)');
}


console.log('US-TS01 submittal register and approval route in the Portfolio tab');
{
  const PF = await import('../src/analysis/reports/portfolio.js'), { latestCutoff } = await import('../src/projects/store.js'), { runHealth } = await import('../src/agent/dcma.js');
  const P = E.datasets.construction(), res = PF.scoreSubmission(runHealth(P, E.solveCPM(P)));
  const demo = await render({ demo: true });
  ok(/<span[^>]*>Party<\/span>|>Party</.test(demo) && /Subcontractor B/.test(demo) && count(demo, 'sub-route') === 1 && /Approval route/.test(demo) && /Submitter/.test(demo) && /Approver/.test(demo), 'demo register has the Party column and the approval route of the current submittal');
  const r0 = (await st.projects()).find(r => r.id === pr.id), cid = latestCutoff(r0).id, sub = PF.submittalRecords(st, cid);
  let rec = PF.submittalRecord({ rev: 'UiRev', file: 'ui.xer', received: '01/10/2026 09:00', res, party: 'Vendor Z', receivedBy: 'R. Rao' });
  rec = PF.setRouteStep(PF.setRouteStep(rec, 'Submitter', { name: 'V. Zed' }), 'Submitter', { decision: 'approved' }, '2026-10-01T09:30:00Z');
  sub.add(rec);
  const html = await render({ demo: false, rows: await st.projects(), openId: pr.id });
  ok(!html.startsWith('THROW') && /Vendor Z/.test(html) && count(html, 'sub-route') === 1 && /data-testid="route-name-Submitter"[^>]*value="V\. Zed"/.test(html) && /data-testid="route-decision-Submitter"/.test(html) && /<option value="approved" selected/.test(html) && /2026-10-01 09:30/.test(html) && /Party Vendor Z · received by R\. Rao/.test(html.replace(/<!-- -->/g, '')) && /in route · next Planner/.test(html), 'real register: party, received by and the route with who / when / decision, next role named' + (html.startsWith('THROW') ? ' · ' + html : ''));
  ok(/data-testid="sub-party"/.test(html) && /data-testid="sub-received-by"/.test(html) && count(html, 'submittal-row') >= 1, 'party and received-by inputs for the next scored submittal; one register row per submission');
  ok(/(?:data-testid="route-name-[A-Za-z]+")[^>]*disabled/.test(demo), 'the demo route is read-only');
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ portfolio suite passed');
process.exit(fails ? 1 : 0);
