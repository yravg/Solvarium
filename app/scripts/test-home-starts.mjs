// Home tab step 4 (docs/roadmap/home-tab.md; PRD HOM-030, 031, 041, 043, 080; canvas boards HM01, HM06): the pure core
// workspace/logic/homeStarts.js and its strings in every language. Numbers below are hand-computed in the comments.
// Usage: node scripts/test-home-starts.mjs
import * as S from '../src/workspace/logic/homeStarts.js';
import { PRESETS } from '../src/agent/presets.js';
import home from '../src/i18n/ws/home.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));

// ---- starts (HOM-030, HOM-041): six, in the HM01 order; the last three need a schedule
eq(S.STARTS.map(s => s.id), ['import', 'new', 'build', 'health', 'critical', 'summary'], 'six starts in the HM01 order');
eq(S.startList(false).map(s => s.disabled), [false, false, false, true, true, true], 'no schedule: health, critical path and summary are disabled');
eq(S.startList(false).filter(s => s.disabled).map(s => s.reason), ['ws.home.needs_a_schedule', 'ws.home.needs_a_schedule', 'ws.home.needs_a_schedule'], 'each disabled start says why');
eq(S.startList(true).map(s => s.disabled), [false, false, false, false, false, false], 'with a schedule every start is live');
eq(S.startList(true)[0].reason, '', 'a live start has no reason');
eq(S.STARTS.filter(s => s.preset).map(s => s.preset), ['dcma', 'critical', 'summary'], 'health, critical path and summary send the dcma, critical and summary presets');
ok(S.STARTS.filter(s => s.preset).every(s => PRESETS.some(p => p.id === s.preset)), 'every preset a start names exists in agent/presets.js');

// ---- recent rows (HOM-031): most recently edited first; ties by name then id; bad rows dropped
const rows = [
  { id: 1, name: 'Bravo', code: 'B', activities: 30, dataDate: '2024-07-15', updated: '2026-10-01T10:00:00Z' },
  { id: 2, name: 'Alpha', code: 'A', activities: 17, dataDate: '2024-08-01', updated: '2026-10-01T10:00:00Z' },
  { id: 3, name: 'Old', code: 'O', activities: 120, dataDate: '', updated: '2025-01-01T00:00:00Z' },
  { id: 4, name: 'New', code: 'N', activities: null, dataDate: '2026-01-05', updated: '2026-11-01T08:00:00Z', demo: true },
  null, { name: 'no id' },
];
eq(S.recentRows(rows).map(r => r.id), [4, 2, 1, 3], 'newest edit first, a tie (1 and 2) sorts by name: Alpha before Bravo');
eq(S.recentRows(rows, 2).map(r => r.id), [4, 2], 'limit 2 keeps the two newest');
eq(S.recentRows(rows)[0], { id: 4, name: 'New', code: 'N', activities: null, dataDate: '2026-01-05', updated: '2026-11-01T08:00:00Z', demo: true }, 'an unknown activity count stays null; the demo flag rides along');
eq(S.recentRows(rows)[3].dataDate, '', 'no data date stays blank');
eq(S.recentRows('nope'), [], 'bad input: no rows');
eq(S.recentRows([{ id: 9, name: '', code: '', activities: '12', updated: 'x' }])[0], { id: 9, name: '9', code: '', activities: 12, dataDate: '', updated: '', demo: false }, 'blank name falls back to the id; a numeric string count is read; a bad date is blank');

// ---- width (HOM-080): cards 6 slots wide, 3 narrow (the last slot is New from a template); Edited drops first below 1100 px
eq([S.cardSlots(1528), S.cardSlots(1100), S.cardSlots(1099), S.cardSlots(1024)], [6, 6, 3, 3], 'card slots: 6 from 1100 px, 3 below');
eq(S.tableCols(1528), ['name', 'code', 'activities', 'dataDate', 'edited'], 'wide table: name, code, activities, data date, edited');
eq(S.tableCols(1024), ['name', 'code', 'activities', 'dataDate'], '1024 px: Edited is the first column to drop');
eq(S.recentView('table'), 'table', 'a stored Table is kept');
eq([S.recentView('cards'), S.recentView(null), S.recentView('grid')], ['cards', 'cards', 'cards'], 'anything else reads as Cards');

// ---- thumbnail (HOM-031): drawn from the schedule's own dates; no dated bars falls back to the first WBS rows
// four bars, span 0..20: [0,5] -> x 0 w 25; [5,10] -> x 25 w 25; [10,20] -> x 50 w 50; [5,6] -> x 25 w 5. Sorted by start then input order.
const bars = [{ es: 0, ef: 5, crit: true }, { es: 10, ef: 20, crit: true }, { es: 5, ef: 10, crit: false }, { es: 5, ef: 6, crit: false }];
eq(S.thumbOf({ bars }), { kind: 'bars', bars: [{ x: 0, w: 25, crit: true }, { x: 25, w: 25, crit: false }, { x: 25, w: 5, crit: false }, { x: 50, w: 50, crit: true }] }, 'four bars scaled to the span, sorted by start');
// ten bars of one day each at 0..9 (span 0..10), rows 4: picks index floor(i x 9 / 3) = 0, 3, 6, 9
const ten = Array.from({ length: 10 }, (_, i) => ({ es: i, ef: i + 1, crit: false }));
eq(S.thumbOf({ bars: ten }, 4).bars.map(b => b.x), [0, 30, 60, 90], 'more bars than rows: evenly spread picks keep the whole span');
// a milestone (es = ef) keeps a minimum width of 1 so it still shows, pulled in to end at 100: x = 100 - 1 = 99
eq(S.thumbOf({ bars: [{ es: 0, ef: 10, crit: false }, { es: 10, ef: 10, crit: true }] }).bars[1], { x: 99, w: 1, crit: true }, 'a milestone at the end shows as a 1 % tick inside the box');
eq(S.thumbOf({ bars: [{ es: 3, ef: 3 }], wbs: ['Design', 'Build', '', 'Close'] }, 3), { kind: 'wbs', rows: ['Design', 'Build', 'Close'] }, 'no dated bars: the first WBS rows, blanks skipped');
eq(S.thumbOf({}), { kind: 'none' }, 'nothing at all: none');
eq(S.thumbOf({ bars: [{ es: NaN, ef: 4 }, { es: 1, ef: 'x' }] }), { kind: 'none' }, 'unreadable dates are not bars');

// ---- strings (HOM-081): every key the core names exists in English and Indonesian
const keys = [...S.STARTS.map(s => s.label), 'ws.home.needs_a_schedule'];
eq(keys.filter(k => !home.en[k]), [], 'every start key has English text');
eq(keys.filter(k => !home.id[k]), [], 'every start key has Indonesian text');
eq(Object.keys(home.en).filter(k => !home.id[k]), [], 'Indonesian has every English key');
eq(Object.keys(home.id).filter(k => !home.en[k]), [], 'English has every Indonesian key');

if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1); }
console.log('\ntest-home-starts: all checks passed');
