import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDurationDays, formatDurationProse, DURATION_COL_HEADER } from '../src/util/durationFormat.js';
import { migrateSchedmateStorage, pruneLocalBackupBudget, BACKUP_BUDGET_BYTES } from '../src/util/storageMigrate.js';
import { resolveBootTarget } from '../src/workspace/logic/tabIsolation.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');

function fakeStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key(i) { return Array.from(m.keys())[i] ?? null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    _map: m,
  };
}

let pass = 0;
function check(name, fn) {
  fn();
  pass++;
  console.log('ok -', name);
}

check('N1: TermPopover provides accessible hover/focus popover with Glossary and Guide links', () => {
  const tp = readFileSync(resolve(root, 'app/src/help/TermPopover.jsx'), 'utf8');
  assert.match(tp, /role="tooltip"/);
  assert.match(tp, /data-testid="term-popover-glossary"/);
  assert.match(tp, /data-testid="term-popover-guide"/);
  assert.match(tp, /onMouseEnter=/);
  assert.match(tp, /onFocus=/);
  assert.match(tp, /Escape/);
  const gh = readFileSync(resolve(root, 'app/src/help/GlossaryHint.jsx'), 'utf8');
  assert.match(gh, /TermPopover/);
  const rib = readFileSync(resolve(root, 'app/src/workspace/shell/Ribbon.jsx'), 'utf8');
  assert.match(rib, /TermPopover/);
  const ci = readFileSync(resolve(root, 'app/src/workspace/shell/CalcIndicator.jsx'), 'utf8');
  assert.match(ci, /TermPopover/);
  const val = readFileSync(resolve(root, 'app/src/views/ValidationTab.jsx'), 'utf8');
  assert.match(val, /TermPopover/);
  const gen = readFileSync(resolve(root, 'app/src/workspace/p6bp/General.jsx'), 'utf8');
  assert.match(gen, /TermPopover/);
  const pb = readFileSync(resolve(root, 'app/src/projects/ParityBadge.jsx'), 'utf8');
  assert.match(pb, /TermPopover/);
});

check('N2: UnsavedBanner, ParityBanner, and SugCard separate text from buttons and explain Parity in plain words', () => {
  const ub = readFileSync(resolve(root, 'app/src/workspace/quick/UnsavedBanner.jsx'), 'utf8');
  assert.match(ub, /\.\{' '\}<\/span>/);
  const sh = readFileSync(resolve(root, 'app/src/views/analysis/Shell.jsx'), 'utf8');
  assert.match(sh, /whiteSpace:\s*'normal'/);
  assert.match(sh, /overflowWrap:\s*'break-word'/);
  const en = JSON.parse(readFileSync(resolve(root, 'app/src/i18n/en.json'), 'utf8'));
  assert.match(en['shell.parity_banner_other'], /P6 date check \(parity\)/);
  assert.match(en['shell.open_parity'], /P6 date check/);
  const fav = readFileSync(resolve(root, 'app/src/workspace/shell/Favs.jsx'), 'utf8');
  assert.match(fav, /activeFavToastOwner/);
  assert.match(fav, /<b>\{title\}:\{' '\}<\/b>/);
});

check('N3: Unified duration formatter produces consistent <n>d cells and Duration (working days) header', () => {
  assert.equal(DURATION_COL_HEADER, 'Duration (working days)');
  assert.equal(formatDurationDays(0), '0d');
  assert.equal(formatDurationDays(5), '5d');
  assert.equal(formatDurationDays(-4), '-4d');
  assert.equal(formatDurationDays(3, { signed: true }), '+3d');
  assert.equal(formatDurationDays(null), '—');
  assert.equal(formatDurationProse(1), '1 working day');
  assert.equal(formatDurationProse(5), '5 working days');
  const c04 = JSON.parse(readFileSync(resolve(root, 'app/src/i18n/ws/c04.json'), 'utf8'));
  assert.equal(c04.en['ws.calc.dg_c_dur'], 'Duration (working days)');
  assert.equal(c04.en['ws.calc.dg_wd'], '{n}d');
  const f10 = readFileSync(resolve(root, 'app/src/workspace/windows/F10DgResult.jsx'), 'utf8');
  assert.match(f10, /formatDurationDays\(r\.dur\)/);
  assert.match(f10, /formatDurationDays\(r\.drag\)/);
  assert.ok(!/r\.drag \+ ' d'/.test(f10), 'no mixed "5 d" in F10DgResult');
});

check('N4: /demo exposes visible How-to Center (F220) and Practice lessons (F221) in Header and SimpleTopBar', () => {
  const hdr = readFileSync(resolve(root, 'app/src/views/Header.jsx'), 'utf8');
  assert.match(hdr, /data-testid="hdr-demo-howto"/);
  assert.match(hdr, /data-testid="hdr-demo-lessons"/);
  assert.match(hdr, /data-testid="hdr-help-f221"/);
  const stb = readFileSync(resolve(root, 'app/src/views/simple/SimpleTopBar.jsx'), 'utf8');
  assert.match(stb, /data-testid="planner-help-f220"/);
  assert.match(stb, /data-testid="planner-help-f221"/);
});

check('N5: /help and /howto never switch to last account project; preserve current tab or no-project context', () => {
  // No tab project + ?r=220 -> source='url' with null project (blocks MRU account resume)
  const b1 = resolveBootTarget({ urlView: { right: 'F220' }, tabState: { projectId: null, projectCode: null } });
  assert.equal(b1.source, 'url');
  assert.equal(b1.projectCode, null);
  assert.equal(b1.right, 'F220');

  // Existing tab project + ?r=220 -> stays on current tab project
  const b2 = resolveBootTarget({ urlView: { right: 'F220' }, tabState: { projectId: 7, projectCode: 'PRJ-DEMO', cutoffId: 2 } });
  assert.equal(b2.source, 'session');
  assert.equal(b2.projectCode, 'PRJ-DEMO');
  assert.equal(b2.right, 'F220');

  // Server redirects preserve /demo referer
  const rust = readFileSync(resolve(root, 'engine-rs/crates/solvarium-server/src/main.rs'), 'utf8');
  assert.match(rust, /\/demo\?r=220/);
  const node = readFileSync(resolve(root, 'deploy/serve.mjs'), 'utf8');
  assert.match(node, /\/demo\?r=220/);
});

check('S7: migrateSchedmateStorage deletes old schedmate.* keys and pruneLocalBackupBudget caps oversized backups while preserving primary project copy', () => {
  const big = 'x'.repeat(180_000);
  const st = fakeStorage({
    'schedmate.fuseStrip': '1',
    'schedmate.navmode': 'ribbon',
    'schedmate.onboarding.local': '{"done":true}',
    'airl.projects.v1.p.2': big,
    'airl.projects.v1.bak': JSON.stringify({
      seq: 3,
      items: [
        { id: 1, pid: 1, at: 1000, bytes: big.length },
        { id: 2, pid: 1, at: 2000, bytes: big.length },
        { id: 3, pid: 1, at: 3000, bytes: big.length },
      ],
    }),
    'airl.projects.v1.bak.1': big,
    'airl.projects.v1.bak.2': big,
    'airl.projects.v1.bak.3': big,
    'airl.projects.v1.bak.99': big, // orphan
    'airl.ws.F05.auto.1.1': JSON.stringify({ v: 1, at: 1000, edits: 1, pad: big }),
    'airl.ws.F05.auto.1.2': JSON.stringify({ v: 1, at: 2000, edits: 2, pad: big }),
    'airl.ws.F05.auto.1.3': JSON.stringify({ v: 1, at: 3000, edits: 3, pad: big }),
  });

  const res = migrateSchedmateStorage(st);
  assert.equal(res.migrated, 3);
  assert.equal(res.deleted, 3);
  assert.equal(st.getItem('schedmate.fuseStrip'), null);
  assert.equal(st.getItem('schedmate.navmode'), null);
  assert.equal(st.getItem('schedmate.onboarding.local'), null);
  assert.equal(st.getItem('solv.fuseStrip'), '1');
  assert.equal(st.getItem('solv.navmode'), 'ribbon');
  assert.equal(st.getItem('solv.onboarding.local'), '{"done":true}');

  // Primary project copy is NEVER touched
  assert.equal(st.getItem('airl.projects.v1.p.2'), big);
  // Orphan backup removed
  assert.equal(st.getItem('airl.projects.v1.bak.99'), null);
  // Oldest backups trimmed to stay within BACKUP_BUDGET_BYTES (360k -> keeps latest 2 of 180k, drops bak.1)
  assert.equal(st.getItem('airl.projects.v1.bak.3'), big);
  assert.equal(st.getItem('airl.projects.v1.bak.1'), null);
  // Stale autosaves trimmed, newest kept
  assert.ok(st.getItem('airl.ws.F05.auto.1.3') != null);
  assert.equal(st.getItem('airl.ws.F05.auto.1.1'), null);

  // Explicit budget check
  const stSmall = fakeStorage({
    'airl.projects.v1.bak': JSON.stringify({ seq: 2, items: [{ id: 1, at: 10, bytes: 200 }, { id: 2, at: 20, bytes: 200 }] }),
    'airl.projects.v1.bak.1': 'a'.repeat(200),
    'airl.projects.v1.bak.2': 'b'.repeat(200),
  });
  const p = pruneLocalBackupBudget(stSmall, { maxBytes: 250 });
  assert.equal(p.removedBackups, 1);
  assert.equal(stSmall.getItem('airl.projects.v1.bak.1'), null);
  assert.equal(stSmall.getItem('airl.projects.v1.bak.2'), 'b'.repeat(200));
  assert.ok(BACKUP_BUDGET_BYTES <= 400_000);
});

console.log(`PASS (${pass} checks)`);
