import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrateSchedmateStorage, readSolvKey, writeSolvKey, MIGRATED_FLAG } from '../src/util/storageMigrate.js';
import { expandDurationUnit, formatFinishDate, formatCpmToast } from '../src/workspace/logic/commands.js';
import { addStrings } from '../src/i18n/index.js';
import w3ui from '../src/i18n/ws/w3ui.json' with { type: 'json' };

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');

const en = {};
for (const [k, v] of Object.entries(w3ui)) if (Array.isArray(v)) en[k] = v[0];
addStrings({ en });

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

check('S1: /help and /howto are open in Caddy, Rust server, and Node serve.mjs', () => {
  const caddy = readFileSync(resolve(root, 'deploy/caddy/Caddyfile.accounts'), 'utf8');
  assert.match(caddy, /@open path[^\n]*\/help\b[^\n]*\/howto\b/);
  const rust = readFileSync(resolve(root, 'engine-rs/crates/solvarium-server/src/main.rs'), 'utf8');
  assert.match(rust, /"\/help"\s*\|\s*"\/help\/"\s*\|\s*"\/howto"\s*\|\s*"\/howto\/"/);
  assert.match(rust, /\/\?r=220/);
  assert.match(rust, /\/docs\//);
  const node = readFileSync(resolve(root, 'deploy/serve.mjs'), 'utf8');
  assert.match(node, /pathname === '\/help' \|\| pathname === '\/help\/' \|\| pathname === '\/howto'/);
});

check('S1: Header exposes always-visible HelpMenu with F220, Glossary, and /docs', () => {
  const hdr = readFileSync(resolve(root, 'app/src/views/Header.jsx'), 'utf8');
  assert.match(hdr, /data-testid="help-link"/);
  assert.match(hdr, /data-testid="hdr-help-f220"/);
  assert.match(hdr, /data-testid="hdr-help-glossary"/);
  assert.match(hdr, /data-testid="hdr-help-docs"/);
  const login = readFileSync(resolve(root, 'app/src/landing/LoginPage.jsx'), 'utf8');
  assert.match(login, /data-testid="login-help-docs"/);
  const styles = readFileSync(resolve(root, 'app/src/styles.css'), 'utf8');
  assert.ok(!/\[data-testid="help-link"\]\s*\{\s*display:\s*none/.test(styles), 'styles.css must never display:none help-link');
});

check('S1/S4: Onboarding Welcome uses centered modal instead of right chat dock', () => {
  const host = readFileSync(resolve(root, 'app/src/onboarding/PlannerOnboardingHost.jsx'), 'utf8');
  assert.match(host, /className="po-welcome-backdrop"/);
  assert.match(host, /className="po-welcome-modal"/);
  const css = readFileSync(resolve(root, 'app/src/onboarding/planner-onboarding.css'), 'utf8');
  assert.match(css, /\.po-welcome-modal\s*\{/);
  assert.match(css, /\.po-dock\s*\{[^}]*left:\s*16px/);
});

check('S3: F9 toast uses plain English with finish date, expanded working days, and warning count', () => {
  assert.equal(expandDurationUnit('wd', 1), 'working day');
  assert.equal(expandDurationUnit('wd', 5), 'working days');
  assert.equal(expandDurationUnit('d', 2), 'calendar days');
  assert.equal(formatFinishDate('2027-01-23'), '23 Jan 2027');
  const msg = formatCpmToast({ span: 5, unit: 'wd', finishDate: '23 Jan 2027', warnings: 0 });
  assert.equal(msg, 'Schedule calculated. Project finishes 23 Jan 2027 (5 working days after the data date). 0 warnings — View report');
  assert.ok(!/\bwd\b/.test(msg), 'no raw wd abbreviation in F9 toast');
});

check('S3: Status chips have plain-English tooltips and % complete type has hints + Guide 16 link', () => {
  const c04sb = JSON.parse(readFileSync(resolve(root, 'app/src/i18n/ws/c04sb.json'), 'utf8'));
  assert.ok(c04sb.en['ws.sb.calc_none_title'].includes('F9'));
  const undo = JSON.parse(readFileSync(resolve(root, 'app/src/i18n/ws/undosave.json'), 'utf8'));
  assert.ok(undo.en['ws.sv.st_never_tip'].includes('Save'));
  const a11y = JSON.parse(readFileSync(resolve(root, 'app/src/i18n/ws/a11y.json'), 'utf8'));
  assert.ok(a11y.en['ws.kpi.stages_tip'].includes('Leveled'));
  const gen = readFileSync(resolve(root, 'app/src/workspace/p6bp/General.jsx'), 'utf8');
  assert.match(gen, /data-testid="p6bp-pct-hint"/);
  assert.match(gen, /data-testid="p6bp-pct-guide"/);
  assert.match(gen, /data-testid="p6bp-pct-glossary"/);
  assert.match(gen, /weekly-progress-lookahead/);
  const ribbon = readFileSync(resolve(root, 'app/src/workspace/shell/Ribbon.jsx'), 'utf8');
  assert.match(ribbon, /data-testid="hdr-status-help"/);
  assert.match(ribbon, /schedule-f9-critical-path/);
  assert.match(ribbon, /baselines-and-compare/);
  const calc = readFileSync(resolve(root, 'app/src/workspace/shell/CalcIndicator.jsx'), 'utf8');
  assert.match(calc, /data-testid="ws-incr-guide14"/);
  assert.match(calc, /data-testid="ws-incr-glossary"/);
  const val = readFileSync(resolve(root, 'app/src/views/ValidationTab.jsx'), 'utf8');
  assert.match(val, /data-testid="solvahealth-help-link"/);
});

check('Addendum: permanent F-numbers shown in header badge, ViewTabs, and tabbed WindowHost', () => {
  const hdr = readFileSync(resolve(root, 'app/src/views/Header.jsx'), 'utf8');
  assert.match(hdr, /data-testid="hdr-screen-fid"/);
  const wh = readFileSync(resolve(root, 'app/src/workspace/WindowHost.jsx'), 'utf8');
  assert.match(wh, /data-testid=\{'ws-tab-fid-' \+ k\}/);
  assert.match(wh, /data-testid=\{'ws-win-fid-' \+ g\.active\}/);
  const vt = readFileSync(resolve(root, 'app/src/workspace/quick/ViewTabs.jsx'), 'utf8');
  assert.match(vt, /data-testid=\{'wq-vtab-fid-' \+ t\.id\}/);
});

check('S4: Landing page has Try the demo, Getting started, and How-to guides; ProjectsHome has demo button', () => {
  const html = readFileSync(resolve(root, 'site/public/index.html'), 'utf8');
  assert.match(html, /Try the demo/);
  assert.match(html, /Getting started/);
  assert.match(html, /How-to guides/);
  const pj = readFileSync(resolve(root, 'app/src/projects/ProjectsHome.jsx'), 'utf8');
  assert.match(pj, /data-testid="projects-demos-btn"/);
});

check('S7: migrateSchedmateStorage copies schedmate.* to solv.* and deletes old schedmate.* keys after copying', () => {
  const st = fakeStorage({
    'schedmate.ribbon': '{"collapsed":true}',
    'schedmate.whatsnew.seen': '0.96.0',
    'solv.favs': '{"left":"daily"}',
    'schedmate.favs': '{"left":"spider"}',
  });
  const r1 = migrateSchedmateStorage(st);
  assert.equal(r1.skipped, false);
  assert.equal(r1.migrated, 2);
  assert.equal(r1.deleted, 3);
  assert.equal(st.getItem('solv.ribbon'), '{"collapsed":true}');
  assert.equal(st.getItem('solv.whatsnew.seen'), '0.96.0');
  assert.equal(st.getItem('solv.favs'), '{"left":"daily"}', 'existing solv.* key is never overwritten');
  assert.equal(st.getItem('schedmate.ribbon'), null, 'legacy key deleted after copying');
  assert.equal(st.getItem('schedmate.whatsnew.seen'), null, 'legacy key deleted after copying');
  assert.equal(st.getItem('schedmate.favs'), null, 'legacy duplicate key deleted');
  assert.equal(st.getItem(MIGRATED_FLAG), '1');

  const r2 = migrateSchedmateStorage(st);
  assert.equal(r2.migrated, 0);
  assert.equal(r2.deleted, 0);

  const st2 = fakeStorage({ 'schedmate.navmode': 'tree' });
  assert.equal(readSolvKey('solv.navmode', 'schedmate.navmode', st2), 'tree');
  assert.equal(st2.getItem('solv.navmode'), 'tree');
  assert.equal(st2.getItem('schedmate.navmode'), null, 'readSolvKey removes migrated legacy key');
  writeSolvKey('solv.navmode', 'ribbon', st2);
  assert.equal(readSolvKey('solv.navmode', 'schedmate.navmode', st2), 'ribbon');
});

console.log(`PASS (${pass} checks)`);
