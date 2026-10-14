// What's new tour (F102): the registry is sound. Every one of the 59 mock boards has an entry with at least one step; every step opens a window that exists in the catalog or a known tab;
// every target is a data-testid that appears in the source; ids are unique; search / filter / seen marks / unseen count behave; the whatsnew-add.mjs helper appends a valid entry.
// Usage: node scripts/test-whatsnew.mjs   (npm run test:whatsnew)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import * as W from '../src/workspace/logic/whatsNew.js';
import wn from '../src/i18n/ws/whatsnew.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const s = JSON.stringify(a) === JSON.stringify(b); ok(s, m + (s ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']')); };

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(x => (x.isDirectory() ? walk(path.join(d, x.name)) : /\.(jsx?|mjs)$/.test(x.name) ? [path.join(d, x.name)] : []));
const srcText = walk(path.join(ROOT, 'src')).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const catalog = fs.readFileSync(path.join(ROOT, 'src/workspace/catalog.js'), 'utf8');
const windowIds = new Set([...catalog.matchAll(/"id":\s*"([FU]\d+)"/g)].map(m => m[1]));
const targetOk = (tg) => srcText.includes(`"${tg}"`) || srcText.includes(`'${tg}'`) || srcText.includes(`'${tg}-`); // literal testid, or the prefix of a built one

// the 59 boards of the build-status artifact
const BOARDS = 'L-01 L-02 L-03 L-04 L-05 L-06 L-07 L-08 L-09 L-10 L-11 L-12 L-13 F-01 F-02 F-03 F-04 S-01 S-02 S-03 S-04 S-05 S-06 T-01 T-02 T-03 T-04 T-05 T-06 T-07 T-08 E-01 E-02 E-03 E-04 E-05 E-06 E-07 E-08 I-01 I-02 I-03 I-04 I-05 I-06 I-07 I-08 I-09 G-01 G-02 G-03 G-04 G-05 G-06 A-01 A-02 A-03 A-04 A-05'.split(' ');

console.log('registry');
ok(windowIds.has('F102') && windowIds.has('F19'), 'the catalog was read (' + windowIds.size + ' windows)');
const all = W.allEntries();
eq(BOARDS.length, 59, '59 boards listed');
eq(BOARDS.filter(id => !all.some(x => x.id === id && x.steps.length >= 1)), [], 'every board has an entry with at least one step');
eq(BOARDS.filter(id => { const x = W.findEntry(id); return x && x.status === 'soon'; }), [], 'a built board is New or Improved, never Soon');
ok(all.some(x => x.status === 'soon') && all.some(x => x.status === 'improved') && all.some(x => x.status === 'new'), 'all three statuses are used');
const problems = W.validate(W.RELEASES, { windowIds, targetOk });
eq(problems, [], 'no dead window, tab or target, no duplicate id (' + all.length + ' entries, ' + all.reduce((n, x) => n + x.steps.length, 0) + ' steps)');
ok(W.validate([{ id: 'x', date: '2026-01-01', title: 'T', entries: [{ id: 'A', status: 'new', title: 't', summary: 's', steps: [{ open: 'F9999', text: 'x' }] }, { id: 'A', status: 'bad', title: 't', summary: 's', steps: [{ tab: 'nope', target: 'zzz', text: 'x' }] }] }], { windowIds, targetOk }).length === 5, 'validate catches an unknown window, tab, target, status and a duplicate id');
ok(W.DEMO.key === 'demo-spider-5' && /demo-spider-5/.test(fs.readFileSync(path.join(ROOT, 'src/projects/store.js'), 'utf8')), 'the tour demo is the catalog key demo-spider-5');
ok(W.RELEASES.every(r => r.entries.every(x => x.windowId === (x.steps[0].open || x.steps[0].tab))), 'windowId is the first step\'s window or tab');

console.log('search and filter');
const flat = (rs) => rs.flatMap(r => r.entries.map(x => x.id));
eq(flat(W.filterReleases(W.RELEASES, { status: 'soon' })).every(id => W.findEntry(id).status === 'soon'), true, 'status filter soon keeps only soon entries');
ok(flat(W.filterReleases(W.RELEASES, { q: 'cost-centre' })).includes('L-08'), 'search finds by words in the title');
ok(flat(W.filterReleases(W.RELEASES, { q: 'l-08' })).includes('L-08'), 'search finds by code, case-insensitive');
eq(W.filterReleases(W.RELEASES, { q: 'zzzzqq' }), [], 'no match gives no releases');
eq(flat(W.filterReleases(W.RELEASES, {})).length, all.length, 'no filter keeps everything');

console.log('seen marks');
const mem = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = v; } }; };
const st = mem();
const nAll = W.unseenCount(W.readSeen(st));
eq(nAll, all.filter(x => x.status !== 'soon').length, 'unseen counts New and Improved, not Soon');
W.markSeen(['L-01', 'L-02'], st);
eq(W.unseenCount(W.readSeen(st)), nAll - 2, 'two marked seen: the counter drops by two');
W.markSeen(['L-01', 'SOON-MAIL'], st);
eq(W.unseenCount(W.readSeen(st)), nAll - 2, 'marking twice, or marking a Soon entry, changes nothing');
const bad = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
ok(W.readSeen(bad).size === 0 && W.markSeen(['L-01'], bad) instanceof Set, 'blocked storage never throws');
eq(W.readSeen({ getItem: () => '{not json', setItem() {} }).size, 0, 'a corrupt value reads as nothing seen');

console.log('i18n');
eq(Object.keys(wn.en).sort(), Object.keys(wn.id).sort(), 'English and Indonesian carry the same keys');
const used = new Set([...['onboarding/UpdatesTour.jsx', 'workspace/windows/F102Window.jsx', 'onboarding/TourLaunch.jsx'].map(f => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')).join('\n').matchAll(/(?:ws\.wn\.|\bt\()\s*'?([a-z_0-9]+)'/g)].map(m => 'ws.wn.' + m[1]));
eq([...used].filter(k => !k.endsWith('_') && !(k in wn.en)), [], 'every ws.wn key the code asks for exists');
for (const k of ['c_new', 'c_improved', 'c_soon', 'f_all', 'f_new', 'f_improved', 'f_soon']) ok('ws.wn.' + k in wn.en, 'chip and filter string ' + k);

console.log('whatsnew-add.mjs');
const logic = path.join(ROOT, 'src/workspace/logic'), tmp = path.join(logic, 'whatsNew.addtest.js');
try {
  fs.copyFileSync(path.join(logic, 'whatsNew.js'), tmp);
  const run = (...a) => execFileSync(process.execPath, [path.join(ROOT, 'scripts/whatsnew-add.mjs'), '--file', tmp, ...a], { encoding: 'utf8', stdio: 'pipe' });
  run('--release', 'w7', '--id', 'X-01', '--status', 'new', '--title', 'It\'s a test', '--summary', 'Recorded by the helper.', '--step', 'F19|f19-cpm-dir|Point here.|{"page":"cpm"}', '--step', 'tab:gantt||Then the Gantt.', '--gap', 'nothing');
  run('--release-new', 'w8|2026-10-20|Wave 8', '--id', 'X-02', '--status', 'soon', '--title', 'Next', '--summary', 'Later.', '--step', 'F07|f07-legend|Legend.');
  const M = await import(pathToFileURL(tmp).href);
  const x = M.findEntry('X-01'), y = M.findEntry('X-02');
  ok(x && x.title === 'It\'s a test' && x.steps.length === 2 && x.steps[0].props.page === 'cpm' && x.steps[1].tab === 'gantt' && x.gap === 'nothing' && x.release === 'w7', 'the helper appends an entry to an existing release');
  ok(y && y.release === 'w8' && M.RELEASES[0].id === 'w8', 'the helper starts a new release at the top');
  eq(M.validate(M.RELEASES, { windowIds, targetOk }), [], 'the file stays valid after both appends');
  let dup = false; try { run('--release', 'w7', '--id', 'X-01', '--status', 'new', '--title', 't', '--summary', 's', '--step', 'F19||t'); } catch { dup = true; }
  ok(dup, 'a duplicate id is refused');
  let badStep = false; try { run('--release', 'w7', '--id', 'X-03', '--status', 'new', '--title', 't', '--summary', 's', '--step', 'F19||t|{bad'); } catch { badStep = true; }
  ok(badStep, 'a step with broken props JSON is refused');
} finally { try { fs.unlinkSync(tmp); } catch { /* not created */ } }

console.log(fails ? '\n' + fails + ' FAILED, ' + passes + ' passed' : '\nall ' + passes + ' checks passed');
process.exit(fails ? 1 : 0);
