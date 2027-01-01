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

// UX-012: one UndoMenu component renders in three regions (top bar, quick strip, ribbon) and every instance
// announced the same bare "Undo" name (measured live: 3 identically-named controls on Gantt/Data). Each instance
// now composes its region qualifier into both the button and the caret names; visible text stays short.
test('the Undo control qualifies its accessible name with its region (UX-012)', () => {
  const umSrc = fs.readFileSync(path.join(SRC, 'views/UndoMenu.tsx'), 'utf8');
  assert.ok(umSrc.includes("const region = strip ? tr('ws.undo.q_strip') : ribbon ? tr('ws.undo.q_rib') : tr('ws.undo.q_top');"), 'the Undo control must select its region qualifier from the shipped tables');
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
    const strip = block['ws.undo.q_strip'];
    const rib = block['ws.undo.q_rib'];
    assert.ok(top && strip && rib, `${loc}: the Undo region qualifier keys must exist`);
    assert.notStrictEqual(top, strip, `${loc}: the top-bar and quick-access qualifiers must differ`);
    assert.notStrictEqual(strip, rib, `${loc}: the quick-access and ribbon qualifiers must differ`);
  }
  assert.match(w2.en['ws.undo.q_top'], /top bar/i);
  assert.match(w2.en['ws.undo.q_strip'], /quick access/i);
  assert.match(w2.id['ws.undo.q_top'], /bilah atas/i);
  assert.match(w2.id['ws.undo.q_strip'], /akses cepat/i);
});

console.log(`\nPASS: ${passed} icon-button a11y & P6 tooltip checks`);
