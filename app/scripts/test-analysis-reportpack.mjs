// F37 report pack: source block, manifest, recent exports. Usage: node scripts/test-analysis-reportpack.mjs
import { sourceBlock, checkSource, sourceRows, sourceHtml, sourceMd, manifest, recentExports, parityLabel, RECENT_CAP, MANIFEST_SCHEMA, buildPack } from '../src/analysis/reports/manifest.js';

import { DEFAULT_LAYOUT, normalizeLayout, loadLayout, saveLayout, scheduleRows } from '../src/analysis/reports/layout.js';
import * as E from '../src/engine/engine.js';
import { unzipSync, strFromU8 } from 'fflate';
import { facts, traced, narrative, stamp, execHtml, riskHtml, dcmaHtml, dcmaIds, forensicHtml, forensicIds, simFacts, buildReport, demoPackInputs } from '../src/analysis/reports/pack.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const T = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const meta = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00' };

console.log('T-59-04 source block');
const sb = sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ['A1', 'A2', 'A1'], now: T(2026, 9, 29, 10, 12) });
ok(checkSource(sb) === null && sb.projectCode === 'RIV30' && sb.revision === 'Update 2' && sb.parity === 'Passed' && sb.generated === '29/09/2026 10:12' && sb.activityIds.join() === 'A1,A2', 'block: project code, revision, data date, parity, generated, activity IDs (deduplicated)');
ok(parityLabel({ state: 'failed' }) === 'Failed' && parityLabel(null) === 'Not run' && parityLabel({ state: 'idle' }) === 'Not run', 'parity reads Passed, Failed or Not run');
ok(/no revision/.test(checkSource({ ...sb, revision: '' })) && /parity/.test(checkSource({ ...sb, parity: 'ok' })), 'incomplete block refused');
ok(sourceRows(sb).length === 6 && /<th>Parity<\/th><td>Passed<\/td>/.test(sourceHtml(sb)) && /\*\*Activity IDs:\*\* A1 A2/.test(sourceMd(sb)), 'rendered as sheet rows, HTML table and Markdown');

console.log('T-59-04 manifest');
const mf = manifest(sb, [{ report: 'exec', name: 'riv-summary.html' }, { report: 'risk', ok: false, error: 'Run a Monte Carlo simulation first' }]);
ok(mf.schema === MANIFEST_SCHEMA && mf.revision === 'Update 2' && mf.parity === 'Passed' && /^SchedMate /.test(mf.version), 'manifest: revision, parity, version');
ok(mf.files[0].ok && mf.files[0].name === 'riv-summary.html' && !mf.files[1].ok && mf.files[1].error === 'Run a Monte Carlo simulation first' && mf.files[1].name === null, 'files listed; a failed report named with its reason');

console.log('T-59-04 recent exports');
const st = mem(); const re = recentExports(st);
ok(re.list().length === 0, 'empty at first');
re.add({ report: 'exec', name: 'a.html', revision: 'Update 2', parity: 'Passed', at: '2026-09-29T10:00:00Z' });
re.add({ report: 'risk', ok: false, error: 'no run', at: '2026-09-29T10:01:00Z' });
const l = recentExports(st).list();
ok(l.length === 2 && l[0].report === 'risk' && l[0].ok === false && l[1].name === 'a.html', 'newest first, survives a new reader, failures kept with reason');
for (let i = 0; i < 30; i++) re.add({ report: 'exec', name: i + '.html' });
ok(re.list().length === RECENT_CAP && re.list()[0].name === '29.html', 'capped at ' + RECENT_CAP);
ok(recentExports({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } }).add({ report: 'exec' }).length === 1, 'blocked storage: no throw');
st.setItem('schedmate.reports.recent', '{bad'); ok(re.list().length === 0, 'corrupt value reads as empty');
ok(re.clear().length === 0 && re.list().length === 0, 'clear');

console.log('T-59-07 PDF-ready HTML');
{
  const START = '2024-07-01', m2 = { ...meta, startDate: START };
  const cur = E.datasets.construction(); cur.activities = cur.activities.map(a => (a.dur > 3 ? { ...a, dur: a.dur + 2 } : a));
  const F = facts(E, cur, START, { project: E.datasets.construction(), label: 'Update 1' });
  const st = stamp(m2, { state: 'passed', mismatches: 0 }, T(2026, 9, 29, 10, 12));
  const blk = (ids) => sourceBlock({ projectCode: 'RIV30', meta: m2, parity: { state: 'passed' }, activityIds: ids, now: T(2026, 9, 29, 10, 12) });
  const pdfReady = (h) => /@page\{size:A4/.test(h) && /thead\{display:table-header-group\}/.test(h) && /<footer>Update 2 · DD 15\/10\/2024 08:00 · parity passed/.test(h);
  const firstIsSource = (h) => h.indexOf('class="source"') > -1 && h.indexOf('class="source"') < h.indexOf('<h1>');
  const d = dcmaHtml(cur, F, st, blk(dcmaIds(F)));
  const flagged = F.findings.find(f => f.status !== 'pass' && f.ids && f.ids.length);
  ok(pdfReady(d) && firstIsSource(d) && d.includes('<th>Project</th><td>RIV30</td>'), 'DCMA: printable page, source block first, footer stamp');
  ok(F.findings.every(f => d.includes(f.title.replace(/&/g, '&amp;').replace(/</g, '&lt;'))) && (!flagged || d.includes(flagged.ids.join(' '))), 'DCMA: every check listed with its offending activity IDs');
  const fx = forensicHtml(cur, m2, F, st, { block: blk(forensicIds(cur, F)), halfStep: { at: 'T', baseline: { label: 'Update 1' }, current: { label: 'Update 2' }, rows: [{ id: 'A30', name: 'Handover', progress: 1, revision: 2, total: 3 }] }, tia: { name: 'TIA 1', events: ['E1'], total: 4, mode: 'sequential', rows: [['Window', 'Event'], ['W1', 'E1']] } });
  ok(pdfReady(fx) && firstIsSource(fx) && /MIP 3\.3/.test(fx) && /MIP 3\.4/.test(fx) && /MIP 3\.6\/3\.7/.test(fx), 'forensic: printable, source block first, diff / half-step / TIA with MIP labels');
  const movedId = forensicIds(cur, F)[0];
  ok(movedId && fx.includes('<td>' + movedId + '</td>') && fx.includes('<b>+' + F.attr.totalWd + '</b>'), 'forensic: moved activities by ID, attribution totals the slip');
  ok(forensicHtml(cur, m2, facts(E, cur, START, null), st) === null, 'forensic: no previous revision → nothing to generate');
  const ex = execHtml(narrative(cur, m2, F, null), traced(cur, F, null), st, null, blk(['A1']));
  const sim = simFacts({ ok: true, finish: [[100, 110, 120]], crit: { A25: 0.8 }, iterations: 3, seed: 1 }, START);
  const rk = riskHtml(cur, m2, sim, st, blk(['A25']));
  ok(pdfReady(ex) && firstIsSource(ex) && pdfReady(rk) && firstIsSource(rk), 'executive summary and risk package: printable with the source block first');
  // T-52-11: cost P-values, contingency, joint confidence and the run stamp travel into the export.
  const csim = simFacts({ ok: true, hasCost: true, finish: [[100, 105, 110, 115, 120, 125, 130, 135, 140, 145]], cost: [90, 95, 98, 100, 102, 104, 106, 110, 115, 120], crit: { A25: 0.8 }, iterations: 10, seed: 7, stamp: { mode: 'pre', rev: 'rev 07', sched: 'abc123', at: '2024-10-15T08:00:00Z' } }, START, 100);
  const cr = csim.costRisk;
  ok(cr && cr.p50 === 102 && cr.p80 === 110 && cr.p90 === 115 && cr.contingency === 10 && cr.pBudget === 0.4 && cr.jcl === 0.4, `cost P50/P80/P90 ${cr && [cr.p50, cr.p80, cr.p90]}, contingency ${cr && cr.contingency}, JCL ${cr && cr.jcl}`);
  const crk = riskHtml(cur, m2, csim, st, blk(['A25']));
  ok(/P80 cost/.test(crk) && crk.includes('<td>110.0</td>') && crk.includes('<td>10.0</td>') && crk.includes('<td>40%</td>'), 'risk package: cost table with P80 cost, contingency and joint confidence');
  ok(/Run: 10 iterations · seed 7 · pre-mitigation · rev 07 · schedule abc123 · 2024-10-15T08:00:00Z/.test(crk), 'risk package: run stamp line');
  ok(/no cost model/.test(rk) && sim.costRisk === null, 'risk package without cost says so');
}

console.log('T-59-02 print previews on fixture results');
{
  const START = '2024-07-01', fm = { name: 'Riverside · 30', rev: 'rev 07', dataDate: '15/10/2024 08:00', startDate: START };
  const project = E.datasets.construction(), before = JSON.stringify(project);
  const F = facts(E, project, START, null);
  const st = stamp(fm, { state: 'passed', mismatches: 0 }, T(2026, 9, 29, 10, 12));
  const x = { project, meta: fm, F, sim: null, nar: narrative(project, fm, F, null), rows: traced(project, F, null), st, base: 'demo', block: (ids) => sourceBlock({ projectCode: 'RIV30', meta: fm, parity: { state: 'passed' }, activityIds: ids }) };
  const ex = buildReport('exec', x), dc = buildReport('dcma', x);
  ok(ex.ok && ex.type === 'text/html' && ex.name === 'demo-summary.html' && /Riverside · 30 · update rev 07/.test(ex.data) && /class="source"/.test(ex.data), 'executive summary preview HTML from the fixture, with source block');
  ok(dc.ok && dc.name === 'demo-dcma.html' && F.findings.every(f => dc.data.includes(f.status.toUpperCase())) && /@page\{size:A4/.test(dc.data), 'DCMA preview HTML: every check with its status, print-ready');
  ok(buildReport('risk', x).code === 'needs-sim' && buildReport('forensic', x).code === 'needs-prev' && buildReport('exec', { ...x, F: null }).code === 'unsolved', 'missing inputs → coded reason, no file');
  ok(buildReport('workbook', x).ok && buildReport('workbook', x).data instanceof Uint8Array, 'workbook builds as bytes (no preview)');
  // T-59-03: the demo previews the forensic and risk packages from fixture diff, windows, half-step, TIA and Monte Carlo results
  const X = demoPackInputs(E, project, fm.startDate), xd = { ...x, ...X };
  const fz = buildReport('forensic', xd), rk = buildReport('risk', xd);
  const plain = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok(fz.ok && fz.name === 'demo-forensic.html' && /Diff · MIP 3\.3 · rev 06 → rev 07/.test(fz.data) && X.F.slipWd > 0 && /M060 Handover \(demo value\)/.test(plain(fz.data)) && /EV-04 Roof plant platform/.test(plain(fz.data)) && /W6 rev 06 → 07 · 15\/10 \+5/.test(plain(fz.data)), 'demo forensic preview: engine diff (+' + X.F.slipWd + ' wd), fixture half-step, TIA and update windows');
  ok(rk.ok && rk.name === 'demo-risk.html' && /12\/12\/2024/.test(rk.data) && /5000/.test(rk.data) && new Set(X.sim.crit.map(c => c[0])).size === X.sim.crit.length && X.sim.crit.every(([id]) => project.activities.some(a => a.id === id)), 'demo risk preview: fixture P50/P80/P90, run and criticality on fixture activities');
  // T-42: reports that quote LD figures name the LD rates left out as drafts
  { const dl = [{ id: 'ldRate:M045', missing: ['page'] }, { id: 'M050', missing: ['exhibit', 'clause', 'page'] }], seen = (k, o) => /data-ld-drafts[^>]*>LD rates left out as drafts: ldRate:M045 \(page missing\); M050 \(exhibit, clause, page missing\)/.test(buildReport(k, { ...xd, ...o, ldDrafts: dl }).data);
    ok(seen('exec') && seen('risk') && seen('forensic') && !/data-ld-drafts/.test(buildReport('dcma', { ...xd, ldDrafts: dl }).data) && !/data-ld-drafts/.test(buildReport('risk', { ...xd, ldDrafts: [] }).data) && !/data-ld-drafts/.test(buildReport('risk', xd).data), 'report pack: Executive, Risk and Forensic name the draft LD rates and what is missing; no line when none'); }
  const wz = forensicHtml(project, fm, X.F, st, { windows: [{ label: 'W1', pair: 'Update 1 → Update 2 · 2024-08-01', dF: 2 }] });
  ok(/<td>W1<\/td><td>Update 1 → Update 2 · 2024-08-01<\/td><td>\+2<\/td>/.test(wz) && /Only one update window/.test(forensicHtml(project, fm, X.F, st)), 'forensic package lists the update windows it is given, else says there is only one');
  const ez = forensicHtml(project, fm, X.F, st, { eot: { milestones: [{ id: 'MS1', name: 'Handover', act: '', contract: '2024-11-29', ld: 'LD', claims: [{ ev: 'EV-04', claimed: 5, awarded: 3, notice: 'N-01' }] }] } });
  ok(/EoT register/.test(ez) && /MS1 Handover/.test(ez) && /<td>EV-04<\/td>/.test(ez) && /No contract or EoT register/.test(forensicHtml(project, fm, X.F, st)), 'forensic package prints the saved EoT register, else says none is saved');
  ok(JSON.stringify(project) === before, 'previews leave the fixture unchanged');

  console.log('T-59-08 Build pack .zip');
  const pk = buildPack(['exec', 'workbook', 'dcma', 'risk', 'forensic'], x);
  const z = unzipSync(pk.data), man = JSON.parse(strFromU8(z['manifest.json']));
  ok(pk.name === 'demo-pack.zip' && Object.keys(z).sort().join() === ['demo-dcma.html', 'demo-summary.html', 'demo-workbook.xlsx', 'manifest.json'].join(), 'zip: one file per built report plus manifest.json');
  ok(man.revision === 'rev 07' && man.parity === 'Passed' && man.files.filter(f => f.ok).map(f => f.name).join() === 'demo-summary.html,demo-workbook.xlsx,demo-dcma.html', 'manifest: revision, parity and file names');
  ok(pk.failed.join() === 'risk,forensic' && man.files.find(f => f.report === 'risk').error === 'Run a Monte Carlo simulation first' && man.files.find(f => f.report === 'forensic').error === 'Needs a second revision to compare', 'failed reports named in the manifest with the reason; zip still produced');
  const allFail = buildPack(['risk'], x);
  ok(Object.keys(unzipSync(allFail.data)).join() === 'manifest.json' && allFail.manifest.files[0].ok === false, 'every report failing still gives a zip with the manifest');
  ok(JSON.stringify(project) === before, 'building the pack leaves the project unchanged');

  console.log('F46 schedule report layout');
  const sr = buildReport('schedule', x), plainS = (h) => h.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok(sr.ok && sr.name === 'demo-schedule.html' && DEFAULT_LAYOUT.id === 'dwts' && /layout: DWTS P6 schedule/.test(sr.data), 'default layout is DWTS P6 schedule and the footer names it');
  ok(/parity passed · 0 mismatches/.test(sr.data) && /Revision rev 07/.test(plainS(sr.data)) && /data date 15\/10\/2024 08:00/.test(sr.data) && /Page 1 of \d+/.test(sr.data), 'footer: revision, data date, parity status, page x of y');
  const ths = [...sr.data.matchAll(/<th class="[^"]*">([^<]*)<\/th>/g)].map(m => m[1]).join();
  ok(ths === 'ID,Activity name,OD,RD,Start,Finish,TF,Bar chart', 'activity table follows the P6 column order');
  const rowsS = scheduleRows(project, F.cpm, fm.startDate), a0 = rowsS.find(r => r.kind === 'act');
  ok(rowsS.filter(r => r.kind === 'act').length === project.activities.length && rowsS[0].kind === 'group' && a0.od >= 0 && /^\d\d\/\d\d\/\d{4}$/.test(a0.finish), 'one table row per activity, grouped by WBS, dates dd/mm/yyyy');
  ok(/class="crit"/.test(sr.data) && /#B4451F/.test(sr.data) && !/class="crit"/.test(buildReport('schedule', { ...x, layout: { critRed: false } }).data), 'critical rows in red, switchable');
  ok(/<img src="data:image\/png;base64,AAA"/.test(buildReport('schedule', { ...x, logo: 'data:image/png;base64,AAA' }).data) && /<b class="lt">ACME<\/b>/.test(buildReport('schedule', { ...x, layout: { logoText: 'ACME' } }).data), 'logo image or logo text variable');
  const gn = buildReport('schedule', { ...x, layout: { id: 'generic', accent: '#123456' } }).data;
  ok(/layout: Generic/.test(gn) && !/Bar chart/.test(gn) && !/class="hd"/.test(gn) && /#123456/.test(gn) && /<h1>/.test(gn), 'generic layout: plain header and table, no bars, colour variable');
  ok(normalizeLayout({ id: 'x', accent: 'red', columns: [], rowsPerPage: 1 }).accent === '#14332C' && normalizeLayout({ columns: [] }).columns.length === 8 && normalizeLayout({ columns: ['name', 'id'] }).columns.join() === 'id,name', 'layout input normalised: bad colour, empty or unordered columns');
  const ms = mem(); saveLayout({ ...DEFAULT_LAYOUT, id: 'generic', logoText: 'X' }, ms);
  ok(loadLayout(ms).id === 'generic' && loadLayout(ms).logoText === 'X' && loadLayout(mem()).id === 'dwts' && loadLayout(null).id === 'dwts', 'layout saved and reloaded; default when nothing saved');
  ok(JSON.stringify(project) === before, 'schedule report leaves the project unchanged');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
