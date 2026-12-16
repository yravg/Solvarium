import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dedupeRibbonBars, styleBars, tbOn } from '../src/workspace/logic/styleBars.js';
import { activeRibbonPreset, RIBBON_PRESETS } from '../src/workspace/logic/ribbonPresets.js';
import * as HN from '../src/workspace/logic/headerNav.js';
import { toolbarBars } from '../src/workspace/logic/ribbon.js';
import { P6_ICONS, p6IconOf } from '../src/workspace/logic/p6Icons.js';
import { twinOf } from '../src/workspace/logic/p6Toolbars.js';
import * as cat from '../src/workspace/catalog.js';
import { tr } from '../src/i18n/index.js';
import '../src/i18n/ws/first.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const hdr = read('src/views/Header.jsx');
const rb = read('src/workspace/shell/Ribbon.jsx');
const hnav = read('src/workspace/shell/HeaderNav.jsx');
const tlist = read('src/workspace/shell/ToolbarList.jsx');
const gsrc = read('src/workspace/shell/glyphs.jsx');

assert.ok(/<P6ChromeSwitch app=\{app\} \/>\s*\{app && app\.wsOpen \? <LayoutMenu app=\{app\} iconOnly[^>]*\/> : null\}\s*\{app && app\.wsOpen \? <SearchButton app=\{app\} \/> : null\}/.test(hdr), 'Header.jsx places P6ChromeSwitch and LayoutMenu directly left of SearchButton in .gt-row');
assert.ok(!rb.includes('rb-p6-chrome-switch'), 'Ribbon.jsx DisplayMenu no longer duplicates rb-p6-chrome-switch');
assert.ok(!rb.includes('<LayoutMenu'), 'Ribbon.jsx DisplayMenu no longer duplicates LayoutMenu');
assert.ok(hnav.includes('export function P6ChromeSwitch'), 'HeaderNav.jsx exports P6ChromeSwitch');
assert.ok(rb.includes('p6-icon-strip') && rb.includes('iconOnly = !!(rp.icons || p6Mode)'), 'Ribbon.jsx switches to icon-only strip in P6 mode');
assert.ok(tlist.includes('icons: true, collapsed: false, maintain: true'), 'ToolbarList.jsx aligns rb-tbstyle-icons with All toolbars icon-only mode');
assert.ok(tlist.includes('b.c.items.filter(it => tbOn(rp, b.id, it)).length'), 'ToolbarList.jsx badge counts match visible tbOn items');
assert.ok(hnav.includes('activeRibbonPreset') && hnav.includes('aria-pressed={curPreset === pr.id'), 'HeaderNav.jsx highlights active ribbon preset pill');
assert.ok(hdr.includes('curMode ? curMode.id : \'\'') && hdr.includes('p6Chrome'), 'Header.jsx passes mode and skin into QuickPins layoutKey');
assert.equal(activeRibbonPreset({ nav: 'groups', density: 'comfortable', kpi: 'open' }, true, { collapsed: false }), 'full', 'activeRibbonPreset detects full');
assert.equal(activeRibbonPreset({ nav: 'groups', density: 'compact', kpi: 'line' }, false, { collapsed: true }), 'compact', 'activeRibbonPreset detects compact');
assert.equal(activeRibbonPreset({ nav: 'tabs', density: 'comfortable', kpi: 'open' }, true, { collapsed: false }), 'classic', 'activeRibbonPreset detects classic');
assert.equal(activeRibbonPreset({ nav: 'groups', density: 'compact', kpi: 'open' }, true, { collapsed: false }), null, 'activeRibbonPreset returns null for custom');
assert.equal(RIBBON_PRESETS.length, 3, 'three ribbon presets defined');
const presetTips = RIBBON_PRESETS.map(p => tr(p.tipKey));
assert.equal(new Set(presetTips).size, 3, 'each ribbon preset has its own distinct tooltip');
assert.notEqual(tr('ws.hdr.preset_compact'), tr('ws.hdr.compact_short'), 'Compact preset label is distinct from Compact density label');
assert.ok(hnav.includes('role="radiogroup"') && hnav.includes('aria-checked={!u.off && u.on'), 'HeaderNav.jsx exposes radiogroup/radio ARIA and suppresses .on when Units disabled');
assert.ok(!hnav.includes('tr(\'ws.rb.toolbars\')'), 'HeaderNav.jsx does not duplicate the Toolbars heading above ToolbarList');
assert.ok(tlist.includes('rb-tb-group-hd'), 'ToolbarList.jsx separates style group headers from toolbar checkbox rows');
const mt = HN.mappingTable();
assert.equal(mt.missing.length, 0, 'mappingTable has 0 missing tabs');
assert.equal(mt.rows.find(r => r.tab === 'home')?.group, 'home', 'mappingTable maps home to home');
assert.equal(mt.rows.find(r => r.tab === 'home')?.direct, true, 'mappingTable marks home as direct');
assert.equal(mt.rows.find(r => r.tab === 'addins')?.direct, true, 'mappingTable marks addins as direct');
assert.equal(mt.rows.find(r => r.tab === 'projects')?.group, 'plan', 'mappingTable maps projects to plan');
assert.equal(mt.rows.find(r => r.tab === 'projects')?.direct, false, 'mappingTable marks projects as grouped');

const list = cat.CATALOG || cat.default || Object.values(cat).find(Array.isArray) || [];
const features = new Map(list.map(f => [f.id, f]));
const tabKeys = ['home', 'projects', 'gantt', 'data', 'resources', 'dash', 'assurance', 'risk', 'timecost', 'forensics', 'drag', 'reports', 'agent', 'models', 'help', 'planlab', 'sim', 'validation', 'how', 'compare', 'whatsnew', 'community', 'teams', 'learn', 'addins', 'wbs', 'network'];
const tabs = Object.fromEntries(tabKeys.map(k => [k, { key: k, label: k, on: k === 'gantt', onClick() {} }]));
const ctx = { t: tr, features, nameOf: id => (features.get(id) || {}).name || id, role: 'admin', tab: 'gantt', sub: {}, guided: false };
const rp = { off: [], hidden: [], order: [], edges: {} };
const canonOf = (it) => (it.special ? 'special:' + it.special : (it.twin || (it.spec ? twinOf(it.spec) : it.key)));

for (const mode of ['solvarium', 'p6', 'spider', 'planlab']) {
  for (const gid of ['plan', 'schedule', 'analyse', 'report', 'assist', 'home']) {
    const own = toolbarBars(gid, ctx, tabs, false);
    const st = styleBars(gid, ctx, tabs, false);
    const bars = dedupeRibbonBars(own, st, [], rp, mode, false);
    if (mode === 'p6') assert.ok(!bars.some(b => b.style === 'sp'), `p6/${gid}: no Spider bars`);
    if (mode === 'solvarium' || mode === 'planlab') assert.ok(!bars.some(b => b.style === 'p6' || b.style === 'sp'), `${mode}/${gid}: no P6/Spider bars`);
    if (mode === 'spider') assert.ok(!bars.some(b => b.style === 'p6'), `spider/${gid}: no P6 bars`);
    const caps = bars.map(b => b.c.label).filter(Boolean);
    assert.equal(new Set(caps).size, caps.length, `${mode}/${gid}: unique bar captions`);
    const seen = new Set();
    for (const b of bars) {
      for (const it of b.c.items) {
        if (!tbOn(rp, b.id, it)) continue;
        const ck = canonOf(it);
        assert.ok(!seen.has(ck), `${mode}/${gid}: duplicate command ${ck} in ${b.id}`);
        seen.add(ck);
      }
    }
  }
}

const ownAll = toolbarBars('schedule', ctx, tabs, true);
const stAll = styleBars('schedule', ctx, tabs, true);
const mtBars = dedupeRibbonBars(ownAll, stAll, [], rp, 'p6', true);
assert.equal(mtBars.slice(0, 20).filter(b => b.style === 'p6').length, 20, 'maintain=true keeps 20 P6 toolbars first');
assert.ok(!mtBars.some(b => /\s\+$/.test(b.c.label || '')), 'maintain=true disambiguates captions without opaque " +" suffix');
assert.equal(new Set(mtBars.map(b => b.c.label)).size, mtBars.length, 'maintain=true keeps every toolbar caption unique');

const extractObj = (name) => {
  const start = gsrc.indexOf('const ' + name + ' = {');
  const end = gsrc.indexOf('};', start);
  const body = gsrc.slice(start + ('const ' + name + ' = {').length, end);
  const out = {};
  for (const m of body.matchAll(/([a-zA-Z0-9_]+)\s*:\s*'([^']+)'/g)) out[m[1]] = m[2];
  return out;
};
const PATHS = extractObj('PATHS');
const ALIAS = extractObj('ALIAS');
const COLOUR = extractObj('COLOUR');
const IC = {
  cpm: 'cpm', level: 'level', peaks: 'peaks', costs: 'dollar', opt: 'spark', reset: 'history', gantt: 'gantt', tl: 'clock', sim: 'play',
  res: 'users', proj: 'folder', dash: 'bars', data: 'doc', drag: 'trend', valid: 'check', cmp: 'sort', mc: 'shield', ag: 'spark', mod: 'sliders',
  how: 'help', rep: 'doc', lay: 'views', und: 'undo', rdo: 'redo', save: 'save', dock: 'panes', all: 'layers', fx: 'clip', m_project: 'tag',
  m_gantt: 'gantt', m_action: 'flag', m_filter: 'filter', m_risk: 'shield', m_calc: 'calc', m_view: 'eye', m_window: 'p6:g-restore', m_help: 'info', feat: 'layers',
};

let checked = 0;
for (const b of [...ownAll, ...styleBars('plan', { ...ctx, guided: true }, tabs, true)]) {
  for (const it of b.c.items) {
    if (it.special) continue;
    checked++;
    let n = IC[p6IconOf(it) || it.icon] || (p6IconOf(it) || it.icon);
    const aliased = ALIAS[n] || n;
    const twin = COLOUR[aliased];
    if (twin && P6_ICONS[twin]) n = 'p6:' + twin;
    if (String(n).startsWith('p6:')) {
      const svg = P6_ICONS[n.slice(3)];
      assert.ok(svg && /<(path|rect|circle|line|polygon|polyline|ellipse)\b/.test(svg) && !/undefined|NaN/.test(svg), `valid P6 icon ${n} for ${b.id}/${it.key}`);
    } else {
      assert.ok(PATHS[aliased], `no fallback icon for ${b.id}/${it.key} (got ${n})`);
    }
  }
}
console.log(`toolbar p6 ribbon ok: ${checked} icons audited, 0 duplicates, 0 missing icons`);
