// FEAT-25 look-ahead: the 2-4 week window from the data date (analysis/lookahead/lookahead.js), the F24 saved filter, the Excel sheet, the chat
// wording (EN + ID) and the agent handler (agent/lookaheadChat.js). Usage: npm run test:lookahead
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import * as L from '../src/analysis/lookahead/lookahead.js';
import { evalFilter, describe } from '../src/workspace/logic/filterBuilder.js';
import { writeXlsx } from '../src/analysis/quality/xlsx.js';
import { lookaheadReply } from '../src/agent/lookaheadChat.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

// a hand-built network: A 0-5, B 5-15, C 15-25, D 25-40, M milestone at 40, X complete; resource HLV on B and D
const P = { name: 'T', dataDate: 3, resources: [{ id: 'HLV', name: 'Heavy lift vessel', cap: 1 }, { id: 'DSV', name: 'Dive vessel', cap: 1 }], calendars: {},
  activities: [
    { id: 'A', name: 'Mob', dur: 5, preds: [], req: {}, wbs: 'Mob' },
    { id: 'B', name: 'Lift jacket', dur: 10, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: { HLV: 1 }, wbs: 'Install', cstr: { type: 'SNET', day: 5 } },
    { id: 'C', name: 'Pile', dur: 10, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: { DSV: 2 }, wbs: 'Install' },
    { id: 'D', name: 'Lift topsides', dur: 15, preds: [{ id: 'C', type: 'FS', lag: 0 }], req: { HLV: 1 }, wbs: 'Install' },
    { id: 'M', name: 'Sail away', dur: 0, preds: [{ id: 'D', type: 'FS', lag: 0 }], req: {}, wbs: 'Mob' },
    { id: 'X', name: 'Survey', dur: 2, preds: [], req: {}, wbs: 'Mob', status: 'Complete' },
  ] };
const S = { S: { A: 0, B: 5, C: 15, D: 25, M: 40, X: 0 }, F: { A: 5, B: 15, C: 25, D: 40, M: 40, X: 2 }, critical: new Set(['A', 'B', 'C', 'D', 'M']), TF: { A: 0, B: 0, C: 0, D: 0, M: 0, X: 30 } };

const w2 = L.lookahead(P, S, { weeks: 2, startISO: '2024-07-15' });
eq([w2.from, w2.to], [3, 17], 'window = data date + 2 weeks (14 calendar days on the grid)');
eq(w2.rows.map(r => r.id), ['A', 'B', 'C'], 'A runs over the data date, B runs inside, C starts inside; D starts after; X is complete');
eq(w2.fromIso + ' ' + w2.toIso, '2024-07-18 2024-07-31', 'window dates');
const b = w2.rows.find(r => r.id === 'B');
eq([b.start, b.finish, b.resources, b.constraint, b.critical, b.float], ['2024-07-20', '2024-07-29', 'HLV', 'Start on or after 2024-07-20', true, 0], 'row carries dates, resources, constraint, critical, float');
eq(w2.rows.find(r => r.id === 'C').resources, 'DSV x2', 'units shown when not 1');
eq(L.lookahead(P, S, { weeks: 4, startISO: '2024-07-15' }).rows.map(r => r.id), ['A', 'B', 'C', 'D'], '4 weeks reaches D (starts day 25 < 31)');
eq(L.lookahead(P, S, { weeks: 4, resource: 'HLV' }).rows.map(r => r.id), ['B', 'D'], 'narrowed to a resource by id');
eq(L.lookahead(P, S, { weeks: 4, resource: 'heavy lift vessel' }).rows.map(r => r.id), ['B', 'D'], 'or by name');
eq(L.lookahead(P, S, { weeks: 6, from: 38 }).rows.map(r => r.id), ['D', 'M'], 'a milestone inside the window is listed');

// chat wording, EN + ID
eq(L.parseLookahead('3-week lookahead for HLV'), { weeks: 3, resource: 'HLV' }, 'EN with resource');
eq(L.parseLookahead('look-ahead 3 minggu'), { weeks: 3, resource: '' }, 'ID');
eq(L.parseLookahead('lookahead 2 minggu untuk DSV'), { weeks: 2, resource: 'DSV' }, 'ID with resource');
eq(L.parseLookahead('show the look ahead for the next 4 weeks'), { weeks: 4, resource: '' }, 'for the next ... is not a resource');
eq(L.parseLookahead('Show me Piling activities for next month'), null, 'other wording is not a look-ahead');

// F24 saved filter: def.lookahead uses the CPM on screen and the project's data date
const cpm = { ES: S.S, EF: S.F, TF: S.TF, critical: S.critical }; // the CPM the screens show (hand-made: this network has no calendars)
const f = evalFilter(P, { lookahead: { weeks: 2 } }, { cpm });
eq([...f.ids].sort(), ['A', 'B', 'C'], 'F24 look-ahead filter keeps the window rows');
ok(f.active && f.chips.some(c => c.id === 'lookahead'), 'with its chip');
ok(/2-week look-ahead/.test(describe({ lookahead: { weeks: 2 } })), 'described in the saved list');

// Excel sheet
const wb = writeXlsx([L.lookaheadSheet(w2, 'T')]), files = unzipSync(wb instanceof Uint8Array ? wb : new Uint8Array(wb));
const xml = Object.entries(files).filter(([k]) => /sharedStrings|sheet1/.test(k)).map(([, v]) => strFromU8(v)).join('');
ok(xml.includes('2-week look-ahead') && xml.includes('Lift jacket') && xml.includes('Activity ID'), 'the sheet holds the title, the header and the rows');
ok(/\| Activity ID \| Activity \| Start/.test(L.lookaheadMarkdown(w2)) && L.lookaheadMarkdown(w2).includes('Lift jacket'), 'chat table');

// agent handler: no match -> null, match -> a reply with the table
const app = { project: P, state: { startDate: '2024-07-15' }, baseline: S, leveled: null };
eq(lookaheadReply(app, 'When does B finish?'), null, 'other questions fall through');
const r = lookaheadReply(app, '3-week lookahead for HLV');
ok(r && r.role === 'agent' && r.text.includes('3-week look-ahead') && r.text.includes('Lift jacket') && !r.text.includes('| C |'), 'the reply lists the HLV rows of the window');
ok(r.matches.includes('B'), 'and selects them for the Gantt');

// wiring
const f24 = src('workspace/windows/F24Window.jsx');
ok(f24.includes('data-testid="f24-lookahead"') && f24.includes('data-testid="f24-lookahead-xlsx"'), 'F24 has the look-ahead select and the Excel export');
console.log('lookahead: ' + n + ' checks passed');
