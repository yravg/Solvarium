// Favourites of the left panel and Quick favourites templates: every template points at something real, the edits keep each template apart, and the Quick choice
// leaves a user's own pins alone. Pure: no browser. The browser side is scripts/test-favs-ui.mjs (UI_URL).
import { readFileSync, readdirSync } from 'node:fs';
import * as F from '../src/workspace/logic/favs.ts';

let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) bad++; };
const ids = new Set(readdirSync(new URL('../src/workspace/features/', import.meta.url)).map(f => f.replace(/\.(js|ts)$/, '')));
const TABS = ['projects', 'dash', 'gantt', 'data', 'risk', 'timecost', 'reports'];

ok(F.LEFT_TEMPLATES.length >= 20, 'at least 20 templates (' + F.LEFT_TEMPLATES.length + ')');
ok(F.SPIDER_STRIP.length === 20 && F.SPIDER_STRIP.every(k => F.resolveItem(k)), 'the Spider strip is 20 launchers that all resolve');
const missing = F.LEFT_TEMPLATES.flatMap(t => t.items.filter(k => { const r = F.resolveItem(k); return !r || (r.type === 'win' && !ids.has(r.id)); }).map(k => t.id + ':' + k));
ok(!missing.length, 'every template item is a real launcher or feature ' + missing.join(' '));
const tiSrc = readFileSync(new URL('../src/workspace/shell/treeIcons.tsx', import.meta.url), 'utf8');
const tiBlock = tiSrc.slice(tiSrc.indexOf('const ICONS'), tiSrc.indexOf('export function TI'));
const tiNames = new Set([
  ...[...tiBlock.matchAll(/\b([a-z][a-z0-9_]*)\s*:/g)].map(m => m[1]),
  ...[...tiBlock.matchAll(/[{,]\s*([a-z][a-z0-9_]*)\s*[,}]/g)].map(m => m[1]), // shorthand keys (undo, lock)
]);
const noIcon = [...new Set(F.LEFT_TEMPLATES.flatMap(t => t.items).concat(F.SPIDER_STRIP))].filter(k => {
  const r = F.resolveItem(k); return !r || !r.icon || !tiNames.has(r.icon);
});
ok(!noIcon.length, 'every favourite item has a coloured tree icon ' + noIcon.join(' '));
const quality = F.itemsOf(F.readFavs({ getItem: () => null }), 'quality', TABS).map(k => F.resolveItem(k).icon);
ok(new Set(quality).size === quality.length && quality.every(Boolean), 'quality template icons are distinct');
ok(F.LEFT_TEMPLATES.every(t => t.id === 'all' || (t.items.length > 0 && t.items.length <= 20)), 'templates stay short: at most 20 items');
const src = readFileSync(new URL('../src/i18n/ws/favs.json', import.meta.url), 'utf8');
ok(F.LEFT_TEMPLATES.every(t => src.includes('"ws.fav.t_' + t.id + '"') && src.includes('"ws.fav.u_' + t.use + '"')) && F.QUICK_TEMPLATES.every(t => src.includes('"ws.fav.q_' + t.id + '"')), 'every template has its strings');

let s = F.readFavs({ getItem: () => null });
ok(s.left === 'spider' && !s.names, 'starts on Spider Project, icons only');
ok(F.itemsOf(s, 'all', TABS).length > 40, 'All Spider launchers lists the project tree');
s = { ...s, ...F.toggleItem(s, 'F66', TABS) };
ok(F.has(s, 'F66', TABS) && F.itemsOf(s, 'spider', TABS).length === 21, 'the star adds to the template in use');
ok(F.itemsOf(s, 'daily', TABS).length === 7, 'another template is untouched');
s = { ...s, ...F.toggleItem(s, 'tab:gantt', TABS) };
ok(!F.has(s, 'tab:gantt', TABS), 'the star removes');
const before = F.itemsOf(s, 'spider', TABS).slice();
s = { ...s, ...F.moveItem(s, before[1], -1, TABS) };
ok(F.itemsOf(s, 'spider', TABS)[0] === before[1], 'move up swaps');
ok(Object.keys(F.moveItem(s, F.itemsOf(s, 'spider', TABS)[0], -1, TABS)).length === 0, 'move stops at the edge');
s = { ...s, ...F.renameTpl(s, 'My plan') };
ok(s.edits.spider.name === 'My plan', 'rename');
s = { ...s, ...F.saveAsNew(s, 'Copy', TABS) };
ok(s.left === 'my1' && F.itemsOf(s, 'my1', TABS).length === 20 && s.mine[0].name === 'Copy', 'Save as new makes a copy and picks it');
s = { ...s, ...F.toggleItem(s, 'F43', TABS) };
ok(F.has(s, 'F43', TABS) && !F.itemsOf(s, 'spider', TABS).includes('F43'), 'the copy changes alone');
s = { ...s, ...F.deleteMine(s, 'my1') };
ok(s.left === 'spider' && !s.mine.length, 'delete goes back to the default');
s = { ...s, ...F.resetTpl(s) };
ok(F.itemsOf(s, 'spider', TABS).join() === F.SPIDER_STRIP.join() && !s.edits.spider, 'Reset goes back to the original');

ok(F.suggestFor(s, { tab: 'risk' }, TABS) === 'risk' && F.suggestFor(s, { tab: 'gantt' }, TABS) === null, 'a main screen suggests its template, or nothing');
ok(F.suggestFor(s, { feature: 'F66' }, TABS) === 'risk', 'a window suggests the first template that holds it');
ok(F.suggestFor(s, { feature: 'F03' }, TABS) === null, 'a window already in the favourites suggests nothing');
ok(F.suggestFor({ ...s, left: 'risk' }, { tab: 'risk' }, TABS) === null, 'no suggestion of the template in use');

// UX-006: the suggestion toast names the screen with its canonical label (ws.tab.*), never a raw tree/header tagline
// ("Schedule quality, DCMA 14: parity, quality, score" once read as keyword-index prose inside customer-facing copy).
// every screen whose entry can raise the toast must own a canonical ws.tab.* label in both shipped tables, or the
// "for ..." slot would print a raw i18n key instead of a screen name.
const A11Y = JSON.parse(readFileSync(new URL('../src/i18n/ws/a11y.json', import.meta.url), 'utf8'));
const tplTabs = Object.keys(F.TAB_TPL || {});
ok(tplTabs.length >= 6, 'the tab->template map covers at least six screens (' + tplTabs.length + ')');
const missingTab = tplTabs.filter(k => !(A11Y.en && A11Y.en['ws.tab.' + k]) || !(A11Y.id && A11Y.id['ws.tab.' + k]));
ok(!missingTab.length, 'every screens that suggests a template has a canonical ws.tab label in EN + ID' + (missingTab.length ? ': ' + missingTab.join(' ') : ''));
const fxSrc = readFileSync(new URL('../src/workspace/shell/Favs.jsx', import.meta.url), 'utf8');
ok(/notify\(\{ kind: 'sug', id, why: tr\('ws\.tab\.' \+ tab\) \}\)/.test(fxSrc), 'the tab-switch toast takes its "for ..." slot from the canonical ws.tab label');
ok(!/notify\(\{[^}]*why: itemName\(app, 'tab:'/.test(fxSrc), 'the toast never feeds a raw tree/header tagline into the "for ..." slot');

const six = F.QUICK_TEMPLATES.find(t => t.id === 'six').pins;
ok(six.every(k => F.QUICK_TEMPLATES[0].pins.includes(k)), 'the Spider toolbar keeps the six pins and their keys');
ok(F.quickCur(s, { pins: null }) === 'spider' && F.quickPins(s, { pins: null }).length === F.QUICK_TEMPLATES[0].pins.length, 'a new user starts on the Spider toolbar');
ok(F.quickCur(s, { pins: ['a'] }) === null && F.quickPins(s, { pins: ['a'] }).join() === 'a', 'a user who pinned keeps their own pins');
ok(F.saveQuick(s, { pins: ['a'] }, ['b']) === null, 'their edits stay in the ribbon preference');
const q = F.saveQuick(s, { pins: null }, ['x']);
ok(q.quickEdits.spider.join() === 'x' && F.quickPins({ ...s, ...q }, { pins: null }).join() === 'x', 'a template keeps its pin edits');
ok(F.readFavs({ getItem: () => '{"left":5,"edits":{"a":3},"mine":[{"id":"m","items":[1,"F1"]}],"quickEdits":{"s":"x"}}' }).mine[0].items.join() === 'F1', 'a damaged store is cleaned on read');
ok(F.readFavs({ getItem: () => 'not json' }).left === 'spider', 'bad JSON falls back');
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
