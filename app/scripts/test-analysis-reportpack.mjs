// F37 report pack: source block, manifest, recent exports. Usage: node scripts/test-analysis-reportpack.mjs
import { sourceBlock, checkSource, sourceRows, sourceHtml, sourceMd, manifest, recentExports, parityLabel, RECENT_CAP, MANIFEST_SCHEMA, buildPack } from '../src/analysis/reports/manifest.ts';

import { memberOf, withMember } from '../src/analysis/reports/membership.ts';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { DEFAULT_LAYOUT, normalizeLayout, loadLayout, saveLayout, scheduleRows } from '../src/analysis/reports/layout.ts';
import * as E from '../src/engine/engine.js';
import { unzipSync, strFromU8 } from 'fflate';
import { facts, traced, narrative, stamp, execHtml, riskHtml, dcmaHtml, dcmaIds, forensicHtml, forensicIds, simFacts, buildReport, demoPackInputs, schedOptionFlags, optionFlagsHtml } from '../src/analysis/reports/pack.ts';
import { distributionSvg, costDistributionSvg, tornadoSvg, cumulativePoints } from '../src/analysis/reports/charts.ts';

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
ok(mf.schema === MANIFEST_SCHEMA && mf.revision === 'Update 2' && mf.parity === 'Passed' && /^Solvarium /.test(mf.version), 'manifest: revision, parity, version');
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
  ok(normalizeLayout({ id: 'x', accent: 'red', columns: [], rowsPerPage: 1 }).accent === '#171717' && normalizeLayout({ columns: [] }).columns.length === 8 && normalizeLayout({ columns: ['name', 'id'] }).columns.join() === 'id,name', 'layout input normalised: bad colour, empty or unordered columns');
  const ms = mem(); saveLayout({ ...DEFAULT_LAYOUT, id: 'generic', logoText: 'X' }, ms);
  ok(loadLayout(ms).id === 'generic' && loadLayout(ms).logoText === 'X' && loadLayout(mem()).id === 'dwts' && loadLayout(null).id === 'dwts', 'layout saved and reloaded; default when nothing saved');
  ok(JSON.stringify(project) === before, 'schedule report leaves the project unchanged');
}


console.log('US-MC02 / US-RP01 risk package: P10, contract probability, header, S-curve');
{
  const START = '2024-07-01', project = E.datasets.construction(), m = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00', startDate: START };
  const st = stamp(m, { state: 'passed', mismatches: 0 }, T(2026, 9, 29, 10, 12), false, 'enrico@example.com');
  const fin = Array.from({ length: 500 }, (_, i) => 150 + (i % 50)), cost = Array.from({ length: 500 }, (_, i) => 100 + (i % 50));
  const res = { ok: true, hasCost: true, iterations: 500, seed: 11, tracked: ['A29'], names: { A29: 'Commissioning', A25: 'MEP second fix' }, finish: [fin], cost, crit: { A25: 0.8, A29: 0.5 },
    durStats: [{ id: 'A25', mean: 10, sd: 3, costCorr: 0.5 }], events: [{ id: 'R-01', cruciality: 0.2 }], firedBits: Array.from({ length: 500 }, (_, i) => i % 4 === 0 ? 1 : 0), projSdWd: 6,
    correlation: true, rc: false, weather: null, modelled: ['A25'], unmodelled: ['A1'], stamp: { mode: 'post', rev: 'Update 2', sched: 'ab12', at: '2026-09-29T09:00:00Z', contract: { contractDate: '2024-12-02', ldDate: '2024-12-09' } }, fingerprint: 'deadbeef' };
  const sim = simFacts(res, START, 120, { inputs: { A25: { dist: 'pert' }, A29: { dist: 'tri' }, A1: { dist: 'pert' } } });
  const pct = (a, q) => { const x = [...a].sort((u, v) => u - v); return x[Math.min(x.length - 1, Math.max(0, Math.ceil(q * x.length) - 1))]; };
  ok(sim.raw[10] === pct(fin, 0.1) && sim.raw[90] === pct(fin, 0.9) && sim.costP[10] === pct(cost, 0.1) && sim.costRisk.p10 === pct(cost, 0.1) && sim.p10 !== sim.p50, 'simFacts carries P10 for dates and for cost');
  const dayIdx = Math.round((Date.parse('2024-12-02') - Date.parse(START)) / 86400000), expect = fin.filter(t => t <= dayIdx + 1).length / fin.length;
  ok(Math.abs(sim.contract.pContract - expect) < 1e-9 && sim.contract.pLd >= sim.contract.pContract, 'contract-date probability = share of iterations finishing on or before it (' + Math.round(expect * 100) + '%); the LD date is later, so at least as likely');
  const h = riskHtml(project, m, sim, st, 'x' && sourceBlock({ projectCode: 'RIV', meta: m, parity: { state: 'passed' }, activityIds: [], now: T(2026, 9, 29) }));
  const plain = (x) => x.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  const t = plain(h);
  ok(/<th>P10<\/th><th>P50<\/th><th>P80<\/th><th>P90<\/th>/.test(h) && h.includes('<td>' + sim.p10 + '</td>') && /<th>P10 cost<\/th><th>P50 cost<\/th>/.test(h) && h.includes('<td>' + sim.costRisk.p10.toFixed(1) + '</td>'), 'date and cost tables: P10 added');
  ok(/Contract date/.test(t) && /Chance of finishing on or before/.test(t) && h.includes('<b>' + Math.round(sim.contract.pContract * 100) + '%</b>') && /LD date \(contract \+ EoT awarded\)/.test(t), 'contract and LD date probabilities in the package');
  ok(/Distributions/.test(t) && /PERT 2, Triangular 1/.test(t) && /rank-correlation groups applied/.test(t) && /1 accepted risk event sampled · post-mitigation/.test(t) && /Data date/.test(t) && /15\/10\/2024 08:00/.test(t) && /Calendars/.test(t) && Object.values(project.calendars).every(c => t.includes(c.name)) && /#deadbeef/.test(t), 'header: distributions, correlation state, register / mitigation state, data date, calendars, fingerprint');
  const svg = h.match(/<svg[\s\S]*?<\/svg>/g) || [];
  ok(svg.length >= 3 && svg.every(x => /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/.test(x) && !/<image|<script|href=/.test(x)), `${svg.length} charts as inline SVG (S-curve, cost, tornados), vector only`);
  const sc = svg[0], poly = (/data-series="s-curve"[^>]*>/.exec(sc) || [''])[0], pts = /<polyline points="([^"]+)"[^>]*data-series="s-curve"/.exec(sc)[1].split(' ').map(q => q.split(',').map(Number));
  ok(pts.length === sim.hist.length + 1 && pts.every((q, i) => i === 0 || q[1] <= pts[i - 1][1] + 1e-9) && Math.abs(pts[pts.length - 1][1] - 24) < 0.1, 'the S-curve polyline is the cumulative share per bin, rising to 100% (Distribution polyline math)');
  const cp = cumulativePoints([{ from: 0, to: 4, n: 2 }, { from: 5, to: 9, n: 3 }], 5);
  ok(cp[0][0] === 5 && cp[0][1] === 0.4 && cp[1][1] === 1, 'cumulativePoints: share by bin boundary');
  ok(distributionSvg({ bins: [], iterations: 0 }) === null && costDistributionSvg(null) === null && tornadoSvg([]) === null && tornadoSvg([{ label: 'a', value: NaN }]) === null, 'no data → no chart, never an empty frame');
  ok(/target|LD /.test(svg[0]) && /P80 /.test(svg[0]) && /P10 /.test(svg[0]), 'the S-curve is marked at P10, P50, P80, P90 and the LD date');
  ok(/by enrico@example\.com/.test(h) && /@bottom-left\{content:"[^"]*generated 29\/09\/2026 10:12 · by enrico@example\.com"/.test(h), 'footer, on screen and in the page margin: version, generated date and the author');
  ok(!/ by /.test(riskHtml(project, m, sim, stamp(m, { state: 'passed' }, T(2026, 9, 29, 10, 12)), null).match(/<footer>[\s\S]*?<\/footer>/)[0]), 'no signed-in user → no author in the footer');
}

console.log('US-SO01 scheduling-option red flags in the forensic and executive reports');
{
  const START = '2024-07-01', cur = E.datasets.construction(), prev = E.datasets.construction();
  const m = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00', startDate: START }, st = stamp(m, { state: 'passed' }, T(2026, 9, 29, 10, 12));
  prev.schedOptions = { retainedLogic: true, progressOverride: false, calendarForSlack: 'Predecessor' };
  cur.schedOptions = { retainedLogic: false, progressOverride: true, calendarForSlack: 'Successor' };
  const flags = schedOptionFlags(prev, cur);
  ok(flags.length === 2 && flags[0].field === 'Progressed activities' && flags[0].a === 'Retained logic' && flags[0].b === 'Progress override' && flags.some(f => f.field === 'calendarForSlack' && f.a === 'Predecessor' && f.b === 'Successor'), 'a changed progress mode and a changed option are flagged: ' + flags.map(f => f.field).join(', '));
  const same = E.datasets.construction(); same.schedOptions = { ...prev.schedOptions };
  ok(schedOptionFlags(prev, same).length === 0 && schedOptionFlags(E.datasets.construction(), cur) === null, 'no change → none; one side without recorded options → not comparable (null)');
  const F = facts(E, cur, START, { project: prev, label: 'Update 1' });
  ok(F.optionFlags.length === 2 && facts(E, cur, START, null).optionFlags === null, 'facts carry the flags of the open update against the previous one');
  const fz = forensicHtml(cur, m, F, st, {}), plain = (x) => x.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok(/Scheduling options · red flags · MIP 3\.3/.test(fz) && /Retained logic/.test(fz) && /Progress override/.test(fz) && (fz.match(/⚑ red flag/g) || []).length === 2 && /not as a finding of responsibility/.test(fz), 'forensic package: the scheduling-option red-flag section lists each change');
  ok(/<h2>Update windows · MIP 3\.3<\/h2>/.test(fz) && !/MIP 3\.4<\/h2>[\s\S]{0,120}Update windows/.test(fz) && /Half-step · MIP 3\.4/.test(fz), 'the update-windows label is MIP 3.3 (half-step stays MIP 3.4)');
  const ex = execHtml(narrative(cur, m, F, null), traced(cur, F, null), st, null, null, { ld: null, optionFlags: F.optionFlags });
  ok(/<h2>Scheduling options · red flags<\/h2>/.test(ex) && (ex.match(/⚑ red flag/g) || []).length === 2, 'executive report: the same section');
  ok(/data-so-flags="not-compared"/.test(optionFlagsHtml(null)) && /data-so-flags="none"/.test(optionFlagsHtml([])) && !/<h2>Scheduling options/.test(execHtml(narrative(cur, m, F, null), traced(cur, F, null), st, null, null)), 'not comparable and no-change are said in words; the section is left out when the caller gives no flags');
  const built = buildReport('exec', { project: cur, meta: m, F, sim: null, nar: narrative(cur, m, F, null), rows: traced(cur, F, null), st, base: 'x', block: (ids) => sourceBlock({ projectCode: 'R', meta: m, parity: { state: 'passed' }, activityIds: ids, now: T(2026, 9, 29) }) });
  ok(/Scheduling options · red flags/.test(built.data), 'buildReport(exec) prints the section from the facts');
}

console.log('UX-019 per-project composer membership');
{
  ok(memberOf({}, 'pA').sel.length === 0 && memberOf({}, 'pA').pick === '', 'a missing or empty bag reads an empty composer');
  ok(memberOf(null, 'demo').sel.length === 0 && memberOf(undefined, 'demo').pick === '', 'null/undefined bags read empty, never throw');
  const fresh = memberOf({}, 'pA'); fresh.sel.push('exec');
  ok(memberOf({}, 'pA').sel.length === 0, 'slots never share a mutable default');
  const b1 = withMember({}, 'pA', { sel: ['exec', 'risk'], pick: 'risk' });
  ok(memberOf(b1, 'pA').sel.join() === 'exec,risk' && memberOf(b1, 'pA').pick === 'risk', 'a tick round-trips through the slot');
  ok(memberOf(b1, 'pB').sel.length === 0 && memberOf(b1, 'pB').pick === '', 'another project sees its own empty composer - ticks never follow the session');
  const b2 = withMember(b1, 'pB', { sel: ['dcma'] });
  ok(memberOf(b2, 'pA').sel.join() === 'exec,risk' && memberOf(b2, 'pB').sel.join() === 'dcma', 'each project keeps its own selection across switches');
  ok(memberOf(b2, 'pA').pick === 'risk', 'the chosen report stays on its own project');
  const b3 = withMember(b2, 'pA', { sel: ['exec'] });
  ok(memberOf(b3, 'pA').sel.join() === 'exec' && memberOf(b3, 'pB').sel.join() === 'dcma', 'unticking rewrites only that project slot');
  ok(b2.members.pA.sel.join() === 'exec,risk', 'withMember never mutates the input bag');
  const junk = { members: { pC: { sel: 'exec', pick: 42 }, pD: null }, recipient: 'x' };
  ok(memberOf(junk, 'pC').sel.length === 0 && memberOf(junk, 'pC').pick === '', 'a corrupt slot reads as empty');
  ok(memberOf(junk, 'pD').sel.length === 0 && memberOf(junk, 'pD').pick === '', 'a null slot reads as empty');
  const kept = withMember(junk, 'pC', { sel: ['workbook'] });
  ok(kept.recipient === 'x' && memberOf(kept, 'pC').sel.join() === 'workbook', 'unrelated bag keys travel untouched alongside the slots');
  // The screen writes through set(), which shallow-merges the patch at the TOP level of the bag (the
  // dashboard store's setAn semantics). Simulate that chain so a wrong write shape fails here, not live.
  const storeState = { an: { reports: {} } };
  const setAn = (area, patch) => { const prev = storeState.an[area] || {}; storeState.an[area] = { ...prev, ...patch }; };
  const screenBag = () => storeState.an.reports || {};
  setAn('reports', withMember(screenBag(), 'pA', { sel: ['exec', 'schedule'] }));
  ok(memberOf(screenBag(), 'pA').sel.join() === 'exec,schedule', 'a tick written through the store merge reads back on the next render');
  ok(Array.isArray(screenBag().members) === false && typeof screenBag().members === 'object' && Array.isArray(screenBag().members.pA.sel), 'the stored members map sits directly under the bag - never nested twice');
  setAn('reports', withMember(screenBag(), 'pB', { sel: ['dcma'] }));
  ok(memberOf(screenBag(), 'pA').sel.join() === 'exec,schedule' && memberOf(screenBag(), 'pB').sel.join() === 'dcma', 'through the real merge both project slots keep their own ticks');
  const rp = readFileSync(fileURLToPath(new URL('../src/views/analysis/reports/Reports.tsx', import.meta.url)), 'utf8');
  ok(rp.includes("import { memberOf, withMember } from '../../../analysis/reports/membership.ts'"), 'the Reports screen reads membership through the helper');
  ok((rp.match(/projectKey\(ctx\)/g) || []).length >= 2, 'every composer consumer keys its slot by the canonical per-project identity');
  ok(/set\(withMember\(b, pk, patch\)\)/.test(rp) && !/set\(\{[^}]*members:/.test(rp) && !/packSel|b\.pack\b/.test(rp), 'the screen merges the whole replacement bag - no re-wrapped or flat membership key remains');
  ok(!/setMemb = [^\n]*=> set\(\{/.test(rp), 'setMemb passes the new bag shape itself, never wraps it under another key');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
