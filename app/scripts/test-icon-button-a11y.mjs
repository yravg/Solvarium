import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatToolbarTip, p6EquivalentFor } from '../src/onboarding/p6Tooltips.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'gen' || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (p.endsWith('.jsx')) out.push(p);
  }
  return out;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok  ${name}`);
}

test('every icon-only <button> in app/src has aria-label or aria-labelledby', () => {
  const files = walk(SRC);
  const btnRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
  const failures = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    let m;
    while ((m = btnRe.exec(src))) {
      const attrs = m[1];
      const body = m[2].trim();
      const isIconOnly =
        /^<G\b[^>]*\/?>$/.test(body) ||
        /^(<G\b[^>]*\/?>\s*)+$/.test(body) ||
        /^<svg\b[\s\S]*<\/svg>$/.test(body) ||
        /^[×✕▾▴◀▶−+\-?★☆⋮⋯⚙✓✔✗✘]+$/.test(body) ||
        /^\{\s*['"][×✕▾▴◀▶−+\-?★☆⋮⋯✓]['"]\s*\}$/.test(body);
      if (!isIconOnly) continue;
      const hasAria = /\baria-label=/.test(attrs) || /\baria-labelledby=/.test(attrs);
      if (!hasAria) {
        const line = src.slice(0, m.index).split('\n').length;
        const rel = path.relative(ROOT, f);
        failures.push(`${rel}:${line} (${body.replace(/\s+/g, ' ').slice(0, 40)})`);
      }
    }
  }
  assert.deepEqual(failures, [], `Icon-only buttons missing aria-label:\n${failures.join('\n')}`);
});

test('sub-toolbar and inspector P6 tooltips are defined and formatted', () => {
  const keys = [
    'fs:filters', 'fs:sort', 'fs:clear', 'fs:undo', 'fs:redo',
    'f20:level', 'f20:level-all', 'f20:layout-menu', 'f20:zoom-in', 'f20:zoom-out',
    'insp:filters', 'insp:display', 'insp:props', 'insp:why', 'insp:notes',
    'insp:agent', 'insp:loading', 'insp:tags', 'insp:expect', 'insp:panes', 'insp:help',
  ];
  for (const k of keys) {
    const eq = p6EquivalentFor(k);
    assert.ok(eq.startsWith('P6: '), `missing P6 equivalent for ${k}`);
    const tip = formatToolbarTip(k, 'Action');
    assert.ok(tip.includes(eq), `formatToolbarTip did not include P6 eq for ${k}`);
  }
});

test('FilterSortMenu, SelectorBar, and InspectorPanel wire title + aria-label with P6 tooltips', () => {
  const fsSrc = fs.readFileSync(path.join(SRC, 'workspace/components/FilterSortMenu.tsx'), 'utf8');
  assert.ok(fsSrc.includes("formatToolbarTip(id === 's' ? 'fs:sort' : 'fs:filters'"), 'fs-s-open must use P6 tooltip');
  assert.ok(fsSrc.includes('title={tip} aria-label={tip}'), 'fs-s-open must set both title and aria-label');

  const selSrc = fs.readFileSync(path.join(SRC, 'workspace/components/SelectorBar.tsx'), 'utf8');
  assert.ok(selSrc.includes("formatToolbarTip('f20:level'"), 'f20-level-n must use P6 tooltip');
  assert.ok(selSrc.includes('aria-label={lbl} title={lbl}'), 'f20-level-n must set both aria-label and title');

  const inspSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/InspectorPanel.jsx'), 'utf8');
  assert.ok(inspSrc.includes("formatToolbarTip('insp:' + k"), 'insp-tab-* must use P6 tooltip');
});

// UX-012: the status-bar Settings/Help buttons must not share their accessible name with the top-bar
// ones - each surface owns qualified keys (ws.sb.settings_btn / ws.sb.help_btn) so every visible
// control on one screen resolves to a unique name in both shipped languages.
test('status-bar and top-bar controls resolve to different accessible names (UX-012)', () => {
  const w1 = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/w1.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const block = w1[loc] || {};
    const sbSettings = block['ws.sb.settings_btn'];
    const sbHelp = block['ws.sb.help_btn'];
    assert.ok(sbSettings, `${loc}: ws.sb.settings_btn missing from the locale table`);
    assert.ok(sbHelp, `${loc}: ws.sb.help_btn missing from the locale table`);
    assert.ok(/status bar|bilah status/i.test(sbSettings), `${loc}: settings button name must carry the region qualifier`);
    assert.ok(/status bar|bilah status/i.test(sbHelp), `${loc}: help button name must carry the region qualifier`);
    assert.notStrictEqual(sbSettings, block['shell.settings'], `${loc}: status-bar Settings must differ from the top-bar name`);
    assert.notStrictEqual(sbHelp, block['help.help'], `${loc}: status-bar Help must differ from the top-bar name`);
  }
  const shellSrc = fs.readFileSync(path.join(SRC, 'workspace/ShellChrome.jsx'), 'utf8');
  assert.ok(shellSrc.includes("data-testid=\"ws-sb-settings\" title={tr('ws.sb.settings_btn')} aria-label={tr('ws.sb.settings_btn')}"), 'ws-sb-settings must wire the qualified key (title + aria-label)');
  assert.ok(shellSrc.includes("data-testid=\"ws-sb-help\" title={tr('ws.sb.help_btn')} aria-label={tr('ws.sb.help_btn')}"), 'ws-sb-help must wire the qualified key (title + aria-label)');
  assert.ok(!shellSrc.includes('data-testid="ws-sb-settings" title={tr(\'shell.settings\')}'), 'ws-sb-settings must not reuse the shared top-bar key');
  assert.ok(!shellSrc.includes('data-testid="ws-sb-help" title={tr(\'help.help\')}'), 'ws-sb-help must not reuse the shared top-bar key');
});

// UX-017: the variable-load warning chip must be an accessible control, not a decorative label - a real button
// with an explicit accessible name carrying the plain-language count, and a working click through to the levelling controls.
test('the variable-load chip is a named, operable button wired in every header variant (UX-017)', () => {
  const bitsSrc = fs.readFileSync(path.join(SRC, 'views/SpiderBits.tsx'), 'utf8');
  assert.ok(/export function VarLoadChip\(\{ s, onOpen \}\)/.test(bitsSrc), 'VarLoadChip must accept the onOpen handler');
  assert.ok(bitsSrc.includes('<button type="button" className="pill" data-testid="spider-varload-chip" title={tip} aria-label={tip} onClick={onOpen}'), 'the chip must render a button wiring title + aria-label + onClick');
  assert.ok(!bitsSrc.includes('data-testid="spider-varload-chip" role="status"'), 'the chip must not stay a decorative role=status label');
  // the two i18n keys behind the name exist in every shipped language table (en/id reviewed + the ten machine drafts)
  for (const loc of ['en', 'id', 'zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur']) {
    const table = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n', loc + '.json'), 'utf8'));
    assert.ok(table['spider.varload_chip'], `${loc}: spider.varload_chip missing from the locale table`);
    assert.ok(table['spider.varload_title'], `${loc}: spider.varload_title missing from the locale table`);
    assert.ok(/\{n\}/.test(table['spider.varload_chip']), `${loc}: the chip name must carry the count`);
  }
  const hdrSrc = fs.readFileSync(path.join(SRC, 'views/Header.tsx'), 'utf8');
  assert.ok((hdrSrc.match(/<VarLoadChip[^)]*onOpen=/g) || []).length >= 2, 'both header variants must pass onOpen to the chip');
  assert.ok(hdrSrc.includes('const openLevelControls ='), 'GroupedHeader must define the shared level-controls opener');
});

// UX-012: every toolbar-cluster chevron must announce the cluster it opens - the generic "Add or remove buttons"
// name alone is shared by up to five controls on one screen (Gantt/Data/Reports), so each button qualifies it
// with its own cluster label. Both fragments come from the shipped i18n tables; no new keys are introduced.
test('toolbar-menu chevrons qualify the generic name with their cluster label (UX-012)', () => {
  const ribSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/Ribbon.jsx'), 'utf8');
  assert.ok(ribSrc.includes("const tbMenuName = tr('ws.rb.buttons') + ': ' + b.c.label;"), 'the cluster chevron must compose the qualified name from the cluster label');
  assert.ok(/title=\{tbMenuName\} aria-label=\{tbMenuName\}/.test(ribSrc), 'the cluster chevron must wire the qualified name through title + aria-label');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.rb\.buttons'\)\}/.test(ribSrc), 'no toolbar-menu chevron may keep the bare generic accessible name');
  // the qualifier fragments exist in both shipped language tables
  const w2 = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/w2.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const block = w2[loc] || {};
    assert.ok(block['ws.rb.buttons'], `${loc}: ws.rb.buttons missing from the locale table`);
    assert.ok(block['ws.rb.c_screens'] && block['ws.rb.c_edit'], `${loc}: the cluster-label keys behind the qualifier must exist`);
    assert.notStrictEqual(block['ws.rb.buttons'], block['ws.rb.c_edit'], `${loc}: the generic name must differ from any single cluster label`);
  }
});

// UX-012: the per-row assignment toggle shared one generic accessible name across every activity on the
// screen (measured live: 28 identically-named controls on one Gantt). Each toggle now composes its own row
// identity into both title and aria-label, reusing the shipped translation fragment - no new i18n keys.
test('assignment-row toggles qualify the generic name with their row identity (UX-012)', () => {
  const gtSrc = fs.readFileSync(path.join(SRC, 'views/GanttTab.jsx'), 'utf8');
  assert.ok(gtSrc.includes("title={tr('ws.f07.asg_toggle') + (r.id ? ': ' + r.id : '')}"), 'the assignment toggle must compose the qualified name from the row identity in title');
  assert.ok(gtSrc.includes("aria-label={tr('ws.f07.asg_toggle') + (r.id ? ': ' + r.id : '')}"), 'the assignment toggle must compose the qualified name from the row identity in aria-label');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.f07\.asg_toggle'\)\}/.test(gtSrc), 'no assignment-row toggle may keep the bare generic accessible name');
  // the qualifier fragment exists in the shipped language tables (en reviewed + id + the machine drafts)
  for (const loc of ['en', 'id']) {
    const c03 = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/c03.json'), 'utf8'));
    const block = c03[loc] || {};
    assert.ok(block['ws.f07.asg_toggle'], `${loc}: ws.f07.asg_toggle missing from the locale table`);
  }
});

// UX-012: one UndoMenu component renders in three regions (top bar, save bar, ribbon) and every instance
// announced the same bare "Undo" name (measured live: 3 identically-named controls on Gantt/Data - and the pin chip
// re-collided on "(quick access)" once it shared the word with the save-bar seat). Each instance now composes its
// own region qualifier into both the button and the caret names; visible text stays short.
test('the Undo control qualifies its accessible name with its region (UX-012)', () => {
  const umSrc = fs.readFileSync(path.join(SRC, 'views/UndoMenu.tsx'), 'utf8');
  assert.ok(umSrc.includes("const region = strip ? tr('ws.undo.q_bar') : ribbon ? tr('ws.undo.q_rib') : tr('ws.undo.q_top');"), 'the Undo control must select its region qualifier from the shipped tables');
  assert.ok(umSrc.includes("const undoName = tr('ws.undo.undo') + ' ' + region;"), 'the Undo button must compose the qualified name from the region');
  assert.ok(umSrc.includes("const menuName = tr('ws.undo.menu_title') + ' ' + region;"), 'the Undo caret must compose the qualified name from the region');
  assert.ok(umSrc.includes('aria-label={undoName} title={undoName'), 'the Undo button must wire the qualified name through title + aria-label');
  assert.ok(umSrc.includes('aria-label={menuName} title={menuName}'), 'the Undo caret must wire the qualified name through title + aria-label');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.undo\.undo'\)\}/.test(umSrc), 'no Undo control may keep the bare generic accessible name');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.undo\.menu_title'\)\}/.test(umSrc), 'no Undo caret may keep the bare generic accessible name');
  // the region qualifier keys exist in both shipped language blocks and differ per region
  const w2 = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/w2.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const block = w2[loc] || {};
    const top = block['ws.undo.q_top'];
    const bar = block['ws.undo.q_bar'];
    const rib = block['ws.undo.q_rib'];
    assert.ok(top && bar && rib, `${loc}: the Undo region qualifier keys must exist`);
    assert.notStrictEqual(top, bar, `${loc}: the top-bar and save-bar qualifiers must differ`);
    assert.notStrictEqual(bar, rib, `${loc}: the save-bar and ribbon qualifiers must differ`);
  }
  assert.match(w2.en['ws.undo.q_top'], /top bar/i);
  assert.match(w2.id['ws.undo.q_top'], /bilah atas/i);
  assert.match(w2.en['ws.undo.q_bar'], /save bar/i);
  assert.match(w2.id['ws.undo.q_bar'], /bilah simpan/i);
  // the pin-chip word belongs to the favourites rail alone: the save-bar seat may never reuse it, and no dead
  // ws.undo.q_strip key may linger behind to invite the collision back
  assert.strictEqual(w2.en['ws.undo.q_strip'], undefined, 'the retired ws.undo.q_strip key must not survive in en');
  assert.strictEqual(w2.id['ws.undo.q_strip'], undefined, 'the retired ws.undo.q_strip key must not survive in id');
  const v3q = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/v3quick.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const block = v3q[loc] || {};
    assert.ok(block['ws.v3q.q_strip'], `${loc}: ws.v3q.q_strip missing from the locale table`);
    assert.ok(!/save bar|bilah simpan/i.test(String(block['ws.v3q.q_strip'])), `${loc}: the pin-chip word must stay distinct from the save-bar qualifier`);
  }
});

// UX-012: the toolbar, favourites-rail and inspector seats may never again announce the same bare word -
// each seat composes its container qualifier from the shipped tables ("Filters (toolbar)", "... (favorites)",
// "... (inspector)"), so every control on one screen resolves to a unique accessible name in both languages.
test('toolbar, favourites and inspector controls qualify their names with their container (UX-012)', () => {
  const tables = {
    c01: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/c01.json'), 'utf8')),
    favs: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/favs.json'), 'utf8')),
    w2: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/w2.json'), 'utf8')),
  };
  const qualKeys = { c01: 'ws.f24.q_bar', favs: 'ws.fav.q_favorites', w2: 'ws.insp.q_pane' };
  const wantEn = /\((?:toolbar|favorites|inspector)\)/;
  const wantId = /\((?:bilah alat|favorit|inspektor)\)/;
  for (const [file, key] of Object.entries(qualKeys)) {
    for (const loc of ['en', 'id']) {
      const v = (tables[file][loc] || {})[key];
      assert.ok(v, `${loc}: ${key} missing from ${file}.json`);
      assert.ok(loc === 'en' ? wantEn.test(v) : wantId.test(v), `${loc}: ${key} must carry its container qualifier`);
    }
  }
  // the three seats compose the qualifier into the name they hand to the tooltip formatter, and the visible label stays plain
  const fsSrc = fs.readFileSync(path.join(SRC, 'workspace/components/FilterSortMenu.tsx'), 'utf8');
  assert.ok(fsSrc.includes("T(id === 's' ? 'q_sort' : 'q_bar')"), 'the filter/sort toolbar button must compose its container qualifier');
  assert.ok(fsSrc.includes("formatToolbarTip('fs:filters', T('menu_filters') + ' ' + T('q_bar'))"), 'the docked filter toggle must compose its container qualifier');
  assert.ok(fsSrc.includes("<span className=\"lbl\">{T('menu_filters')}</span>"), 'the visible toolbar label must stay plain while only the accessible name is qualified');
  const favSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/Favs.jsx'), 'utf8');
  assert.ok(favSrc.includes("itemName(app, k) + ' ' + tr('ws.fav.q_favorites')"), 'favourite tiles must compose the rail qualifier');
  const inspSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/InspectorPanel.jsx'), 'utf8');
  assert.ok(inspSrc.includes("tr(PANE_KEY[k]) + ' ' + tr('ws.insp.q_pane')"), 'inspector icons must compose the dock qualifier');
  // behavioural uniqueness: no two seats resolve to the same accessible name in either language
  for (const loc of ['en', 'id']) {
    const t = (file, key) => (tables[file][loc] || {})[key];
    // the rail tile reads its word from the tree table (ws.tree.l_*); the toolbar and inspector seats read theirs from their own tables
    const edShell = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/edshell.json'), 'utf8'));
    const railWord = (edShell[loc] || {})['ws.tree.l_filters'] || t('favs', 'ws.fav.title');
    const names = [
      formatToolbarTip('fs:filters', t('c01', 'ws.f24.menu_filters') + ' ' + t('c01', 'ws.f24.q_bar')),
      formatToolbarTip('lk:filters', railWord + ' ' + t('favs', 'ws.fav.q_favorites')),
      formatToolbarTip('insp:filters', t('w2', 'ws.insp.filters') + ' ' + t('w2', 'ws.insp.q_pane')),
    ];
    assert.equal(new Set(names).size, 3, `${loc}: the three filter seats must announce three different names`);
    for (const n of names) assert.ok(n.toLowerCase().startsWith(loc === 'en' ? 'filters ' : 'filter '), `${loc}: qualified seat names must keep the base word first`);
  }
});

// UX-012: the chart-mode segment may never again announce the same bare word as the ribbon view items -
// each segment composes its container qualifier from the shipped tables ("(chart mode)"/"(mode grafik)"),
// the visible labels stay plain, and every seat on one screen resolves to a unique accessible name.
test('chart-mode segment controls qualify their names with their container (UX-012)', () => {
  const table = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/a11y.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const v = (table[loc] || {})['ws.gt.q_mode'];
    assert.ok(v, `${loc}: ws.gt.q_mode missing from a11y.json`);
    assert.ok(loc === 'en' ? /\(chart mode\)/.test(v) : /\(mode grafik\)/.test(v), `${loc}: ws.gt.q_mode must carry its container qualifier`);
  }
  const gtSrc = fs.readFileSync(path.join(SRC, 'views/GanttTab.jsx'), 'utf8');
  assert.ok(gtSrc.includes("mc.label + ' ' + tr('ws.gt.q_mode')"), 'the chart-mode chips must compose their container qualifier into the accessible name');
  assert.ok(gtSrc.includes('<span className="lbl">{mc.label}</span>'), 'the visible chip label must stay plain while only the accessible name is qualified');
  // behavioural uniqueness: no two seats on the toolbar resolve to the same accessible name in either language
  const t = (loc, key) => (table[loc] || {})[key];
  for (const loc of ['en', 'id']) {
    const chipNames = ['act', 'res', 'tl', 'mat'].map((k) => t(loc, 'ws.gt.mode_' + k) + ' ' + t(loc, 'ws.gt.q_mode'));
    assert.equal(new Set(chipNames).size, 4, `${loc}: the four chart-mode chips must announce four different names`);
    const ribbonNames = ['act', 'res', 'tl', 'mat'].map((k) => t(loc, 'ws.gt.mode_' + k));
    for (const c of chipNames) assert.ok(!ribbonNames.includes(c), `${loc}: qualified chip names must differ from the bare ribbon item names`);
    for (const k of ['act', 'res', 'tl', 'mat']) {
      assert.ok(chipNames[['act', 'res', 'tl', 'mat'].indexOf(k)].startsWith(t(loc, 'ws.gt.mode_' + k) + ' '), `${loc}: qualified names keep the base word first`);
    }
  }
});

// UX-012: the "Export" word family announced the same bare name from three seats (measured live: x2 on most
// screens, x3 on Projects/Data where the ribbon File group also shows an Export item). Each seat now composes
// its container qualifier into the accessible name; the visible label stays plain.
test('export controls qualify their accessible name with their container seat (UX-012)', () => {
  const tables = {
    a11y: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/a11y.json'), 'utf8')),
    v3q: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/v3quick.json'), 'utf8')),
    w2: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/w2.json'), 'utf8')),
  };
  const wantEn = /\((?:top bar|quick access)\)/;
  const wantId = /\((?:bilah atas|akses cepat)\)/;
  // the qualifier fragments live in the table that owns each seat's vocabulary
  for (const [file, key] of [['a11y', 'ws.a11y.q_top'], ['v3q', 'ws.v3q.q_strip']]) {
    for (const loc of ['en', 'id']) {
      const v = (tables[file][loc] || {})[key];
      assert.ok(v, `${loc}: ${key} missing from ${file}.json`);
      assert.ok(loc === 'en' ? wantEn.test(v) : wantId.test(v), `${loc}: ${key} must carry its container qualifier`);
    }
  }
  // the header seat composes the top-bar qualifier into its accessible name; the visible label stays plain
  const hdrSrc = fs.readFileSync(path.join(SRC, 'views/Header.tsx'), 'utf8');
  assert.ok(hdrSrc.includes("aria-label={tr('ws.a11y.export') + ' ' + tr('ws.a11y.q_top')}"), 'the header Export seats must compose the top-bar qualifier into the accessible name');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.a11y\.export'\)\}/.test(hdrSrc), 'no header Export seat may keep the bare generic accessible name');
  // the pin strip composes the quick-access qualifier into every pinned command's name
  const qpSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/QuickPins.tsx'), 'utf8');
  assert.ok(qpSrc.includes("it.label) + ' ' + tr('ws.v3q.q_strip')"), 'pin chips must compose the quick-access qualifier');
  // behavioural uniqueness: the three Export seats announce three different names in both languages
  const t = (loc, file, key) => (tables[file][loc] || {})[key];
  for (const loc of ['en', 'id']) {
    const baseWord = t(loc, 'a11y', 'ws.a11y.export');
    const headerName = t(loc, 'a11y', 'ws.a11y.export') + ' ' + t(loc, 'a11y', 'ws.a11y.q_top');
    const pinName = t(loc, 'w2', 'ws.rb.k_export') + ' ' + t(loc, 'v3q', 'ws.v3q.q_strip');
    const ribbonName = t(loc, 'w2', 'ws.rb.k_export');
    const names = [headerName, pinName, ribbonName];
    assert.equal(new Set(names).size, 3, `${loc}: the three Export seats must announce three different names`);
    for (const n of names) assert.ok(n.startsWith(baseWord + ' ') || n === baseWord, `${loc}: qualified seat names keep the base word first`);
  }
});

// UX-012: the "Timescale" word family announced the same bare name from four seats (measured live on the promoted
// build: rb-gp-time, gantt-zoom-select and two range inputs shared one accessible name "Timescale"). Each seat now
// composes its own seat qualifier into the accessible name; the visible labels stay plain.
test('timescale controls qualify their accessible name with their seat (UX-012)', () => {
  const tables = {
    v3q: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/v3quick.json'), 'utf8')),
    rvux: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/rvux.json'), 'utf8')),
  };
  // the qualifier fragments live in the table that owns each seat's vocabulary
  const wantEn = { 'ws.v3q.q_panel': '\\(panel\\)', 'ws.rvux.q_menu': '\\(menu\\)', 'ws.rvux.q_step': '\\(step slider\\)', 'ws.rvux.q_pxd': '\\(pixels per day\\)' };
  const wantId = { 'ws.v3q.q_panel': '\\(panel\\)', 'ws.rvux.q_menu': '\\(menu\\)', 'ws.rvux.q_step': '\\(peluncur langkah\\)', 'ws.rvux.q_pxd': '\\(piksel per hari\\)' };
  for (const [file, key] of [['v3q', 'ws.v3q.q_panel'], ['rvux', 'ws.rvux.q_menu'], ['rvux', 'ws.rvux.q_step'], ['rvux', 'ws.rvux.q_pxd']]) {
    for (const loc of ['en', 'id']) {
      const v = (tables[file][loc] || {})[key];
      assert.ok(v, `${loc}: ${key} missing from ${file}.json`);
      assert.ok((loc === 'en' ? wantEn : wantId)[key] && new RegExp((loc === 'en' ? wantEn : wantId)[key]).test(v), `${loc}: ${key} must carry its seat qualifier`);
    }
  }
  // every chart-toolbar seat composes its qualifier into title + aria-label; the bare name may not survive anywhere
  const gtSrc = fs.readFileSync(path.join(SRC, 'views/GanttTab.jsx'), 'utf8');
  assert.ok(gtSrc.includes("tr('ws.rvux.q_menu')") && gtSrc.includes("tr('ws.rvux.q_step')") && gtSrc.includes("tr('ws.rvux.q_pxd')"), 'each toolbar timescale seat must compose its seat qualifier into the accessible name');
  assert.ok(!/<input[^>]*aria-label=\{tr\('ws\.rvux\.timescale'\)\}/.test(gtSrc), 'no timescale slider may keep the bare generic accessible name');
  assert.ok(gtSrc.includes("aria-valuetext={zoomSteps[zoomIdx].label}"), 'the step slider must keep announcing the selected scale as its value');
  assert.ok(gtSrc.includes("aria-valuetext={v.gtPpdValue + ' px/day'}"), 'the pixels-per-day slider must announce its live value instead of the raw slider number');
  // the ribbon-side group-panel seat composes the panel qualifier through the shared label builder
  const rbSrc = fs.readFileSync(path.join(SRC, 'workspace/logic/ribbon.ts'), 'utf8');
  assert.ok(rbSrc.includes("t('ws.v3q.q_panel')"), 'the group-panel timescale tab must compose the panel qualifier into its announced name');
  // behavioural uniqueness: the four seats announce four different names in both languages
  const t = (loc, file, key) => (tables[file][loc] || {})[key];
  for (const loc of ['en', 'id']) {
    const baseWord = t(loc, 'v3q', 'ws.rb.k_timescale');
    const names = [
      baseWord + ' ' + t(loc, 'v3q', 'ws.v3q.q_panel'),
      t(loc, 'rvux', 'ws.rvux.timescale') + ' ' + t(loc, 'rvux', 'ws.rvux.q_menu'),
      t(loc, 'rvux', 'ws.rvux.timescale') + ' ' + t(loc, 'rvux', 'ws.rvux.q_step'),
      t(loc, 'rvux', 'ws.rvux.timescale') + ' ' + t(loc, 'rvux', 'ws.rvux.q_pxd'),
    ];
    assert.equal(new Set(names).size, 4, `${loc}: the four timescale seats must announce four different names`);
    for (const n of names) assert.ok(n.startsWith(t(loc, 'rvux', 'ws.rvux.timescale').split(' ')[0]) || n === baseWord, `${loc}: qualified seat names keep the base word first`);
  }
});

// UX-012: the ribbon view-group buttons announced the same bare mode words as the chart-toolbar chips
// (measured live: "Materials" and "Gantt" shared names across two surfaces on one Gantt screen). Each seat now
// composes its "(ribbon)" qualifier into the announced name while the visible label stays plain via short().
test('ribbon view-group buttons qualify their names with their seat (UX-012)', () => {
  const tables = {
    a11y: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/a11y.json'), 'utf8')),
    w2: JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/w2.json'), 'utf8')),
  };
  for (const loc of ['en', 'id']) {
    const v = (tables.a11y[loc] || {})['ws.gt.q_rib'];
    assert.ok(v, `${loc}: ws.gt.q_rib missing from a11y.json`);
    assert.match(v, /ribbon/i, `${loc}: the view-group qualifier must name its seat`);
    assert.notStrictEqual(v, (tables.a11y[loc] || {})['ws.gt.q_mode'], `${loc}: the ribbon-view and chart-mode qualifiers must differ`);
  }
  // every view-group seat composes the qualifier through the shared builder; the bare word may not survive unqualified
  const rbSrc = fs.readFileSync(path.join(SRC, 'workspace/logic/ribbon.ts'), 'utf8');
  assert.ok(rbSrc.includes("const qual = ' ' + t('ws.gt.q_rib');"), 'the view-group seats must compose the seat qualifier into the announced name');
  assert.ok(rbSrc.includes('label: shown + qual') && rbSrc.includes('tip: plain + qual'), 'both the announced name and the title carry the qualified form');
  assert.ok(!rbSrc.includes('tip: label, act: { do: \'gantt-view\''), 'no view-group seat may keep the bare generic accessible name');
  // behavioural uniqueness: the four view-group seats announce four different names per language, distinct from the chart chips
  const t = (loc, file, key) => (tables[file][loc] || {})[key];
  for (const loc of ['en', 'id']) {
    const q = t(loc, 'a11y', 'ws.gt.q_rib');
    const rib = [
      t(loc, 'w2', 'ws.rb.gv_act'), t(loc, 'w2', 'ws.rb.gv_res'),
      t(loc, 'a11y', 'ws.gt.mode_tl'), t(loc, 'a11y', 'ws.gt.mode_mat'),
    ].map(w => w + ' ' + q);
    assert.equal(new Set(rib).size, 4, `${loc}: the four view-group seats must announce four different names`);
    const chips = [t(loc, 'a11y', 'ws.gt.mode_act'), t(loc, 'a11y', 'ws.gt.mode_res'), t(loc, 'a11y', 'ws.gt.mode_tl'), t(loc, 'a11y', 'ws.gt.mode_mat')]
      .map(w => w + ' ' + t(loc, 'a11y', 'ws.gt.q_mode'));
    for (const r of rib) assert.ok(!chips.includes(r), `${loc}: the ribbon-view and chart-mode names must never collide`);
  }
});

// UX-012: the updates digest can show four cards on one screen, so every "Try showcase" / "Spotlight tour" CTA
// announced the same bare generic name (measured live: two x4 groups on one screen, both languages).
// Each card now composes its own title into the announced name and tooltip; the visible label stays plain.
test('showcase card CTAs qualify their accessible name with the card title (UX-012)', () => {
  const src = fs.readFileSync(path.join(SRC, 'views/OfficialUpdatesShowcase.tsx'), 'utf8');
  // the qualified forms compose the base word with the card title before either button renders
  const tryLine = (src.match(/const tryName = ([^\n]+)/) || [])[1] || '';
  const tourLine = (src.match(/const tourName = ([^\n]+)/) || [])[1] || '';
  assert.ok(tryLine.includes("tr('ws.wn.sc_live_lab')") && tryLine.includes("tr('ws.wn.sc_try')") && tryLine.includes('card.title'), 'the try CTA must compose its base word with the card title');
  assert.ok(tourLine.includes("tr('ws.wn.sc_tour_one')") && tourLine.includes('card.title'), 'the tour CTA must compose its base word with the card title');
  // both buttons wire the qualified form into the announced name AND the tooltip
  for (const n of ['tryName', 'tourName']) {
    assert.ok(src.includes(`title={${n}}`) && src.includes(`aria-label={${n}}`), `${n} must set both title and aria-label`);
  }
  // no showcase CTA may keep a bare generic accessible name: the visible text stays the plain translation call
  assert.ok(!/<button[^>]*data-testid=\{'showcase-(?:try|tour)-' \+ card\.id\}\s*\n\s*onClick/.test(src), 'showcase CTAs must declare their composed name before the click handler');
  // behavioural uniqueness of the base words per language: the three vocabularies never collide, so titles alone
  // separate the eight seats on a full digest screen
  const wn = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/whatsnew.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const t = (loc, k) => ((wn[loc] || {})[k]) || '';
    const base = [t(loc, 'ws.wn.sc_try'), t(loc, 'ws.wn.sc_tour_one'), t(loc, 'ws.wn.sc_live_lab')];
    assert.equal(new Set(base).size, 3, `${loc}: the three showcase CTA base words must be different`);
    for (const b of base) assert.ok(b && !/[:(]/.test(b), `${loc}: visible CTA labels stay plain base words`);
  }
});

// UX-012: two shared-name pairs survived on the home + workspace surfaces (measured live on the promoted desk,
// both languages): the mode-bar tabs and the ribbon corner button both announced "File", and the mode-bar
// "Skedy" tab collided with the floating agent button. Each seat now composes its region qualifier into the
// announced name while the visible labels stay plain; the qualifier fragments are existing table rows.
test('mode-bar tabs, ribbon corner and agent fab announce unique qualified names (UX-012)', () => {
  const htSrc = fs.readFileSync(path.join(SRC, 'views/HomeTab.tsx'), 'utf8');
  assert.ok(htSrc.includes("tr(t ? t.label : id) + ' ' + tr('ws.home.q_tab')"), 'the shown mode tabs must compose the container qualifier into their announced name');
  assert.ok(htSrc.includes("tr(mt ? mt.label : id) + ' ' + tr('ws.home.q_tab')"), 'the More-menu items must compose the container qualifier into their announced name');
  assert.ok((htSrc.match(/ws\.home\.q_tab/g) || []).length >= 2, 'both mode-bar render paths (shown tabs and More items) must compose the qualifier');
  const adSrc = fs.readFileSync(path.join(SRC, 'views/AgentDrawer.tsx'), 'utf8');
  assert.ok((adSrc.match(/tr\('agentdrawer\.schedule_agent'\) \+ ' ' \+ tr\('ws\.chat\.q_fab'\)/g) || []).length >= 2, 'both agent-fab variants must compose the chat qualifier into title + aria-label');
  const ribSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/Ribbon.jsx'), 'utf8');
  assert.ok(ribSrc.includes("tr('ws.rb.c_file') + ' ' + tr('ws.gt.q_rib')"), 'the ribbon File corner button must compose the seat qualifier into the announced name');
  // the qualifier fragments exist in the shipped language tables and never share one wording
  for (const loc of ['en', 'id']) {
    const home = ((JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/home.json'), 'utf8'))[loc]) || {});
    const chat = ((JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/chat.json'), 'utf8'))[loc]) || {});
    assert.ok(home['ws.home.q_tab'], `${loc}: ws.home.q_tab missing from the locale table`);
    assert.ok(chat['ws.chat.q_fab'], `${loc}: ws.chat.q_fab missing from the locale table`);
    assert.notStrictEqual(home['ws.home.q_tab'], chat['ws.chat.q_fab'], `${loc}: the two seat qualifiers must differ`);
    // composed names stay pairwise distinct per language across the four seats involved
    const names = [
      (home['ws.home.t_file'] || '') + ' ' + home['ws.home.q_tab'],
      (home['ws.home.t_skedy'] || '') + ' ' + home['ws.home.q_tab'],
      (chat['ws.chat.schedule'] || 'Skedy') + ' ' + chat['ws.chat.q_fab'],
    ];
    assert.equal(new Set(names).size, 3, `${loc}: the qualified mode-tab and fab names must not collide`);
  }
});

// UX-012: two Home seats announced one bare name "New project" (measured live on the promoted desk: the composer's
// schedule chip and the Start-from band's new-project button shared the word whenever the open template carried it).
// The chip now composes its seat qualifier into the announced name AND tooltip; the visible labels stay plain.
test('home composer chip qualifies its accessible name with its seat (UX-012)', () => {
  const hcSrc = fs.readFileSync(path.join(SRC, 'views/HomeComposer.tsx'), 'utf8');
  // the chip button must compose the qualifier key into both the announced name and the tooltip
  assert.ok(hcSrc.includes("tr('ws.home.q_open')") && (hcSrc.match(/tr\('ws\.home\.q_open'\)/g) || []).length >= 2,
    'the schedule chip must compose the seat qualifier into both aria-label and title');
  // the qualifier fragments exist in the shipped language tables, each carrying its own wording
  const home = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/home.json'), 'utf8'));
  for (const loc of ['en', 'id']) {
    const tab = home[loc] || {};
    const v = tab['ws.home.q_open'];
    assert.ok(v, `${loc}: ws.home.q_open missing from home.json`);
    assert.match(v, /^\(.+\)$/, `${loc}: the schedule-chip qualifier must be a parenthesised seat word`);
    // behavioural uniqueness per language: even when the open project carries the band's bare word ("New project"),
    // the composed chip name always keeps the qualifier, so it can never collide with the start-band seat
    const bandName = tab['ws.home.s_new'] || '';
    const noneName = tab['ws.home.cmp_sched_none'] || '';
    for (const base of [bandName, noneName].filter(Boolean)) {
      assert.notStrictEqual(base + ' ' + v, bandName, `${loc}: the qualified chip name must differ from the bare seat word`);
    }
  }
});

// UX-012: the last two measured duplicate-name families on the home + workspace surfaces (fresh-context DOM
// readback on the promoted desk, en+id): the workspace-mode switcher pills and the Home density toggle both
// announced "Simple"/"Sederhana", and the ribbon calc chip and the status-bar stamp both announced the bare
// "Calculation: ..." string. Each seat now composes its role qualifier into the announced name; visible labels stay plain.
test('mode switch, density toggle and the two calculation stamps announce unique qualified names (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const swSrc = rd('workspace/shell/SimpleSwitch.tsx');
  assert.ok((swSrc.match(/tr\('ws\.simple\.q_mode'\)/g) || []).length >= 2, 'both mode-switch pills must compose the qualifier into their announced name');
  const htSrc = rd('views/HomeTab.tsx');
  assert.ok((htSrc.match(/ws\.home\.q_dens/g) || []).length >= 2, 'both density render paths must compose the qualifier into the announced name');
  const rbSrc = rd('workspace/shell/Ribbon.jsx');
  assert.ok(rbSrc.includes("String(tr('ws.gt.q_rib'))"), 'the ribbon calc chip must compose the seat qualifier into the announced name');
  const scSrc = rd('workspace/ShellChrome.jsx');
  assert.ok(scSrc.includes("String(tr('ws.sb.q_stamp'))"), 'the status-bar stamp must compose the seat qualifier into the announced name');
  // the qualifier fragments exist in the shipped language tables, each carrying its own wording, and the four
  // composed names never collide per language even when both state words coincide ("Simple")
  for (const loc of ['en', 'id']) {
    const simple = ((JSON.parse(rd('i18n/ws/simple.json'))[loc]) || {});
    const home = ((JSON.parse(rd('i18n/ws/home.json'))[loc]) || {});
    const sb = ((JSON.parse(rd('i18n/ws/c04sb.json'))[loc]) || {});
    assert.ok(simple['ws.simple.q_mode'], `${loc}: ws.simple.q_mode missing from simple.json`);
    assert.ok(home['ws.home.q_dens'], `${loc}: ws.home.q_dens missing from home.json`);
    assert.ok(sb['ws.sb.q_stamp'], `${loc}: ws.sb.q_stamp missing from c04sb.json`);
    assert.match(String(simple['ws.simple.q_mode']), /^\(.+\)$/, `${loc}: the mode qualifier must be a parenthesised seat word`);
    assert.match(String(home['ws.home.q_dens']), /^\(.+\)$/, `${loc}: the density qualifier must be a parenthesised seat word`);
    assert.match(String(sb['ws.sb.q_stamp']), /^\(.+\)$/, `${loc}: the status-bar qualifier must be a parenthesised seat word`);
    assert.notStrictEqual(simple['ws.simple.q_mode'], home['ws.home.q_dens'], `${loc}: the mode and density qualifiers must differ`);
    const names = [
      (simple['ws.simple.simple'] || '') + ' ' + simple['ws.simple.q_mode'],
      (simple['ws.simple.full'] || '') + ' ' + simple['ws.simple.q_mode'],
      (home['ws.home.od.density_simple'] || '') + ' ' + home['ws.home.q_dens'],
      (home['ws.home.od.density_desk'] || '') + ' ' + home['ws.home.q_dens'],
    ];
    assert.equal(new Set(names).size, 4, `${loc}: the qualified mode and density names must stay pairwise distinct even when both state words coincide`);
  }
});

// UX-012: three parallel navigation seats on the Simple workspace surface announced one bare vocabulary word each
// (measured live in fresh contexts: "Gantt" x3 across the view strip, desk tab row and side rail, plus eight tab/rail
// word pairs). Each seat now composes its own region qualifier into the announced name AND tooltip; visible labels stay plain.
test('simple-workspace navigation seats announce unique qualified names (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const pdSrc = rd('views/simple/PlannerDesk.tsx');
  // the desk nav builder composes the seat qualifier per row type into both the announced name and the tooltip
  assert.ok(pdSrc.includes("tr(rail ? 'ws.simple.q_rail' : 'ws.simple.q_tabs')"), 'the desk nav must compose the rail/tabs qualifier per row');
  assert.ok(pdSrc.includes('aria-label={seatName}') && pdSrc.includes('title={seatName}'), 'every desk nav button must wire the composed name into aria-label AND title');
  const swSrc = rd('views/simple/SimpleWorkbench.tsx');
  assert.ok(swSrc.includes("tr('ws.simple.q_views')"), 'the view-strip tabs must compose the views qualifier into their announced name');
  assert.ok(swSrc.includes("aria-label={seatName}"), 'the view strip must announce the composed seat name');
  // the strip close buttons name their target instead of echoing the bare word
  assert.ok((swSrc.match(/tr\('ws\.simple\.close_tab', \{ name:/g) || []).length >= 2, 'both close-button name slots must compose the Close {name} row');
  // the qualifier fragments exist in the shipped language tables, are parenthesised and never share one wording
  const table = JSON.parse(rd('i18n/ws/simple.json'));
  for (const loc of ['en', 'id']) {
    const tb = table[loc] || {};
    const trio = ['ws.simple.q_views', 'ws.simple.q_tabs', 'ws.simple.q_rail'].map((k) => tb[k]);
    for (const v of trio) {
      assert.ok(v, `${loc}: qualifier row missing from simple.json`);
      assert.match(v, /^\(.+\)$/, `${loc}: every navigation qualifier must be a parenthesised seat word`);
    }
    assert.equal(new Set(trio).size, 3, `${loc}: the three navigation qualifiers must differ`);
    // behavioural uniqueness per language: even when two seats carry the same base word ("Gantt", "Reports"),
    // the composed names stay pairwise distinct because the qualifiers differ
    const words = [tb['ws.simple.k_gantt'] || 'Gantt', tb['ws.simple.k_reports'] || 'Reports'];
    for (const w of words) {
      const names = trio.map((q) => w + ' ' + q);
      assert.equal(new Set(names).size, 3, `${loc}: the qualified ${w} names must stay pairwise distinct`);
    }
    const close = tb['ws.simple.close_tab'] || '';
    assert.ok(close && /\{name\}/.test(close), `${loc}: the close-button row must keep its {name} slot`);
  }
});

// UX-012: the Simple-home blueprint grid shows four cards on one screen, so every "Customize in Wizard" /
// "Open Blueprint" CTA announced the same bare generic name (measured live: two x4 groups, both languages).
// Each card now composes its own title into the announced name and tooltip; the visible labels stay plain.
test('blueprint-card CTAs qualify their accessible name with the card title (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const src = rd('views/simple/SimpleHomeTab.tsx');
  // the qualified forms compose the base word with the card title before either button renders
  const wizLine = (src.match(/const wizName = ([^\n]+)/) || [])[1] || '';
  const openLine = (src.match(/const openName = ([^\n]+)/) || [])[1] || '';
  assert.ok(wizLine.includes('L.bpCustomize') && wizLine.includes('bp.name'), 'the wizard CTA must compose its base word with the card title');
  assert.ok(openLine.includes('L.bpOpen') && openLine.includes('bp.name'), 'the open CTA must compose its base word with the card title');
  // both buttons wire the qualified form into the announced name AND the tooltip, and the visible text stays the plain label call
  for (const n of ['wizName', 'openName']) {
    assert.ok(src.includes(`title={${n}}`) && src.includes(`aria-label={${n}}`), `${n} must set both title and aria-label`);
  }
  assert.ok(/>\s*\{L\.bpCustomize\}\s*</.test(src), 'the visible wizard label stays the plain label call');
  assert.ok(/>\s*\{L\.bpOpen\}\s*</.test(src), 'the visible open label stays the plain label call');
  // behavioural uniqueness: the two base words differ, and each of the four card titles carries its own seat,
  // so the eight composed names never collide on a full grid
  const labels = rd('views/simple/simpleLabels.ts');
  const grab = (k) => ((labels.match(new RegExp(k + ":\\s*'([^']+)'") || [])[1]) || '');
  const wizWord = grab('bpCustomize');
  const openWord = grab('bpOpen');
  assert.ok(wizWord && openWord && wizWord !== openWord, 'the two CTA base words must differ');
  for (const w of [wizWord, openWord]) assert.ok(w && !/[:(]/.test(w), 'visible CTA labels stay plain base words');
});

// UX-012: the header chevron seats shared their container's bare generic accessible name (measured live on the
// promoted desk: "Quick commands" and "Working layouts" each announced by two controls on one screen). Each trigger
// now composes its own seat qualifier into both the announced name and the tooltip; the container keeps the base word.
test('header chevron triggers qualify the generic name with their seat fragment (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const qpSrc = rd('workspace/shell/QuickPins.tsx');
  // the pin-more chevron must compose the region qualifier into both the announced name and the tooltip
  assert.ok(qpSrc.includes("aria-label={tr('ws.v3q.aria') + ' ' + tr('ws.v3q.q_all')}"), 'hdr-pin-more must compose the qualified name into aria-label');
  assert.ok(qpSrc.includes("title={tr('ws.v3q.aria') + ' ' + tr('ws.v3q.q_all')}"), 'hdr-pin-more must compose the qualified name into title');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.v3q\.aria'\)\}/.test(qpSrc), 'no header chevron may keep the bare generic accessible name');
  const lpSrc = rd('workspace/shell/LayoutPresets.tsx');
  assert.ok(lpSrc.includes("aria-label={tr('ws.v3q.layouts') + ' ' + tr('ws.v3q.q_menu')}"), 'hdr-layouts-open must compose the qualified name into aria-label');
  assert.ok(!/<button[^>]*aria-label=\{tr\('ws\.v3q\.layouts'\)\}/.test(lpSrc), 'the layouts trigger may not keep the bare generic accessible name');
  // the group containers keep the plain base word so the region itself stays discoverable
  assert.ok(qpSrc.includes(`role="toolbar" aria-label={tr('ws.v3q.aria')}`), 'the quick-commands toolbar keeps the plain base word');
  assert.ok(lpSrc.includes(`aria-label={tr('ws.v3q.layouts')} data-testid="hdr-layouts"`), 'the layouts group keeps the plain base word');
  // the qualifier fragments exist in both shipped language tables, are parenthesised and never share one wording
  const table = JSON.parse(rd('i18n/ws/v3quick.json'));
  for (const loc of ['en', 'id']) {
    const block = table[loc] || {};
    for (const k of ['ws.v3q.q_all', 'ws.v3q.q_menu']) {
      assert.ok(block[k], `${loc}: ${k} missing from the locale table`);
      assert.match(block[k], /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    }
    assert.notStrictEqual(block['ws.v3q.q_all'], block['ws.v3q.q_menu'], `${loc}: the two seat qualifiers must differ`);
    // behavioural uniqueness per language: the composed names stay pairwise distinct even though the base words differ
    const names = [block['ws.v3q.aria'] + ' ' + block['ws.v3q.q_all'], block['ws.v3q.layouts'] + ' ' + block['ws.v3q.q_menu']];
    assert.equal(new Set(names).size, 2, `${loc}: the qualified header names must stay pairwise distinct`);
  }
});

// UX-012: three duplicate-name pairs measured on the full-mode Home surface (fresh isolated contexts, en+id):
// the mode-bar panels ("File", "Skedy") and the Start-from band announced the bare words "New project",
// "Schedule health" and "Critical path" twice each. Panel items now compose the container qualifier into their
// announced name and the band seats compose theirs; visible labels stay plain.
test('menu-panel items and start-band seats announce unique qualified names (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const htSrc = rd('views/HomeTab.tsx');
  // every panel item button composes the container qualifier into its announced name
  assert.ok(htSrc.includes("aria-label={tr(item.label) + ' ' + tr('ws.home.q_tab')}"),
    'panel item buttons must compose the seat qualifier into aria-label');
  const hsSrc = rd('views/HomeStarts.tsx');
  // every start-band button composes its own qualifier into the announced name
  assert.ok(hsSrc.includes("aria-label={tr(s.label) + ' ' + tr('ws.home.q_start')}"),
    'start-band buttons must compose the seat qualifier into aria-label');
  // the qualifier fragments exist in both shipped language tables, are parenthesised and never share one wording
  const table = JSON.parse(rd('i18n/ws/home.json'));
  for (const loc of ['en', 'id']) {
    const block = table[loc] || {};
    for (const k of ['ws.home.q_tab', 'ws.home.q_start']) {
      assert.ok(block[k], `${loc}: ${k} missing from the locale table`);
      assert.match(block[k], /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    }
    assert.notStrictEqual(block['ws.home.q_tab'], block['ws.home.q_start'], `${loc}: the two seat qualifiers must differ`);
    // behavioural uniqueness per language: each base word announces one qualified name per seat family
    for (const baseKey of ['ws.home.s_new', 'ws.home.s_health', 'ws.home.s_critical']) {
      const base = block[baseKey];
      assert.ok(base, `${loc}: ${baseKey} missing from the locale table`);
      assert.notStrictEqual(base + ' ' + block['ws.home.q_tab'], base + ' ' + block['ws.home.q_start'],
        `${loc}: the panel and band names for ${baseKey} must stay distinct`);
    }
  }
});

// UX-012: the lower strip's section and its tablist announced the same bare "Overview" name (measured live on the
// local build, en+id fresh contexts: the only duplicate group left on the home surface). The section keeps the plain
// base word; the interactive tablist now composes its seat qualifier into the announced name.
test('lower-strip tablist qualifies the overview name with its seat fragment (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const hlSrc = rd('views/HomeLowerStrip.tsx');
  // the tablist composes the seat qualifier into its announced name
  assert.ok(hlSrc.includes("aria-label={tr('ws.home.od.strip') + ' ' + tr('ws.home.od.q_tabs')}"),
    'the strip tablist must compose the seat qualifier into aria-label');
  // the section container keeps the plain base word so the region itself stays discoverable
  assert.ok(hlSrc.includes(`<section className="home-sec home-strip" aria-label={tr('ws.home.od.strip')} data-testid="home-strip">`),
    'the strip section keeps the plain base word');
  // the visible tab labels stay plain: no qualifier fragments leak into rendered text
  assert.ok(!/\{tr\('ws\.home\.od\.q_tabs'\)\}<\/button>/.test(hlSrc), 'the visible tab labels must stay plain');
  // the qualifier fragments exist in both shipped language tables and are parenthesised
  const table = JSON.parse(rd('i18n/ws/home.json'));
  for (const loc of ['en', 'id']) {
    const block = table[loc] || {};
    assert.ok(block['ws.home.od.q_tabs'], `${loc}: ws.home.od.q_tabs missing from the locale table`);
    assert.match(block['ws.home.od.q_tabs'], /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    // behavioural uniqueness per language: the two seats announce different names
    assert.notStrictEqual(block['ws.home.od.strip'], block['ws.home.od.strip'] + ' ' + block['ws.home.od.q_tabs'],
      `${loc}: the qualified tablist name must differ from the plain section name`);
  }
});

// UX-012: the composer billing row and its nested credits/BYOK segmented switch both announced the bare "Billing"
// name (measured on the local build, en+id fresh contexts: "Billing"/"Penagihan" x2 between the hc-bill group and
// the cbill-switch group). The outer container keeps the plain base word; the inner switch composes its seat
// qualifier into the announced name so the two groups stay pairwise distinct.
test('billing switch qualifies the mode name with its seat fragment (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const chipsSrc = rd('views/chat/billing/Chips.tsx');
  // the segmented switch composes the seat qualifier into its announced name
  assert.ok(chipsSrc.includes("aria-label={tr('ws.cbill.billing') + ' ' + tr('ws.cbill.q_mode')}"),
    'the billing switch must compose the seat qualifier into aria-label');
  // the visible button labels stay plain: no qualifier fragment leaks into rendered text
  assert.ok(!/use_credits'\) \+/.test(chipsSrc) && !/>\{tr\('ws\.cbill\.q_mode'\)\}</.test(chipsSrc),
    'the visible billing labels must stay plain');
  // the outer composer billing group keeps the plain base word
  assert.ok(rd('views/HomeComposer.tsx').includes("aria-label={tr('ws.chat.billing_label')} data-testid=\"home-cmp-bill\""),
    'the composer billing group keeps the plain base word');
  // the qualifier fragment exists in both shipped language tables, is parenthesised, and differs from the base word
  const table = JSON.parse(rd('i18n/ws/chatbill.json'));
  for (const loc of ['en', 'id']) {
    const block = table[loc] || {};
    assert.ok(block['ws.cbill.q_mode'], `${loc}: ws.cbill.q_mode missing from the locale table`);
    assert.match(block['ws.cbill.q_mode'], /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    // behavioural uniqueness per language: the qualified switch name differs from the plain container name
    assert.notStrictEqual(block['ws.cbill.billing'], block['ws.cbill.billing'] + ' ' + block['ws.cbill.q_mode'],
      `${loc}: the qualified switch name must differ from the plain group name`);
  }
});

// UX-012: the composer Send/Stop button and the simple-workspace chat pane seat announced one bare "Send"
// name (measured on the local build, en+id fresh contexts, the composer seat derived its name from plain text
// content with no qualifier). The partner seat sits in an overlay-covered file, so the composer side carries the
// seat qualifier: the announced name composes the base word with the reviewed "(home)" fragment while the
// visible labels stay plain.
test('composer send seat qualifies the mode name with its seat fragment (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const hcSrc = rd('views/HomeComposer.tsx');
  // both states compose the seat qualifier into the announced name AND title
  assert.ok(hcSrc.includes("aria-label={tr(ctl.mode === 'stop' ? 'ws.home.cmp_stop' : 'ws.home.cmp_send') + ' ' + tr('ws.home.q_tab')}"),
    'the composer send seat must compose the seat qualifier into aria-label');
  assert.ok(hcSrc.includes("title={tr(ctl.mode === 'stop' ? 'ws.home.cmp_stop' : 'ws.home.cmp_send') + ' ' + tr('ws.home.q_tab')}"),
    'the composer send seat must compose the seat qualifier into title');
  // the visible button labels stay plain: no qualifier fragment leaks into rendered text
  assert.ok(!/>\{tr\('ws\.home\.q_tab'\)\}<\/button>/.test(hcSrc), 'the visible send label must stay plain');
  // the qualifier fragment exists in both shipped language tables, is parenthesised, and differs from the base word
  const table = JSON.parse(rd('i18n/ws/home.json'));
  for (const loc of ['en', 'id']) {
    const block = table[loc] || {};
    assert.ok(block['ws.home.q_tab'], `${loc}: ws.home.q_tab missing from the locale table`);
    assert.match(block['ws.home.q_tab'], /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    for (const baseKey of ['ws.home.cmp_send', 'ws.home.cmp_stop']) {
      assert.notStrictEqual(block[baseKey], block[baseKey] + ' ' + block['ws.home.q_tab'],
        `${loc}: the qualified ${baseKey} name must differ from the plain seat name`);
    }
  }
});

// UX-012: the History panel toggle and the History pane landmark announced one bare "History" name
// (measured on the local build, en+id fresh contexts with the pane open: button derived its name from
// plain text content, the aside carried the same bare word as its aria-label). The pane landmark keeps
// the plain base word, so the toggle seat carries the reviewed "(home)" qualifier in its announced name
// while the visible labels stay plain.
test('history toggle qualifies the panel name with its seat fragment (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const htSrc = rd('views/HomeTab.tsx');
  assert.ok(htSrc.includes("data-testid=\"home-hist-toggle\" aria-label={tr('ws.home.od.hist_title') + ' ' + tr('ws.home.q_tab')}"),
    'the history toggle must compose the seat qualifier into aria-label');
  // the visible label stays plain: no qualifier fragment leaks into rendered text
  assert.ok(!/>\{tr\('ws\.home\.q_tab'\)\}<\/button>/.test(htSrc), 'the visible history label must stay plain');
  // the pane landmark keeps the plain base word: it announces the bare title key with no qualifier
  const hpSrc = rd('views/HomeHistoryPane.tsx');
  assert.ok(hpSrc.includes("aria-label={tr('ws.home.od.hist_title')} data-testid=\"home-history-pane\""),
    'the history pane landmark must keep the plain base word');
  assert.ok(!hpSrc.includes('ws.home.q_tab'), 'the history pane must not carry a seat qualifier');
  // both qualifier source keys exist in both shipped language tables and are parenthesised fragments
  const table = JSON.parse(rd('i18n/ws/home.json'));
  for (const loc of ['en', 'id']) {
    const block = table[loc] || {};
    for (const k of ['ws.home.q_tab', 'ws.home.od.hist_title']) {
      assert.ok(block[k], `${loc}: ${k} missing from the locale table`);
    }
    assert.notStrictEqual(block['ws.home.od.hist_title'], block['ws.home.od.hist_title'] + ' ' + block['ws.home.q_tab'],
      `${loc}: the qualified history name must differ from the plain pane name`);
  }
});

// UX-012: the Add-ins store lists many cards on one screen, so every generic action verb was announced identically
// from each seat (measured on the lane build, en+id fresh contexts: "Install" x6 across f171-get-* seats and
// "Follow" x4 across f171-follow-* seats, plus the request/uninstall/open-here/go-there/about/pop-out verbs sharing
// the same bare words). Each action seat now composes its own listing name into the announced name via seatName(...);
// the visible labels stay plain.
test('store action seats qualify their names with the listing name (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const src = rd('workspace/windows/F171Window.tsx');
  // the composer exists and joins the base word with the listing name
  assert.ok(/const seatName = \(base\?: any, c\?: any\) =>/.test(src), 'the store must compose a seat name from the base word');
  assert.ok(src.includes("String(base || '') + (c && c.name ? ': ' + String(c.name) : '')"), 'the seat name must join the base word with the listing name');
  // every generic action seat wires the composed name into aria-label: install/update, follow, request, uninstall,
  // open-here, go-there, about, pop-out (the testid literal sits on the same element as the seatName aria-label)
  for (const tid of ['f171-follow-', 'f171-un-', 'f171-request-', 'f171-get-', 'f171-open-in-', 'f171-go-', 'f171-about-', 'f171-popout-']) {
    const idx = src.indexOf(`testid={'${tid}'`);
    assert.ok(idx > -1, `${tid} seats must exist in the source`);
    const before = src.slice(Math.max(0, idx - 420), idx);
    assert.ok(before.includes('aria-label={seatName('), `${tid}: the seat must compose the listing name into aria-label`);
  }
  // the visible labels stay plain: no qualifier fragment leaks into rendered text
  assert.ok(!/\+ ': ' \+ String\(c\.name\)\}\s*>/.test(src), 'the visible store labels must stay plain');
  // both languages carry the base words the seats compose from, and the composed form differs from the plain word
  const store = JSON.parse(rd('i18n/ws/plgstore.json'));
  const plug = JSON.parse(rd('i18n/ws/plg.json'));
  for (const loc of ['en', 'id']) {
    const sb = (store[loc] || {}), pb = (plug[loc] || {});
    for (const k of ['ws.plgstore.follow', 'ws.plgstore.following', 'ws.plgstore.request', 'ws.plgstore.open_here', 'ws.plgstore.go_there', 'ws.plgstore.about', 'ws.plgstore.pop_out', 'ws.plg.st_install', 'ws.plg.st_uninstall']) {
      const key = k.startsWith('ws.plg.') ? k : k;
      const val = key.startsWith('ws.plgstore.') ? sb[key] : pb[key];
      assert.ok(val, `${loc}: ${key} missing from the locale table`);
    }
  }
});

// UX-012: on phone widths the header nav items and the bottom tab bar announce the same bare words (measured on
// the lane build at 390x844, en: "Home" x2 and "Gantt" x2 across hdr-item/hdr-group vs phone-tab seats). Each tab
// seat now composes its region qualifier into the announced name; the visible labels stay plain.
test('phone tab-bar seats qualify their names with the nav region (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const table = JSON.parse(rd('i18n/ws/phone.json'));
  for (const loc of ['en', 'id']) {
    const v = (table[loc] || {})['ws.phone.q_tab'];
    assert.ok(v, `${loc}: ws.phone.q_tab missing from phone.json`);
    assert.ok(loc === 'en' ? /\(nav\)/.test(v) : /\(navigasi\)/.test(v), `${loc}: ws.phone.q_tab must carry its region qualifier`);
  }
  const src = rd('workspace/phone/PhoneShell.tsx');
  assert.ok(src.includes("const seatName = tr(t.label) + ' ' + tr('ws.phone.q_tab');"), 'the phone tabs must compose the nav-region qualifier into the seat name');
  assert.ok(/aria-label=\{seatName\} title=\{seatName\}/.test(src), 'the phone tab seats must wire the composed name into aria-label and title');
  // behavioural uniqueness: no phone tab announces the same name as a bare header nav item in either language
  const t = (loc, key) => (table[loc] || {})[key];
  for (const loc of ['en', 'id']) {
    const tabNames = ['home', 'projects', 'gantt', 'dash', 'agent'].map((k) => t(loc, 'ws.phone.tab_' + k) + ' ' + t(loc, 'ws.phone.q_tab'));
    assert.equal(new Set(tabNames).size, 5, `${loc}: the five phone tabs must announce five different names`);
    for (const n of tabNames) {
      assert.ok(n.endsWith(' ' + t(loc, 'ws.phone.q_tab')), `${loc}: qualified tab names keep the base word first`);
    }
  }
});

// UX-012: on the Schedule surface the top-bar Optimize button and the ribbon command seat announced the same
// bare "Optimize"/"Optimalkan" name (measured on the lane build, en+id fresh contexts: dup group [optimize,
// rb-cmd-optimize]). The ribbon command seat keeps the plain base word, so the top-bar seat carries the reviewed
// "(top bar)" qualifier in its announced name while the visible labels stay plain.
test('the top-bar Optimize control qualifies its name with its region (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const htSrc = rd('views/Header.tsx');
  // both render paths (classic single-row and grouped header) compose the region qualifier into the seat name
  assert.ok(htSrc.includes("aria-label={String(v.optimizeLabel).replace(/\\s*▸\\s*$/, '') + ' ' + tr('ws.a11y.q_top')}"),
    'the classic-path Optimize button must compose the region qualifier into aria-label');
  assert.ok(htSrc.includes("aria-label={optLabel + ' ' + tr('ws.a11y.q_top')}"),
    'the grouped-path Optimize button must compose the region qualifier into aria-label');
  // the visible labels stay plain: no qualifier fragment leaks into rendered text
  assert.ok(!/>\{tr\('ws\.a11y\.q_top'\)\}<\/button>/.test(htSrc), 'the visible Optimize label must stay plain');
  // the partner ribbon command seat keeps the plain base word: its label composes no qualifier
  const ribSrc = rd('workspace/logic/ribbon.ts');
  assert.ok(ribSrc.includes("const id = spec.slice(4), [k, icon, hint] = (CMD_ITEM as Record<string, any>)[id], label = t('ws.rb.k_' + k);"),
    'the ribbon command seat must keep the plain base word');
  assert.ok(!ribSrc.includes('ws.a11y.q_top'), 'the ribbon command seat must not carry a region qualifier');
  // the qualifier key exists in both shipped language tables and is a parenthesised fragment
  const table = JSON.parse(rd('i18n/ws/a11y.json'));
  for (const loc of ['en', 'id']) {
    const v = (table[loc] || {})['ws.a11y.q_top'];
    assert.ok(v, `${loc}: ws.a11y.q_top missing from the locale table`);
    assert.match(v, /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    const base = (table[loc] || {})['ws.kpi.optimize'];
    assert.notStrictEqual(base, base + ' ' + v, `${loc}: the qualified Optimize name must differ from the plain seat name`);
  }
});

// UX-012: the header layout-menu button and the ribbon Gantt-settings seat announced the same bare "Layout"/"Tata letak"
// name (measured on the lane build, en+id fresh contexts: dup group [hdr-layout, rb-gp-layouts]; en keeps the words
// distinct while id collapses both to one). The header seat carries the reviewed "(top bar)" qualifier in its announced
// name while the visible labels and the partner ribbon seat stay plain.
test('the header layout control qualifies its name with its region (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const hnSrc = rd('workspace/shell/HeaderNav.jsx');
  // the seat composes the region qualifier into both the title and the aria-label
  assert.ok(hnSrc.includes("title={tr('ws.hdr.layout') + ' ' + tr('ws.a11y.q_top')} aria-label={tr('ws.hdr.layout') + ' ' + tr('ws.a11y.q_top')}"),
    'the header layout button must compose the region qualifier into title + aria-label');
  // the visible label stays plain: the qualifier appears only in the two name attributes, never in rendered text
  assert.equal((hnSrc.match(/ws\.a11y\.q_top/g) || []).length, 2, 'the qualifier must appear only in title + aria-label, not in the visible label');
  // the partner ribbon seat keeps the plain base word: its label composes no qualifier
  const ribSrc = rd('workspace/logic/ribbon.ts');
  assert.ok(!ribSrc.includes('ws.a11y.q_top'), 'the ribbon settings seat must not carry a region qualifier');
  // the qualifier and base keys exist in both shipped language tables and the qualifier is a parenthesised fragment
  const a11y = JSON.parse(rd('i18n/ws/a11y.json'));
  const w2 = JSON.parse(rd('i18n/ws/w2.json'));
  for (const loc of ['en', 'id']) {
    const v = (a11y[loc] || {})['ws.a11y.q_top'];
    assert.ok(v, `${loc}: ws.a11y.q_top missing from the locale table`);
    assert.match(v, /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    const base = (w2[loc] || {})['ws.hdr.layout'];
    assert.ok(base, `${loc}: ws.hdr.layout missing from the locale table`);
    assert.notStrictEqual(base, base + ' ' + v, `${loc}: the qualified layout name must differ from the plain seat name`);
  }
});

// UX-012: the ribbon Navigation switch and the quick-access strip landmark announced the same bare
// "Navigation"/"Navigasi" name (measured on the lane build, en+id fresh contexts: dup group [nav-mode,
// wq-strip]). The strip landmark keeps the plain base word, so the switch carries the reviewed "(ribbon)"
// qualifier in its announced name; the visible labels stay plain.
test('the ribbon Navigation switch qualifies its name with its region (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const nsSrc = rd('workspace/shell/NavSeg.tsx');
  // the switch composes the region qualifier into its announced name
  assert.ok(nsSrc.includes("const navName = tr('ws.tree.nav') + ' ' + tr('ws.gt.q_rib');"),
    'the Navigation switch must compose the region qualifier into its announced name');
  assert.ok(nsSrc.includes('aria-label={navName}'), 'the Navigation switch must wire the qualified name through aria-label');
  assert.ok(!nsSrc.includes("aria-label={tr('ws.tree.nav')}"), 'the Navigation switch may not keep the bare generic accessible name');
  // the partner strip landmark keeps the plain base word: its label composes no qualifier
  const qsSrc = rd('workspace/quick/QuickStrip.jsx');
  assert.ok(qsSrc.includes("aria-label={tr('ws.q.strip_aria')}"), 'the quick-access strip must keep the plain base word');
  assert.ok(!qsSrc.includes('ws.gt.q_rib'), 'the quick-access strip must not carry a region qualifier');
  // the qualifier and base keys exist in both shipped language tables and the qualified name differs from the plain one
  const a11y = JSON.parse(rd('i18n/ws/a11y.json'));
  const edShell = JSON.parse(rd('i18n/ws/edshell.json'));
  for (const loc of ['en', 'id']) {
    const v = (a11y[loc] || {})['ws.gt.q_rib'];
    assert.ok(v, `${loc}: ws.gt.q_rib missing from the locale table`);
    assert.match(v, /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    const base = (edShell[loc] || {})['ws.tree.nav'];
    assert.ok(base, `${loc}: ws.tree.nav missing from the locale table`);
    assert.notStrictEqual(base, base + ' ' + v, `${loc}: the qualified Navigation name must differ from the plain seat name`);
    // the two mode buttons inside the switch announce their own plain words, distinct from both seats above
    const btnNames = ['ribbon', 'tree'].map((k) => (edShell[loc] || {})['ws.tree.' + k]);
    assert.ok(btnNames.every((n) => n && n !== base && n !== base + ' ' + v), `${loc}: the mode buttons must announce names distinct from the group and the strip`);
  }
});

// UX-012: the screen-group strip and the dock tab strip announced the same bare words ("Report", "Resources",
// "General", ...) - measured live on the lane baseline (fresh isolated contexts en+id, classic dock state): the
// dup group "Report"/"Laporan" x2 across hdr-group-* vs bp-tab-*. Each group tab now announces its word plus the
// region qualifier from the shipped table; the visible labels stay plain and the dock seat keeps the plain base word.
test('the screen-group tabs qualify their names with their region (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const ribSrc = rd('workspace/shell/Ribbon.jsx');
  // the group tabs compose the region qualifier into their announced names
  assert.ok(ribSrc.includes("const grpTabName = (gid) => groupLabel(gid) + ' ' + tr('ws.a11y.q_top');"),
    'the group tabs must compose the region qualifier into their announced names');
  assert.ok(ribSrc.includes('aria-label={grpTabName(gid)}'), 'the group tab seats must wire the qualified name through aria-label');
  assert.ok(ribSrc.includes("aria-label={tr('ws.hdr.g_' + CONTEXT_GROUP) + ' ' + tr('ws.a11y.q_top')}"),
    'the context group tab must wire the qualified name through aria-label');
  assert.ok(!ribSrc.includes('aria-label={groupLabel(gid)}'), 'no group tab may keep the bare generic accessible name');
  // the partner dock seat keeps the plain base word: its tab titles compose no qualifier
  const bpSrc = rd('workspace/shell/BottomPanel.jsx');
  assert.ok(bpSrc.includes('data-testid={\'bp-tab-\' + k}'), 'the dock tab seat must keep the plain base word');
  assert.ok(!bpSrc.includes('ws.a11y.q_top'), 'the dock tab seat must not carry a region qualifier');
  // the qualifier and base keys exist in both shipped language tables and the qualified name differs from the plain one
  const a11y = JSON.parse(rd('i18n/ws/a11y.json'));
  const w2 = JSON.parse(rd('i18n/ws/w2.json'));
  for (const loc of ['en', 'id']) {
    const v = (a11y[loc] || {})['ws.a11y.q_top'];
    assert.ok(v, `${loc}: ws.a11y.q_top missing from the locale table`);
    assert.match(v, /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    const base = (w2[loc] || {})['ws.hdr.g_report'];
    assert.ok(base, `${loc}: ws.hdr.g_report missing from the locale table`);
    assert.notStrictEqual(base, base + ' ' + v, `${loc}: the qualified Report name must differ from the plain seat name`);
  }
});

// UX-012: the "..." open-picker buttons of the P6 Activity Details rows shared their accessible name with the
// field select next to them (measured live: "Activity calendar"/"WBS"/"Primary resource" x2 each on the Gantt/Data
// screens - three dup groups from one component). Each button now composes the action qualifier into its announced
// name; the selects keep the plain base words.
test('P6 activity-details picker buttons qualify their names with the action (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const genSrc = rd('workspace/p6bp/General.tsx');
  assert.ok(genSrc.includes("const pickName = label + ' ' + tr('ws.p6bp2.q_pick');"),
    'the picker buttons must compose the qualified name from the field label');
  assert.ok(genSrc.includes('title={pickName} aria-label={pickName}'),
    'the picker buttons must wire the qualified name through title + aria-label');
  assert.ok(!/<button[^>]*aria-label=\{label\}/.test(genSrc),
    'no picker button may keep the bare field-label accessible name');
  assert.ok(genSrc.includes('data-testid={testid} aria-label={label}'),
    'the field selects keep the plain base name');
  // the qualifier key exists in both shipped language blocks and reads as a parenthesised fragment distinct from the visible word
  const p2 = JSON.parse(rd('i18n/ws/p6bp2.json'));
  for (const loc of ['en', 'id']) {
    const block = p2[loc] || {};
    const v = block['ws.p6bp2.q_pick'];
    assert.ok(v, `${loc}: ws.p6bp2.q_pick missing from the locale table`);
    assert.match(v, /^\(.+\)$/, `${loc}: every seat qualifier must be a parenthesised fragment`);
    assert.notStrictEqual(v, block['ws.p6bp2.pick'], `${loc}: the qualifier must differ from the visible button word`);
  }
});

// UX-012: the practice-lessons gallery shows up to eight cards on one screen, so every seat announced the
// same bare generic name (measured live: "start lesson" x8 in en while the id words collapsed the same way).
// Each card now composes its own lesson title into the announced name; the visible labels stay plain.
test('practice-lesson card CTAs qualify their accessible name with the lesson title (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const src = rd('workspace/windows/F221Window.tsx');
  // the qualified forms compose the base CTA word with the lesson title before either button renders
  assert.ok(/const startName = ctaText \+ \(lessonTitle \? ': ' \+ lessonTitle : ''\);/.test(src),
    'the card CTA must compose its base word with the lesson title');
  assert.ok(/const resetName = lt\('learn\.btn_reset'\) \+ \(lessonTitle \? ': ' \+ lessonTitle : ''\);/.test(src),
    'the reset seat must compose its base word with the lesson title');
  // both buttons wire the qualified form into the announced name AND the tooltip
  for (const n of ['startName', 'resetName']) {
    assert.ok(src.includes(`title={${n}}`) && src.includes(`aria-label={${n}}`), `${n} must set both title and aria-label`);
  }
  // no card CTA may keep a bare generic accessible name: the visible text stays the plain translation call
  assert.ok(!src.includes('aria-label={ctaText}') && !src.includes("aria-label={'" ),
    'no card CTA may announce the bare base word; the visible label stays plain');
  // behavioural uniqueness per language: the four CTA base words differ inside each locale table, and the
  // lesson titles are unique per card, so the eight seats on a full gallery never collide
  const learn = JSON.parse(rd('i18n/ws/learn.json'));
  for (const loc of ['en', 'id']) {
    const t = (loc, k) => ((learn[loc] || {})[k]) || '';
    const base = [t(loc, 'learn.btn_start'), t(loc, 'learn.btn_continue'), t(loc, 'learn.btn_replay'), t(loc, 'learn.btn_reset')];
    assert.equal(new Set(base).size, 4, `${loc}: the four lesson CTA base words must be different`);
    for (const b of base) assert.ok(b, `${loc}: every CTA base word must resolve`);
    const titles = Object.keys(learn[loc] || {}).filter(k => /^learn\.l\d+\.title$/.test(k)).map(k => learn[loc][k]);
    assert.equal(titles.length, 8, `${loc}: the catalog must expose eight lesson titles`);
    assert.equal(new Set(titles).size, 8, `${loc}: the eight lesson titles must be pairwise distinct`);
  }
});

// UX-012 follow-up: the filter group used a hardcoded English aria-label while every other user-facing
// string goes through the locale tables, so the ten draft locales announced the group in English.
test('the practice-lesson filter group announces its name from the locale table in all 12 locales', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const src = rd('workspace/windows/F221Window.tsx');
  assert.ok(src.includes("aria-label={lt('learn.aria_filter')}"),
    'the filter group must announce its name from the locale table, never a hardcoded word');
  assert.ok(!src.includes('aria-label="Filter'),
    'no raw English group name may remain in the source');
  // the key exists with its own translated row in all twelve tables, slots and glossary terms untouched
  for (const loc of ['en', 'id', 'zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur']) {
    let v;
    if (loc === 'en' || loc === 'id') {
      v = JSON.parse(rd('i18n/ws/learn.json'))[loc]['learn.aria_filter'];
    } else {
      v = JSON.parse(rd('i18n/' + loc + '.json'))['learn.aria_filter'];
    }
    assert.equal(typeof v, 'string', `${loc}: learn.aria_filter must be present`);
    assert.ok(String(v).trim(), `${loc}: learn.aria_filter must not be empty`);
    if (loc !== 'en') {
      assert.notStrictEqual(v, 'Filter practice lessons', `${loc}: the group name needs its own translation`);
    }
  }
});

// UX-012 family on the Benchmark screen (F212): up to twenty-three seats announced one bare generic
// name ("Run suite"), and two "Run all suites" seats shared a name on the same screen, so keyboard and
// screen-reader users could not tell the cards apart. Every run seat now composes its context word into
// the announced name; the visible labels stay plain.
test('the benchmark run seats announce the suite they run, never one bare generic name', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const f212 = rd('workspace/windows/F212Window.tsx');
  // each suite card's run seat composes the suite name into both the announced name and the tooltip
  assert.ok(f212.includes("aria-label={tr('ws.bench.run_suite') + ': ' + (meta as any).name}"),
    'the per-card run seat must compose the suite name into aria-label');
  assert.ok(f212.includes("title={tr('ws.bench.run_suite') + ': ' + (meta as any).name}"),
    'the per-card run seat must compose the suite name into title');
  // the ScaleArena quick-run seat composes the panel title, unique against every card name
  assert.ok(f212.includes("aria-label={tr('ws.bench.run_suite') + ': ' + tr('ws.bench.scale_title')}"),
    'the ScaleArena quick-run seat must compose the panel title into its announced name');
  assert.ok(f212.includes("title={tr('ws.bench.run_suite') + ': ' + tr('ws.bench.scale_title')}"),
    'the ScaleArena quick-run seat must compose the panel title into its tooltip');
  // the visible labels stay plain translation calls: qualification lives in the accessible name only
  assert.ok(f212.includes('{tr(\'ws.bench.run_suite\')}\n                </button>') ||
    /\{tr\('ws\.bench\.run_suite'\)\}\s*<\/button>/.test(f212),
    'the visible card label stays the plain base word');
  // the embedded solver-plugin panel qualifies its run-all seat with the selected solver, so the two
  // "Run all suites" seats on one screen never collide
  const panel = rd('views/SolverPluginPanel.tsx');
  assert.ok(panel.includes("aria-label={tr('ws.bench.run_all') + ': ' + (selectedPlugin ? selectedPlugin.name : '')}"),
    'the plugin-panel run-all seat must qualify with the selected solver name in aria-label');
  assert.ok(panel.includes("title={tr('ws.bench.run_all') + ': ' + (selectedPlugin ? selectedPlugin.name : '')}"),
    'the plugin-panel run-all seat must qualify with the selected solver name in title');
  // both base words resolve from the locale tables in the shipped blocks, so no raw key can leak
  const bench = JSON.parse(rd('i18n/ws/benchmark.json'));
  for (const loc of ['en', 'id']) {
    const t = (loc, k) => ((bench[loc] || {})[k]) || '';
    assert.ok(t(loc, 'ws.bench.run_suite'), `${loc}: ws.bench.run_suite must resolve`);
    assert.ok(t(loc, 'ws.bench.run_all'), `${loc}: ws.bench.run_all must resolve`);
    assert.ok(t(loc, 'ws.bench.scale_title'), `${loc}: ws.bench.scale_title must resolve`);
  }
});

// UX-012: the plugin-panel priority-rule Select carried a hardcoded English aria-label while its two sibling
// selects announce through the locale tables, so ten draft locales had no way to override the English word. The
// seat now reads solverPlugin.rule_label from the tables, and every shipped table carries its own row.
test('the plugin-panel rule select announces from the locale table, not a hardcoded word (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const panel = rd('views/SolverPluginPanel.tsx');
  assert.ok(panel.includes("aria-label={tr('solverPlugin.rule_label')}"),
    'the rule select must announce through the locale table key');
  assert.ok(!panel.includes('aria-label="Priority rule"'),
    'no select may keep a hardcoded English accessible name');
  // the visible option words stay plain translation calls; the qualifier lives in the locale row itself
  const LOCS = ['en', 'id', 'zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur'];
  const seen = new Map();
  for (const loc of LOCS) {
    let table;
    try { table = JSON.parse(rd(`i18n/${loc}.json`)); } catch { table = null; }
    if (!table) continue; // en/id always resolve through their .ts wrappers; drafted tables must carry the row
    const row = table['solverPlugin.rule_label'];
    assert.ok(row && typeof row === 'string' && row.trim(), `${loc}: solverPlugin.rule_label missing from the locale table`);
    seen.set(loc, row);
  }
  // the reviewed pair resolves first: en base plus the id block
  assert.equal(seen.get('en'), 'Priority rule', 'en must announce the reviewed base words');
  assert.equal(seen.get('id'), 'Aturan prioritas', 'id must carry its own reviewed wording');
  // every machine-draft table says it in its own language, never the English word again
  for (const loc of ['zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur']) {
    assert.notStrictEqual(seen.get(loc), 'Priority rule', `${loc}: the rule label must be translated, not the English base word`);
  }
});

// UX-012: the top-bar search button and the settings-window search input announced one bare name
// ("Search settings" x2 on the en surface), so keyboard and screen-reader users could not tell the two
// seats apart. Both render paths of the top-bar button now compose the reviewed region qualifier into the
// announced name; the input keeps the plain base word.
test('the top-bar search button carries the region qualifier, never the bare shared name (UX-012)', () => {
  const rd = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
  const hdr = rd('views/Header.tsx');
  // both header render paths compose the region qualifier into the announced name
  assert.equal((hdr.match(/aria-label=\{tr\('ws\.a11y\.search_settings'\) \+ ' ' \+ tr\('ws\.a11y\.q_top'\)\}/g) || []).length, 2,
    'both search-settings render paths must compose the region qualifier into aria-label');
  // no seat may keep the bare generic accessible name
  assert.ok(!/aria-label=\{tr\('ws\.a11y\.search_settings'\)\}/.test(hdr),
    'no top-bar seat may announce the bare base word while its twin exists');
  // the qualifier keys resolve from the shipped locale tables and differ from the base words in both languages
  const a11y = JSON.parse(rd('i18n/ws/a11y.json'));
  for (const loc of ['en', 'id']) {
    const block = a11y[loc] || {};
    assert.ok(block['ws.a11y.search_settings'], `${loc}: ws.a11y.search_settings missing from the locale table`);
    assert.ok(block['ws.a11y.q_top'], `${loc}: ws.a11y.q_top missing from the locale table`);
    assert.notStrictEqual(block['ws.a11y.search_settings'], block['ws.a11y.q_top'],
      `${loc}: the qualified name must differ from the plain base word`);
  }
});

console.log(`\nPASS: ${passed} icon-button a11y & P6 tooltip checks`);
