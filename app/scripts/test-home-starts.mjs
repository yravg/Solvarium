// Home tab step 4 (docs/roadmap/home-tab.md; PRD HOM-030, 031, 041, 043, 080; canvas boards HM01, HM06): the pure core
// workspace/logic/homeStarts.js and its strings in every language. Numbers below are hand-computed in the comments.
// Usage: node scripts/test-home-starts.mjs
import * as S from '../src/workspace/logic/homeStarts.js';
import { PRESETS } from '../src/agent/presets.js';
import home from '../src/i18n/ws/home.json' with { type: 'json' };
import { CATALOG } from '../src/projects/store.js';
import { demoFirst } from '../src/projects/demo.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));

// ---- starts (HOM-030, HOM-041): seven, in the HM01 order plus New schedule; the last three need a schedule
eq(S.STARTS.map(s => s.id), ['import', 'new', 'schedule', 'build', 'health', 'critical', 'summary'], 'seven starts: the HM01 order with New schedule after New project');
eq(S.startList(false).map(s => s.disabled), [false, false, false, false, true, true, true], 'no schedule: health, critical path and summary are disabled');
eq(S.startList(false).filter(s => s.disabled).map(s => s.reason), ['ws.home.needs_a_schedule', 'ws.home.needs_a_schedule', 'ws.home.needs_a_schedule'], 'each disabled start says why');
eq(S.startList(true).map(s => s.disabled), [false, false, false, false, false, false, false], 'with a schedule every start is live');
eq(S.startList(true)[0].reason, '', 'a live start has no reason');
eq(S.startList(false).filter(s => s.disabled).map(s => s.fix), ['ws.home.open_demo', 'ws.home.open_demo', 'ws.home.open_demo'], 'aside 2026-12-13: each disabled start offers Open a demo');
eq(S.startList(true).map(s => s.fix).join(''), '', 'a live start offers no fix');
ok(Object.values(home).every(t => t['ws.home.open_demo']), 'Open a demo has a string in every language');
eq(S.STARTS.filter(s => s.preset).map(s => s.preset), ['dcma', 'critical', 'summary'], 'health, critical path and summary send the dcma, critical and summary presets');
ok(S.STARTS.filter(s => s.preset).every(s => PRESETS.some(p => p.id === s.preset)), 'every preset a start names exists in agent/presets.js');

// ---- recent rows (HOM-031): most recently edited first; ties by name then id; bad rows dropped
const rows = [
  { id: 1, name: 'Bravo', code: 'B', activities: 30, dataDate: '2024-07-15', updated: '2026-10-01T10:00:00Z' },
  { id: 2, name: 'Alpha', code: 'A', activities: 17, dataDate: '2024-08-01', updated: '2026-10-01T10:00:00Z' },
  { id: 3, name: 'Old', code: 'O', activities: 120, dataDate: '', updated: '2025-01-01T00:00:00Z' },
  { id: 4, name: 'New', code: 'N', kind: 'demo', activities: null, dataDate: '2026-01-05', updated: '2026-11-01T08:00:00Z' },
  null, { name: 'no id' },
];
eq(S.recentRows(rows).map(r => r.id), [4, 2, 1, 3], 'newest edit first, a tie (1 and 2) sorts by name: Alpha before Bravo');
eq(S.recentRows(rows, 2).map(r => r.id), [4, 2], 'limit 2 keeps the two newest');
eq(S.recentRows(rows)[0], { id: 4, name: 'New', code: 'N', activities: null, dataDate: '2026-01-05', updated: '2026-11-01T08:00:00Z', demo: true, catalog: null }, 'an unknown activity count stays null; a demo copy (kind demo) is tagged Demo');
eq(S.recentRows(rows)[3].dataDate, '', 'no data date stays blank');
eq(S.recentRows('nope'), [], 'bad input: no rows');
eq(S.recentRows([{ id: 9, name: '', code: '', activities: '12', updated: 'x' }])[0], { id: 9, name: '9', code: '', activities: 12, dataDate: '', updated: '', demo: false, catalog: null }, 'blank name falls back to the id; a numeric string count is read; a bad date is blank');

// ---- demo fill and the Demo tag (HOM-031): fewer schedules than slots, the demo gallery fills the rest, each tagged Demo
// The tag is the Projects rule (store.js isDemoGalleryProject): kind demo, a TUT / DEMO- code, or a tutorial name. A copy of a demo
// already in the store keeps its row and its tag, and its catalogue entry does not fill a second slot. Benchmark-only demos never fill.
const G = [
  { key: 'demo-spider-5', code: 'SP-ROAD-5', name: 'Road 5' }, { key: 'demo-riv', code: 'DEMO-RIV', name: 'Riverside' },
  { key: 'demo-j30', code: 'DEMO-J30', name: 'j30', scope: 'benchmark' }, { key: 'sample-offshore', code: 'SMP-OFF', name: 'Offshore' },
];
const fill = (k, name, code) => ({ id: 'demo:' + k, name, code, activities: null, dataDate: '', updated: '', demo: true, catalog: k });
eq(S.recentRows([], 3, G), [fill('demo-spider-5', 'Road 5', 'SP-ROAD-5'), fill('demo-riv', 'Riverside', 'DEMO-RIV'), fill('sample-offshore', 'Offshore', 'SMP-OFF')],
  'empty store, 3 slots: the gallery in its order, the benchmark j30 skipped');
const clone = { id: 7, name: 'Road 5', code: 'SP-ROAD-5', kind: 'demo', activities: 120, dataDate: '2024-07-15', updated: '2026-10-30T09:00:00Z' };
eq(S.recentRows([clone], 3, G).map(r => [r.id, r.demo]), [[7, true], ['demo:demo-riv', true], ['demo:sample-offshore', true]], 'a demo copy in the store keeps its row, tagged Demo; its catalogue entry does not fill again');
eq(S.recentRows([{ ...clone, code: 'SP-ROAD-5-3' }], 2, G).map(r => r.id), [7, 'demo:demo-riv'], 'a numbered copy (SP-ROAD-5-3) is the same demo');
const own = { id: 8, name: 'Road 5 copy', code: 'SP-ROAD-5-2', kind: 'my', updated: '2026-10-30T09:00:00Z' };
eq(S.recentRows([own], 3, G).map(r => [r.id, r.demo]), [[8, false], ['demo:demo-spider-5', true], ['demo:demo-riv', true]], 'a user\'s own duplicate (kind my) is no demo and does not hide the demo');
eq(S.recentRows([{ id: 5, name: 'Riverside copy', code: 'DEMO-RIV-2', kind: 'my' }, { id: 6, name: 'Tour', code: 'TUT-ROAD5', kind: 'demo' }], 4, G).map(r => [r.id, r.demo]),
  [[5, true], [6, true], ['demo:demo-spider-5', true], ['demo:sample-offshore', true]], 'DEMO- and TUT codes are tagged Demo as on Projects; the DEMO-RIV copy holds the Riverside slot');
eq(S.recentRows(rows, 4, G).map(r => r.id), [4, 2, 1, 3], 'a full list: nothing fills');
eq(S.recentRows([], 0, G), [], 'no slots: nothing');
eq(S.recentRows([], 3, 'x').length, 0, 'bad gallery: no fill');
// the real gallery (store.js CATALOG, demos shelf, chosen demo first as demo.js demoFirst orders it for the default Spider choice):
// SP-ROAD-5 first, then Riverside; j30, j120, PlanLab and road #1 to #4 are benchmark only; then the offshore, refinery and highway samples
const gallery = demoFirst(CATALOG.filter(c => c.shelf === 'demos'), 'spider');
eq(S.recentRows([], 5, gallery).map(r => r.id), ['demo:demo-spider-5', 'demo:demo-riv', 'demo:demo-meupredio', 'demo:sample-offshore', 'demo:sample-refinery'], 'five slots on an empty store: the real gallery fills them');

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

// ---- a recommended demo (owner decision 2026-11-02, HOM-043): one demo card marked, chosen from local usage, deterministic
// the five demo cards an empty store shows on a wide window (demoFirst order, benchmark demos skipped)
const shown = ['demo-spider-5', 'demo-riv', 'sample-offshore', 'sample-refinery', 'sample-road'];
const R = (usage, demos = shown) => { const r = S.recommendDemo(usage, demos); return r && [r.key, r.area, r.reason]; };
eq(R({}), ['demo-spider-5', 'default', 'ws.home.rec_why_default'], 'no usage: the first demo card, the one the Projects page picks first');
eq(R(null), ['demo-spider-5', 'default', 'ws.home.rec_why_default'], 'no usage object: same');
// resources: tabs gantt + timecost (2) and screen F17 (1) = 3; risk 0; spider 0
eq(R({ tabs: ['gantt', 'timecost'], screens: ['F17'] }), ['demo-riv', 'resources', 'ws.home.rec_why_resources'], 'Gantt and resource use: Riverside (6 crews, crash costs)');
// risk: tab risk (1) + F66 + F98 (2) = 3; resources: gantt (1)
eq(R({ tabs: ['risk', 'gantt'], screens: ['F66', 'F98'] }), ['sample-offshore', 'risk', 'ws.home.rec_why_risk'], 'risk and Monte Carlo use: the offshore campaign, opened with its risk register');
// spider: tab drag (1) + F06 + F13 (2) = 3; resources: F17 (1)
eq(R({ tabs: ['drag'], screens: ['F06', 'F13', 'F17'] }), ['demo-spider-5', 'spider', 'ws.home.rec_why_spider'], 'Spider use (drag, float, Spider tables): the Spider road demo');
// favourites count too: tab:risk (1) + F43 (1) = 2 risk; resources: tab:gantt (1)
eq(R({ favs: ['tab:risk', 'F43', 'tab:gantt'] }), ['sample-offshore', 'risk', 'ws.home.rec_why_risk'], 'favourites count as usage');
// a tie (resources 1, risk 1): the fixed order resources, risk, spider decides
eq(R({ tabs: ['gantt', 'risk'] }), ['demo-riv', 'resources', 'ws.home.rec_why_resources'], 'a tie goes to the first area of the fixed order (resources)');
// a repeated screen counts each time: F66 twice (2) beats gantt once (1)
eq(R({ tabs: ['gantt'], screens: ['F66', 'F66'] }), ['sample-offshore', 'risk', 'ws.home.rec_why_risk'], 'each opening counts');
eq(R({ tabs: ['reports', 'x'], screens: ['F47', 7, null] }), ['demo-spider-5', 'default', 'ws.home.rec_why_default'], 'screens of no area and junk entries: the default');
// risk prefers offshore, then Riverside: with offshore not on show (1024 px: two demo cards) Riverside
eq(R({ tabs: ['risk'] }, ['demo-spider-5', 'demo-riv']), ['demo-riv', 'risk', 'ws.home.rec_why_risk'], 'the preferred demo not on show: the next one of the area');
eq(R({ tabs: ['gantt'] }, ['demo-spider-5']), ['demo-spider-5', 'default', 'ws.home.rec_why_default'], 'no demo of the area on show: the default card, with the default reason');
eq(S.recommendDemo({ tabs: ['gantt'] }, []), null, 'no demo cards: no recommendation');
eq(S.recommendDemo({ tabs: ['gantt'] }, null), null, 'no list: no recommendation');
eq(Object.keys(S.REC_AREAS), ['resources', 'risk', 'spider'], 'three areas, in the tie-break order');
eq(Object.values(S.REC_AREAS).flatMap(a => a.demos).filter(k => !CATALOG.some(c => c.key === k && c.shelf === 'demos' && c.scope !== 'benchmark')), [], 'every recommended demo is a real gallery demo that fills Recent');

// ---- strings (HOM-081): every key the core names exists in English and Indonesian
const keys = [...S.STARTS.map(s => s.label), 'ws.home.needs_a_schedule', 'ws.home.rec_tag', ...['default', ...Object.keys(S.REC_AREAS)].map(a => 'ws.home.rec_why_' + a)];
eq(keys.filter(k => !home.en[k]), [], 'every start key has English text');
eq(keys.filter(k => !home.id[k]), [], 'every start key has Indonesian text');
eq(Object.keys(home.en).filter(k => !home.id[k]), [], 'Indonesian has every English key');
eq(Object.keys(home.id).filter(k => !home.en[k]), [], 'English has every Indonesian key');

if (fails) { console.log(`\n${fails} check(s) FAILED`); process.exit(1); }
console.log('\ntest-home-starts: all checks passed');
