// XLG-231 / 232 Solvarium for Excel add-in host (F144): the ribbon registry (src/workspace/xlhost/ribbon.js) covers every board 2-76 of the
// design canvas, every command names a feature that exists or is reserved for an open card, every label has English and Indonesian strings,
// and the pure host logic (command search, what a click opens, the status line, the card of a missing feature). No DOM.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { TABS, ADDIN_TABS, MODES, COMMANDS, commandById, menuItem, boardsOf, keyOf } from '../src/workspace/xlhost/ribbon.ts';
import { searchCommands, clickOf, statusOf, cardOf } from '../src/workspace/xlhost/host.ts';
import xlhost from '../src/i18n/ws/xlhost.ts';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const src = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'workspace');
const has = (f) => existsSync(join(src, 'features', f + '.js')) || existsSync(join(src, 'features', f + '.ts'));
const live = COMMANDS.filter(c => c.feature);
const all = live.flatMap(c => [c, ...(c.menu || []).map(m => menuItem(c, m))]);

// --- the registry
ok(ADDIN_TABS.map(x => x.id).join() === 'sol,field,contract', 'three add-in tabs: Solvarium, Solvarium Field, Solvarium Contract');
const boards = new Set(all.flatMap(c => [c.board]).filter(b => b != null));
const lost = []; for (let b = 2; b <= 76; b++) if (!boards.has(b)) lost.push(b);
ok(!lost.length, 'every canvas board 2-76 has a ribbon command' + (lost.length ? ' (missing ' + lost.join(', ') + ')' : ''));
ok(live.every(c => MODES.includes(c.mode)), 'every command opens as pane, dialog or sheet');
ok(live.every(c => typeof c.cmd === 'string' && c.cmd && /^F\d{3}$/.test(c.feature)), 'every command names a feature and a view');
ok(live.every(c => /^M[\d\sMLHVCSQTAZmlhvcsqtaz.,-]+$/.test(c.icon)), 'every icon is one SVG path');
ok(COMMANDS.filter(c => c.native).every(c => !c.feature), 'native Excel commands stay inert');
ok(COMMANDS.filter(c => c.extends).every(c => c.feature && !TABS.find(x => x.id === c.tab).addin), 'extended native commands sit on Excel tabs and open a feature');
const keys = all.map(c => keyOf(c.tab, c.id));
ok(new Set(keys).size === keys.length, 'command keys are unique (' + keys.length + ')');
ok(commandById('sol', 'push').feature === 'F114' && commandById('sol', 'nope') === null, 'commandById finds and misses');
ok(boardsOf(commandById('sol', 'writeback')).join() === '5,5,5,8', 'boardsOf lists the command and its menu boards');
for (const f of ['F114', 'F115', 'F116', 'F117']) ok(all.some(c => c.feature === f && c.tab === 'sol'), f + ' is reached from the Solvarium tab');
const missing = [...new Set(all.map(c => c.feature))].filter(f => !has(f));
ok(missing.every(f => cardOf(f) !== 'XLG-231'), 'a feature not on disk is reserved for an open card' + (missing.length ? ' (not built: ' + missing.join(', ') + ')' : ''));
ok(has('F144'), 'F144 descriptor exists');

// --- strings
const need = [...keys, ...TABS.map(x => 'ws.xlh.t_' + x.id), ...TABS.flatMap(x => x.groups.map(g => 'ws.xlh.g_' + x.id + '_' + g.id))];
ok(need.every(k => xlhost.en[k] && xlhost.id[k]), 'every tab, group and command label has en and id strings');
ok(Object.keys(xlhost.en).every(k => xlhost.id[k] != null), 'en and id tables have the same keys');
const win = readFileSync(join(src, 'windows', 'F144Window.tsx'), 'utf8');
const used = [...win.matchAll(/'(ws\.xlh\.[a-z_0-9]*[a-z0-9])'/g)].map(m => m[1]);
const gone = used.filter(k => !xlhost.en[k]);
ok(!gone.length, 'every ws.xlh key the window uses is defined' + (gone.length ? ' (missing ' + gone.join(', ') + ')' : ''));

// --- host logic
const t = (k) => xlhost.en[k] || k;
const hit = searchCommands('write back', t);
ok(hit.length && hit[0].feature === 'F146', 'search "write back" finds the write-back command');
ok(searchCommands('save workbook', t).some(c => c.cmd === 'save'), 'search finds a drop-down item');
ok(searchCommands('', t).length === 0 && searchCommands('zzzz', t).length === 0, 'empty and unknown queries find nothing');
ok(!searchCommands('paste', t).length, 'search leaves inert native commands out');
ok(searchCommands('dsv', t).length <= 12, 'search caps at 12 hits');
ok(clickOf(commandById('home', 'paste')).kind === 'none', 'a native command does nothing');
const dd = clickOf(commandById('sol', 'sequence'));
ok(dd.kind === 'menu' && dd.items.map(x => x.cmd).join() === 'rules,resolve' && dd.items[1].board === 4, 'a drop-down lists its items with their views and boards');
ok(clickOf(commandById('sol', 'writeback')).items.find(x => x.cmd === 'asWritten').feature === 'F115', 'a menu item can open another feature');
ok(clickOf(commandById('sol', 'push')).kind === 'open', 'a plain command opens its feature');
ok(statusOf({ linked: false }).key === 'ws.xlh.st_none', 'status: no workbook');
ok(statusOf({ linked: true, solved: false }).tone === 'warn', 'status: does not solve');
const mv = statusOf({ linked: true, solved: true, moved: 3 });
ok(mv.key === 'ws.xlh.st_moved' && mv.n === 3, 'status: bars moved');
ok(statusOf({ linked: true, solved: true, moved: 1 }).key === 'ws.xlh.st_moved_one', 'status: one bar moved reads singular');
ok(statusOf({ linked: true, solved: true, moved: 0 }).tone === 'ok', 'status: in sync');
ok(cardOf('F147') === 'XLG-233' && cardOf('F155') === 'XLG-234' && cardOf('F160') === 'XLG-235' && cardOf('F138') === 'XLG-236', 'cardOf follows the id plan');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exitCode = 1;
