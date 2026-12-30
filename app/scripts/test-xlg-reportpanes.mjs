// XLG-235 report panes (boards 21-25): F116 by ribbon command (builder / pdf / deck), F159 Export center (every writer, last run, recent files),
// F160 Activity log (undo steps + audit rows + scenarios, filters, Undo to here, CSV). Hand-made rows, synthetic construction demo.
// Usage: node scripts/test-xlg-reportpanes.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { healthModel } from '../src/analysis/xlg/reportModel.ts';
import { pptxParts } from '../src/io/pptxWrite.ts';
import { viewOfCmd, withSections, pagesOf, slidesOf, offReason } from '../src/workspace/logic/xlgReport.ts';
import { WRITERS, GROUPS, writerOf, exportRuns, lastRuns, sizeText } from '../src/workspace/logic/exportCenter.ts';
import { activityRows, filterRows, counts, laterSteps, logCsv, KINDS } from '../src/workspace/logic/activityLog.ts';
import { logAudit, createAuditLog } from '../src/projects/auditLog.ts';
import { TABS } from '../src/workspace/xlhost/ribbon.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok  ' + m); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ok  ' + m); };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

console.log('F116 by ribbon command');
{
  eq(['builder', 'health', 'dcma', 'vessel', 'scenario', 'pdf', 'deck', undefined].map(c => viewOfCmd(c)),
    [{ view: 'builder', type: 'health' }, { view: 'builder', type: 'health' }, { view: 'builder', type: 'dcma14' }, { view: 'builder', type: 'vessel' }, { view: 'builder', type: 'scenario' },
      { view: 'pdf', type: 'health' }, { view: 'deck', type: 'health' }, { view: 'builder', type: 'health' }], 'every ribbon slug of F116 opens its view; dcma = the dcma14 report; no cmd = builder');
  const ribbon = TABS.flatMap(t => t.groups.flatMap(g => g.cmds)).filter(c => c.feature === 'F116');
  const slugs = ribbon.flatMap(c => [c.cmd, ...((c.menu || []).map(m => m[0]))]);
  ok(slugs.length >= 7 && slugs.every(s => viewOfCmd(s).view === (s === 'pdf' || s === 'deck' ? s : 'builder')), 'the ribbon registry slugs ' + slugs.join(', ') + ' map to a view');

  const p = E.buildConstruction(), cpm = E.solveCPM(p), m = healthModel({ project: p, cpm });
  eq(withSections(m, new Set()), m, 'nothing unticked = the model itself');
  const two = withSections(m, new Set([1, 3]));
  eq(two.sections.map(s => s.heading), ['Summary', 'Critical path', 'Top risks'], 'unticking Health checks + Float spread keeps the other three in order');
  ok(two.sections[0] === m.sections[0] && two.sections[1] === m.sections[2], 'kept sections are the same objects: numbers equal the screens');
  const pages = pagesOf(m);
  eq(pages.map(x => x.n + ' ' + x.heading), ['1 Summary', '2 Health checks', '3 Critical path', '4 Float spread', '5 Top risks'], 'A4 pages: one per section');
  ok(pages[0].model.title === m.title && pages[1].model.title === '', 'page 1 carries the title, later pages do not');
  const slides = slidesOf(two), parts = pptxParts(two);
  eq(slides.length, Object.keys(parts).filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k)).length, 'deck slides = pptx slides (title + one per section): ' + slides.length);
  ok(slides[0].title && slides[1].heading === 'Summary', 'slide 1 is the title slide, slide 2 the first section');
  eq([offReason({ project: p, scenarios: [] }, 'vessel'), offReason({ project: p, scenarios: [] }, 'scenario'), offReason({ project: p, scenarios: [{}] }, 'scenario'), offReason({ project: p }, 'health')],
    ['ws.xlgrep.no_vessel', 'ws.xlgrep.no_scenario', null, null], 'vessel needs a vessel workbook, scenario a scenario');
}

console.log('F159 Export center');
{
  eq(new Set(WRITERS.map(w => w.group)).size, GROUPS.length, 'four groups: workbook, documents, data, field');
  eq(new Set(WRITERS.map(w => w.key)).size, WRITERS.length, 'writer keys are unique');
  ok(WRITERS.every(w => [w.menu, w.report, w.feature].filter(Boolean).length === 1), 'each writer runs exactly one existing path (menu item, report format or window)');
  // every item of the app's Export menu (state/io.js exportMenuItems) is listed
  const io = src('state/io.js'), menu = io.slice(io.indexOf('exportMenuItems()'));
  const keys = [...menu.matchAll(/\{ key: '(\w+)'/g)].map(x => x[1]);
  const listed = new Set(WRITERS.map(w => w.menu || w.key));
  ok(keys.length >= 12 && keys.every(k => listed.has(k)), 'every Export menu item is a writer: ' + keys.join(', '));
  // every add-in window (a feature on the ribbon, or F80 for the scenario book) that saves a file is listed
  const feats = new Set(['F80', ...TABS.flatMap(t => t.groups.flatMap(g => g.cmds)).map(c => c.feature).filter(Boolean)]);
  const dl = /\b(downloadBytes|downloadText|downloadBlob|downloadFile|download)\(/;
  const writing = [...feats].filter(f => readdirSync(new URL('../src/workspace/windows/', import.meta.url)).filter(x => x.startsWith(f) && /^F\d+[A-Za-z]*\.(jsx|tsx)$/.test(x) && !new RegExp('^' + f + '\\d').test(x))
    .some(x => dl.test(src('workspace/windows/' + x)))).filter(f => f !== 'F116' && f !== 'F159' && f !== 'F160');
  const byFeature = new Set(WRITERS.map(w => w.feature));
  ok(writing.every(f => byFeature.has(f)), 'every add-in window that saves a file is a writer: ' + writing.join(', ') + (writing.filter(f => !byFeature.has(f)).length ? ' MISSING ' + writing.filter(f => !byFeature.has(f)) : ''));

  const names = { 'road-solvarium.xlsm': 'writeback', 'road-gantt.xlsx': 'xlsx', 'road-schedmate.xlsm': 'xlsx', 'road-scenarios.xlsx': 'scenbook', 'road-health.docx': 'docx', 'road-dcma14.pdf': 'pdf',
    'road-health.pptx': 'pptx', 'road-cpm.csv': 'csv', 'road.xer': 'xer', 'road-msp.xml': 'msp', 'road.xml': 'p6xml', 'road.spider.json': 'spj', 'road-OPER.txt': 'spt', 'road.sm': 'sm',
    'road-offline.zip': 'zip', 'road-repro-2026-10-24.json': 'repro', 'S-Curve.xlsx': 'scurve', 'Charter summary.xlsx': 'charter', 'C1-CD-register.xlsx': 'cdreg', 'P1-look-ahead.xlsx': 'lookahead', 'V1-profile.json': 'profile', 'notes.txt': null };
  eq(Object.keys(names).map(x => (writerOf(x) || {}).key || null), Object.values(names), 'file names go to their writer (specific patterns first; -msp.xml before .xml)');

  const now = Date.parse('2026-10-24T12:00:00Z'), day = 86400000;
  const rows = [
    { seq: 1, action: 'export', at: now - 91 * day, user: 'a', subject: 'road.xer', message: 'XER', project: 'P1' },
    { seq: 2, action: 'export', at: now - 3 * day, user: 'a', subject: 'road.xer', message: 'XER', project: 'P1', detail: { bytes: 41 * 1024 } },
    { seq: 3, action: 'export', at: now - 1 * day, user: 'b', subject: 'road-health.pdf', message: 'PDF', project: 'P1', detail: { bytes: 412 * 1024 } },
    { seq: 4, action: 'export', at: now - 2 * day, user: 'b', subject: 'other.xer', message: 'XER', project: 'P2' },
    { seq: 5, action: 'export', at: now - 5 * day, user: 'c', subject: 'S-Curve.xlsx', message: 'XLSX', detail: { bytes: 3.1 * 1048576 } },
    { seq: 6, action: 'import', at: now - 1 * day, user: 'a', subject: 'road.xlsm' },
    { seq: 7, action: 'export', at: now - 6 * day, user: 'a', subject: 'road.xer', message: 'XER', project: 'P1' },
  ];
  const runs = exportRuns(rows, now, { project: 'P1' });
  eq(runs.map(r => r.name), ['road-health.pdf', 'road.xer', 'S-Curve.xlsx', 'road.xer'], 'recent exports: last 90 days, this schedule (rows without a project count), newest first, exports only');
  const last = lastRuns(runs);
  eq([last.get('xer').at, last.get('pdf').user, last.has('csv')], [now - 3 * day, 'b', false], 'last run per writer = its newest file');
  eq([sizeText(41 * 1024), sizeText(412 * 1024), sizeText(3.1 * 1048576), sizeText(null), sizeText(10)], ['41 KB', '412 KB', '3.1 MB', '', '1 KB'], 'sizes as the board writes them');

  // util/download.ts logs through logAudit('export'): the row shape exportRuns reads
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  const log = createAuditLog({ storage, clock: () => now });
  logAudit('export', { project: 'P1', version: 'Update 1', subject: 'road-health.docx', message: 'DOCX', bytes: 2048 }, { log });
  eq(exportRuns(log.list('P1'), now, { project: 'P1' }).map(r => [r.name, r.format, r.bytes, r.writer]), [['road-health.docx', 'DOCX', 2048, 'docx']], 'an audited download reads back as a run of the Word writer');
  ok(/logExport\((?:name|fileName), blob\.size, audit\)/.test(src('util/download.ts')) && /downloadFile\(name, blob/.test(io), 'every save (downloadFile, and app.downloadBlob through it) writes the audit row');
}

console.log('F160 Activity log');
{
  const t0 = Date.parse('2026-10-19T06:00:00Z'), min = 60000;
  const steps = [ // newest first, as app.histRows() gives them; cursor = 2 (the newest step was undone)
    { index: 2, id: 3, label: 'Link after · PNT', kind: 'edit', at: t0 + 30 * min, user: 'E', applied: false },
    { index: 1, id: 2, label: 'Push JKT +5 d', kind: 'edit', at: t0 + 20 * min, user: 'E', applied: true },
    { index: 0, id: 1, label: 'Keep with note', kind: 'edit', at: t0 + 10 * min, user: 'A', applied: true },
  ];
  const audit = [
    { seq: 1, action: 'edit', at: t0 + 20 * min, user: 'E', text: 'Push JKT +5 d', changes: [{ obj: 'JKT', field: 'start', before: 'day 3', after: 'day 8' }, { obj: 'TS', field: 'start', before: 'day 10', after: 'day 15' }] },
    { seq: 2, action: 'edit', at: t0 - 60 * min, user: 'A', text: 'Duration · HUC', changes: [{ obj: 'HUC', field: 'duration', before: '10', after: '12' }] },
    { seq: 3, action: 'export', at: t0 + 40 * min, user: 'E', subject: 'road-health.pdf', message: 'PDF' },
    { seq: 4, action: 'export', at: t0 + 41 * min, user: 'E', subject: 'road-solvarium.xlsm', message: 'XLSM' },
    { seq: 5, action: 'import', at: t0 - 120 * min, user: 'A', subject: 'road.xlsm', message: 'XLSX · 41 activities' },
    { seq: 6, action: 'dcma', at: t0, user: 'A', subject: 'DCMA 14-point' },
    { seq: 7, action: 'undo', at: t0 + 35 * min, user: 'E', text: 'Link after · PNT' },
  ];
  const scenarios = [{ id: 's1', name: 'Monsoon 30%', createdAt: t0 + 25 * min, creator: 'agent', prompt: 'Monsoon 30% on the HLV' }, { id: 's2', name: 'Base', createdAt: t0 + 5 * min, creator: 'user' }];
  const rows = activityRows({ steps, audit, scenarios, me: 'E' });
  eq(rows.map(r => r.kind + ' ' + r.text), [
    'save road-solvarium.xlsm', 'report road-health.pdf', 'edit Undo · Link after · PNT', 'edit Link after · PNT', 'scenario Monsoon 30% on the HLV', 'push Push JKT +5 d',
    'edit Keep with note', 'scenario Base', 'edit Duration · HUC', 'import road.xlsm · XLSX · 41 activities'], 'one trail, newest first: steps, unmatched audit edits, exports, imports, undo, scenarios (dcma rows are not writes)');
  const push = rows.find(r => r.kind === 'push');
  eq([push.before, push.after, push.changes.length, push.undo], ['JKT start: day 3 (+1)', 'JKT start: day 8 (+1)', 2, 1], 'a push carries its field changes (joined by time + label) and its step index');
  eq(rows.filter(r => r.undo != null).map(r => r.text), ['Push JKT +5 d', 'Keep with note'], 'Undo only on applied steps of the live timeline (the undone one and an earlier session\'s edit have none)');
  eq([laterSteps(push, 2), laterSteps(rows.find(r => r.text === 'Keep with note'), 2), laterSteps(rows[0], 2)], [0, 1, 0], 'Undo to here counts the applied steps after it');
  eq(rows.find(r => r.kind === 'scenario').user, 'Solvarium', 'an agent scenario is credited to Solvarium, a user one to the user');
  const c = counts(rows);
  eq([c.kind.get('edit'), c.kind.get('scenario'), c.who.get('E'), c.who.get('A')], [4, 2, 6, 3], 'counts per kind and per user');
  eq(filterRows(rows, { who: 'E', kind: 'edit' }).map(r => r.text), ['Undo · Link after · PNT', 'Link after · PNT'], 'filter by who and kind');
  eq(filterRows(rows, { who: 'nobody' }), [], 'no match = empty (the window says so)');
  ok(rows.every(r => KINDS.includes(r.kind)), 'every kind is one of ' + KINDS.join(', '));
  const csv = logCsv(rows.slice(0, 1)).split('\r\n');
  eq(csv[0], '﻿time,user,kind,event,before,after,artefact', 'CSV header');
  eq(csv[1], new Date(t0 + 41 * min).toISOString() + ',E,save,road-solvarium.xlsm,,,road-solvarium.xlsm', 'CSV row');
}

console.log('windows and strings');
{
  const S = (await import('../src/i18n/ws/xlgrep.json', { with: { type: 'json' } })).default;
  eq(Object.keys(S.id), Object.keys(S.en), 'en and id carry the same keys');
  for (const f of ['F116', 'F159', 'F160']) {
    const p = existsSync(new URL('../src/workspace/windows/' + f + 'Window.tsx', import.meta.url)) ? 'workspace/windows/' + f + 'Window.tsx' : 'workspace/windows/' + f + 'Window.jsx';
    const w = src(p), used = [...new Set([...w.matchAll(/'ws\.xlgrep\.(\w*[a-z0-9])'/g)].map(m => 'ws.xlgrep.' + m[1]))];
    ok(used.every(k => S.en[k]), f + ': every string the window reads exists' + (used.filter(k => !S.en[k]).length ? ' MISSING ' + used.filter(k => !S.en[k]) : ''));
    ok((f !== 'F116' || /props\.cmd/.test(w)) && /props\.inHost/.test(w), f + (f === 'F116' ? ' honours props.cmd,' : '') + ' honours props.inHost');
  }
  const dyn = [...WRITERS.flatMap(w => ['ws.xlgrep.w_' + w.key, 'ws.xlgrep.wd_' + w.key]), ...GROUPS.map(g => 'ws.xlgrep.g_' + g), ...KINDS.map(k => 'ws.xlgrep.k_' + k)];
  ok(dyn.every(k => S.en[k]), 'writer, group and kind labels exist' + (dyn.filter(k => !S.en[k]).length ? ' MISSING ' + dyn.filter(k => !S.en[k]) : ''));
  for (const f of ['F159', 'F160']) { const d = (await import('../src/workspace/features/' + f + '.ts')).default; ok(d.id === f && d.stories.includes('XLG-235'), f + ' descriptor names XLG-235'); }
}

console.log(`\n${n} checks passed`);
