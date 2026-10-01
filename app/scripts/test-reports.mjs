// npm run test:reports — report pack on the Riverside Depot and j301_1 datasets: source stamps, empty categories,
// missing-analysis sections and the .zip manifest. Usage: node scripts/test-reports.mjs
import * as E from '../src/engine/engine.js';
import { unzipSync, strFromU8 } from 'fflate';
import { facts, traced, narrative, stamp, buildReport, metricWorkbook, PACKS, simFacts } from '../src/analysis/reports/pack.js';
import { CATEGORIES as METRIC_CATEGORIES } from '../src/analysis/quality/metrics.js';
import { runDcma14 } from '../src/analysis/quality/dcma14.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { GENERIC_TEMPLATE, resolveTemplate, templateStore, templateOf, checkTemplate, withCover } from '../src/analysis/reports/cover.js';
import { createStore } from '../src/projects/store.js';
import { createServer } from 'node:http';
import { openDb } from '../../server/db/migrate.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { createPdfRenderer, launchChromium } from '../../server/pdf.mjs';
import { sourceBlock, buildPack, MANIFEST_SCHEMA } from '../src/analysis/reports/manifest.js';
import { collectFindings, MODULES } from '../src/analysis/reports/collect.js';
import { rewriteNarrative, findingsOf, REWRITE_SYSTEM } from '../src/analysis/reports/rewrite.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const now = new Date(2026, 8, 29, 10, 12).getTime();
const emptyStore = { loadRecords: () => [] };

for (const [label, code, project] of [['Riverside Depot', 'RIV30', E.datasets.construction()], ['j301_1', 'J301', E.buildJ30()]]) {
  console.log(label);
  const START = '2024-07-01', meta = { name: label, rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const before = JSON.stringify(project);
  const F = facts(E, project, START, null);
  ok(F.ok, 'facts solve');
  const collected = collectFindings(emptyStore, 'v1', { rev: meta.rev, startDate: START });
  const nar = narrative(project, meta, F, null, collected);
  const x = { project, meta, F, sim: null, nar, rows: traced(project, F, null), st: stamp(meta, { state: 'passed', mismatches: 0 }, now), base: code.toLowerCase(),
    block: (ids) => sourceBlock({ projectCode: code, meta, parity: { state: 'passed' }, activityIds: ids, now }) };

  // source stamps
  for (const k of ['exec', 'dcma']) {
    const r = buildReport(k, x), body = r.data.split('<body>')[1];
    ok(r.ok && /^\s*<table class="source"/.test(body) && body.includes(`<td>${code}</td>`) && body.includes('<td>rev 01</td>') && body.includes('<td>Passed</td>') && body.includes('<td>29/09/2026 10:12</td>'), `${k}: source block opens the page with project, revision, parity and time`);
  }
  const wb = unzipSync(buildReport('workbook', x).data), s1 = strFromU8(wb['xl/worksheets/sheet1.xml']);
  ok(/rev 01/.test(s1) && /01\/07\/2024/.test(s1) && /Passed/.test(s1) && s1.includes(code) && /Activity IDs/.test(s1), 'workbook: first sheet opens with the source block (project code, revision, data date, parity, activity IDs)');

  // empty categories: every category sheet exists with its header even when no check lands there
  const sheets = Object.keys(wb).filter(k => /worksheets\/sheet\d+\.xml$/.test(k));
  ok(sheets.length === 12 && sheets.every(k => /Metric|Project|ID|Check/.test(strFromU8(wb[k]))), 'workbook: summary + nine metric category sheets + validation checks + activities, each with a header row');

  // missing-analysis sections
  ok(collected.found.length === 0 && collected.missing.join() === MODULES.join(), 'collector lists every module as missing when nothing is saved');
  ok(nar.sections.map(s => s.label).join() === 'Quality,Progress and slip,Risk,Benchmark' && nar.sections.every(s => s.lines.length), 'narrative keeps all four sections, none empty');
  ok(nar.sections.find(s => s.label === 'Risk').lines[0].cite === 'Risk · not run' && nar.sections.find(s => s.label === 'Benchmark').lines[0].cite === 'Benchmark · not run' && /slip is not measured/.test(nar.sections[1].lines.at(-1).text), 'missing analyses say "not run" instead of inventing figures');

  // zip manifest
  const pk = buildPack(['exec', 'workbook', 'dcma', 'risk', 'forensic'], x);
  const z = unzipSync(pk.data), man = JSON.parse(strFromU8(z['manifest.json']));
  ok(man.schema === MANIFEST_SCHEMA && man.revision === 'rev 01' && man.parity === 'Passed', 'manifest: schema, revision and parity');
  ok(man.files.filter(f => f.ok).every(f => z[f.name]) && Object.keys(z).length === 4, 'every built file is in the zip beside manifest.json');
  ok(pk.failed.join() === 'risk,forensic' && man.files.filter(f => !f.ok).every(f => f.error && f.name === null), 'failed reports named with their reason');
  ok(JSON.stringify(project) === before, 'the project is unchanged');
}

// F38 Rewrite with model: wording only. A finding that loses or gains a figure keeps its drafted text; citations never change.
{
  const project = E.datasets.construction(), START = '2024-07-01', meta = { name: 'Riverside Depot', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const nar = narrative(project, meta, facts(E, project, START, null), null, null);
  const fs = findingsOf(nar);
  console.log('Rewrite with model');
  const reply = JSON.stringify(fs.map((f, i) => ({ id: f.id, text: i === 0 ? 'Bad: ' + f.text + ' Also 999 wd.' : i === 1 ? 'Reworded: ' + f.text : f.text })));
  let sent = null;
  const r = await rewriteNarrative(nar, async (system, messages) => { sent = { system, messages }; return { text: '```json' + String.fromCharCode(10) + reply + String.fromCharCode(10) + '```' }; });
  ok(sent.system === REWRITE_SYSTEM && JSON.parse(sent.messages[0].content.split(String.fromCharCode(10))[1]).length === fs.length, 'the model gets every finding with its source citation');
  ok(r.changed.join() === 'f2' && r.kept.includes('f1'), 'a rewrite that adds a figure is refused; a pure rewording is taken');
  ok(findingsOf(r.nar).every((f, i) => f.cite === fs[i].cite && f.section === fs[i].section), 'every citation and section is unchanged');
  ok(r.nar.sections[0].lines[1].text.startsWith('Reworded: '), 'the reworded sentence is in place');
  ok(JSON.stringify(nar).includes('Reworded') === false, 'the drafted narrative is not mutated');
  let err = null; try { await rewriteNarrative(nar, async () => 'no list here'); } catch (e) { err = e.message; }
  ok(/list of findings/.test(err), 'a reply without JSON is an error, the draft stays');
  err = null; try { await rewriteNarrative(nar, null); } catch (e) { err = e.message; }
  ok(/No model/.test(err), 'no connected model is an error');
}

// Print to PDF: paged A4 output. Static checks always run; the headless print runs when a Chromium is installed.
{
  console.log('Print CSS');
  const project = E.datasets.construction(), START = '2024-07-01', meta = { name: 'Riverside Depot', rev: 'rev 01', dataDate: '01/07/2024 08:00', startDate: START };
  const F = facts(E, project, START, null), nar = narrative(project, meta, F, null, null);
  const mk = (n) => ({ project, meta, F, sim: null, nar, rows: Array.from({ length: n }, () => traced(project, F, null)).flat(), st: stamp(meta, { state: 'passed', mismatches: 0 }, now), base: 'riv30', block: (ids) => sourceBlock({ projectCode: 'RIV30', meta, parity: { state: 'passed' }, activityIds: ids, now }) });
  const short = buildReport('exec', mk(1)).data, long = buildReport('exec', mk(6)).data;
  ok(/@bottom-left\{content:"rev 01 · DD 01\/07\/2024 08:00 · parity/.test(long) && /@bottom-right\{content:"Page " counter\(page\) " of " counter\(pages\)/.test(long), 'the revision line and "Page n of m" print in the page margin');
  ok(!/position:\s*fixed/.test(long) && /footer\{display:none\}/.test(long), 'no fixed footer that runs over the last rows; the in-page footer is screen only');
  ok(/<table><thead><tr><th>ID<\/th>/.test(long) && /thead\{display:table-header-group\}/.test(long) && /tr\{break-inside:avoid\}/.test(long), 'the activity table has a head that repeats on each printed page and rows are kept whole');
  let browser = null; try { browser = await (await import('playwright')).chromium.launch(); } catch { /* no browser installed: static checks only */ }
  if (!browser) console.log('  - headless print skipped: no Chromium');
  else {
    const pdf = async (h) => { const pg = await browser.newPage(); await pg.setContent(h); const b = await pg.pdf({ preferCSSPageSize: true }); await pg.close(); return Buffer.from(b).toString('latin1'); };
    const pages = (s) => (s.match(/\/Type\s*\/Page[^s]/g) || []).length;
    const a = await pdf(short), b = await pdf(long);
    ok(pages(a) === 1 && pages(b) >= 2, `headless print: a short report is ${pages(a)} A4 page, the long one ${pages(b)}`);
    await browser.close();
  }
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
