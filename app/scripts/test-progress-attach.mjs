// FEAT-12: a progress return attached in the chat (.xlsx / .csv) -> the chat progress preview (parseProgress -> statusUpdate), nothing committed.
// Usage: npm run test:progress-attach
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as L from '../src/agent/analysisLive.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { returnTemplateCsv } from '../src/analysis/reports/portfolio.js';
import { buildImportTemplate } from '../src/io/importTemplates.js';
import { progressFromAttachment, progressFromGrid, cellDate } from '../src/agent/progressAttach.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const u8 = (x) => new Uint8Array(x instanceof ArrayBuffer ? x : x.buffer ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x);
const p = E.datasets.construction(), cpm = E.solveCPM(p), START = '2024-07-01';
const env = { schedule: scheduleApi({ E, project: p }), project: p, meta: { name: 'Tower', rev: 'rev 01', dataDate: '01/07/2024', startDate: START } };
const flat = (a) => a.text.map(x => (typeof x === 'string' ? x : x.b || '')).join('');
const work = p.activities.filter(a => a.status !== 'Complete' && a.dur > 0), a1 = work[0], a2 = work[1];
const dd = (t) => { const d = new Date(Date.UTC(2024, 6, 1 + t)); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(); };
const serial = (t) => Math.round(Date.UTC(2024, 6, 1 + t) / 86400000) + 25569;

// cells
ok(cellDate(serial(0)) === '01/07/2024' && cellDate('2024-07-05') === '05/07/2024' && cellDate('5/7/2024') === '5/7/2024' && cellDate('soon') === '' && cellDate(42) === '', 'dates: Excel serial, ISO and dd/mm/yyyy; text and small numbers are not dates');

// a contractor's own sheet: Activity ID, % Complete, Actual Start (serial), Actual Finish; status date in a cell
const S0 = cpm.ES[a1.id], S1 = cpm.ES[a2.id];
const own = writeXlsx([{ name: 'Weekly', rows: [['Contractor weekly return'], ['Status date', dd(S1 + 2)], [],
  ['Activity ID', 'Description', '% Complete', 'Actual Start', 'Actual Finish'],
  [a1.id, a1.name, 100, serial(S0), dd(S0 + a1.dur - 1)],
  [a2.id, a2.name, '40%', serial(S1), ''],
  [work[2].id, work[2].name, '', '', ''],
  ['ZZ9', 'Not in the plan', 10, '', '']] }]);
const r = progressFromAttachment(u8(own), 'weekly.xlsx');
ok(r.ok && r.sheet === 'Weekly' && r.rows.length === 3 && r.statusDate === dd(S1 + 2), 'the progress table is found under a title; the empty row is left out; the status date cell is read', JSON.stringify(r).slice(0, 300));
ok(r.rows[0].pct === 100 && r.rows[0].start === dd(S0) && r.rows[0].finish === dd(S0 + a1.dur - 1) && r.rows[1].pct === 40 && !('finish' in r.rows[1]), 'serial and text dates both become dd/mm/yyyy; 40% reads as 40');
ok(/^Record progress as of /.test(r.request), 'the request uses the chat progress wording');
const prev = L.progressAnswer(r.request, env), txt = flat(prev);
ok(prev.state !== 'unavailable' && /2 changes|changes on 2 activities/.test(txt) && /Refused: ZZ9/.test(txt) && /Preview only: nothing is changed/.test(txt) && !prev.commit, 'the preview is the chat progress preview: changes on the two known activities, ZZ9 refused, nothing committed', txt.slice(0, 400));
const one = L.parseProgress(r.request, p, START);
ok(one.rows.find(x => x.id === a1.id).actFinish === S0 + a1.dur && one.statusDay === S1 + 2, 'the finish date is exclusive in the update and the status date is the sheet date');
ok(L.progressAnswer(r.request.replace(/^Record progress/, 'Commit progress'), env).commit, 'commit progress with the same rows is what applies it (one step, via progressLive)');

// the F58 progress-return template (Activity ID, Proposed %, # round tag)
const tag = { projectCode: 'TWR', round: '2024-07-20' };
const csv = returnTemplateCsv(p, tag).split('\n').map(l => (l.startsWith(a1.id + ',') ? l.replace(/,,$/, ',60,Civils') : l)).join('\n');
const rc = progressFromAttachment(new TextEncoder().encode(csv), 'civils.csv');
ok(rc.ok && rc.rows.length === 1 && rc.rows[0].id === a1.id && rc.rows[0].pct === 60 && rc.statusDate === '20/07/2024', 'CSV template return: Proposed % is the progress (Current % is ignored), the round tag is the status date', JSON.stringify(rc).slice(0, 300));
const tpl = buildImportTemplate('progress', { project: p, ...tag });
const tb = tpl && (tpl.buf || tpl.bytes || tpl);
const rt = progressFromAttachment(u8(tb), 'template.xlsx');
ok(!rt.ok && /reports no progress/.test(rt.reason), 'the blank template (no Proposed %) is not an update', rt.reason);

// what stays on the import path
const sched = writeXlsx([{ name: 'Plan', rows: [['Activity ID', 'Activity Name', 'Original Duration', 'Start', 'Finish', '% Complete'], ['A1', 'x', 5, '01/07/2024', '05/07/2024', 0]] }]);
ok(!progressFromAttachment(u8(sched), 'plan.xlsx').ok, 'a schedule sheet (duration column) keeps the import path');
ok(!progressFromAttachment(new Uint8Array([1, 2]), 'x.xer').ok && !progressFromAttachment(new Uint8Array([0x50, 0x4B, 3, 4]), 'bad.xlsx').ok, 'an XER and a broken workbook are not read as returns');
ok(!progressFromGrid([['Name', 'Owner'], ['x', 'y']]).ok, 'no id + progress column: no return');

// the hook point and the strings of the module
const src = readFileSync(new URL('../src/agent/progressAttach.js', import.meta.url), 'utf8');
ok(src.includes('Hook point (coordinator)') && src.includes('onAgAttach'), 'the hook into the chat paperclip is written down');
ok(!readFileSync(new URL('../src/engine/engine.js', import.meta.url), 'utf8').includes('progressAttach'), 'engine untouched');
console.log('progress-attach: ' + n + ' checks passed');
