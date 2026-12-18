import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatToolbarTip, p6EquivalentFor } from '../src/onboarding/p6Tooltips.js';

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
  const fsSrc = fs.readFileSync(path.join(SRC, 'workspace/components/FilterSortMenu.jsx'), 'utf8');
  assert.ok(fsSrc.includes("formatToolbarTip(id === 's' ? 'fs:sort' : 'fs:filters'"), 'fs-s-open must use P6 tooltip');
  assert.ok(fsSrc.includes('title={tip} aria-label={tip}'), 'fs-s-open must set both title and aria-label');

  const selSrc = fs.readFileSync(path.join(SRC, 'workspace/components/SelectorBar.jsx'), 'utf8');
  assert.ok(selSrc.includes("formatToolbarTip('f20:level'"), 'f20-level-n must use P6 tooltip');
  assert.ok(selSrc.includes('aria-label={lbl} title={lbl}'), 'f20-level-n must set both aria-label and title');

  const inspSrc = fs.readFileSync(path.join(SRC, 'workspace/shell/InspectorPanel.jsx'), 'utf8');
  assert.ok(inspSrc.includes("formatToolbarTip('insp:' + k"), 'insp-tab-* must use P6 tooltip');
});

console.log(`\nPASS: ${passed} icon-button a11y & P6 tooltip checks`);
