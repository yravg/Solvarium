// Unit tests for Lane: Design Points Implementation (Item 130)
// Covers all 4 design points:
//   1. Save version semantics: store current version in place + explicit New update with editable data date
//   2. Rename "Simulate" screen to levelling wording across UI labels & navigation
//   3. Surface Delete and Duplicate on project cards + one tab per project with in-tab version switcher
//   4. Contract samples match active project dates and currency
// Run from app/: node scripts/test-design-points-130.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { createDocTabs, tabFromRow, compareTarget } from '../src/workspace/logic/docTabs.js';
import { makeAgreement, normCurrency } from '../src/analysis/contract/seed.js';
import { validate } from '../src/analysis/contract/model.js';
import { devAgreement, withDevAgreement } from '../src/analysis/contract/devAgreement.js';
import { seedOptsOf } from '../src/workspace/windows/contract/useCt01.js';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
const a11yI18n = readJson('src/i18n/ws/a11y.json');
const homeI18n = readJson('src/i18n/ws/home.json');
const c10I18n = readJson('src/i18n/ws/c10.json');
let passed = 0, failed = 0;
function check(cond, msg) {
  if (cond) { passed++; console.log('  PASS ' + msg); }
  else { failed++; console.log('  FAIL ' + msg); }
}

function memStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

console.log('DP1: Save version semantics (in-place save + explicit New update)');
{
  const store = createStore({ E: { ...E, datasets: { construction: E.buildConstruction } }, storage: memStore() });
  const p = await store.createProject({ from_template: 'demo-riv' });
  const c1 = p.cutoffs[0];
  check(p.cutoffs.length === 1, 'new project starts with 1 version');

  const v1 = await store.loadVersion(c1.id);
  const edited = JSON.parse(JSON.stringify(v1.project));
  const origDur = edited.activities[1].dur;
  edited.activities[1].dur = origDur + 4;

  const saved = await store.saveInPlace(c1.id, { project: edited, startDate: v1.startDate });
  const afterSave = (await store.projects()).find(x => x.id === p.id);
  check(afterSave.cutoffs.length === 1, 'saveInPlace keeps version count at 1 (no auto Update 2)');
  check(saved.id === c1.id && saved.label === c1.label && saved.cutoff_date === c1.cutoff_date, 'saveInPlace preserves id, label, and data date');
  const reloaded = await store.loadVersion(c1.id);
  check(reloaded.project.activities[1].dur === origDur + 4, 'saveInPlace persists edited schedule payload');

  const edited2 = JSON.parse(JSON.stringify(reloaded.project));
  edited2.activities[1].dur = origDur + 9;
  const customDate = '2024-09-15';
  const c2 = await store.saveVersion(c1.id, { project: edited2, startDate: v1.startDate, cutoff_date: customDate, label: 'Update 2 (Sep)', notes: 'Monthly progress' });
  const afterNew = (await store.projects()).find(x => x.id === p.id);
  check(afterNew.cutoffs.length === 2, 'explicit New update creates a second version');
  check(c2.id !== c1.id && c2.cutoff_date === customDate && c2.label === 'Update 2 (Sep)' && c2.notes === 'Monthly progress', 'New update stores user-chosen data date, label, and notes');
  const v1Still = await store.loadVersion(c1.id);
  const v2Loaded = await store.loadVersion(c2.id);
  check(v1Still.project.activities[1].dur === origDur + 4 && v2Loaded.project.activities[1].dur === origDur + 9, 'Update 1 payload stays untouched when Update 2 is created');

  let dupErr = false;
  try { await store.saveVersion(c2.id, { cutoff_date: customDate }); } catch { dupErr = true; }
  check(dupErr, 'New update rejects a duplicate data date');
}

console.log('DP2: Rename Simulate screen to levelling wording');
{
  const a11yEn = a11yI18n.en || a11yI18n;
  const a11yId = a11yI18n.id || {};
  check(a11yEn['ws.tab.sim'] === 'Levelling' && a11yId['ws.tab.sim'] === 'Perataan', 'ws.tab.sim renamed to Levelling / Perataan');
  check(!/Simulate/i.test(a11yEn['ws.gt.right_act'] || '') && /Levelling/i.test(a11yEn['ws.gt.right_act'] || ''), 'ws.gt.right_act references Levelling');
  check(homeI18n.en['ws.home.od.view_sim'] === 'Levelling' && /levelling/i.test(homeI18n.en['ws.home.od.view_sim_full']), 'Home work area view_sim labels use Levelling');
  check(homeI18n.id['ws.home.od.view_sim'] === 'Perataan' && /perataan/i.test(homeI18n.id['ws.home.od.view_sim_full']), 'Indonesian Home work area view_sim labels use Perataan');
  check(/levelling/i.test((c10I18n.en || {})['ws.f42.sd_level'] || '') && !/Simulate/i.test((c10I18n.en || {})['ws.f42.sd_level'] || ''), 'F42 level step copy uses Resource levelling');

  const hdrSrc = readFileSync(join(root, 'src/views/Header.jsx'), 'utf8');
  const f42Src = readFileSync(join(root, 'src/workspace/windows/F42Window.jsx'), 'utf8');
  const agSrc = readFileSync(join(root, 'src/state/agent.js'), 'utf8');
  check(/title="Levelling, How it works, Drag Lab, Validation"/.test(hdrSrc), 'Header lab-toggle tooltip uses Levelling');
  check(/sim:\s*'Levelling'/.test(f42Src), 'F42Window SCR.sim uses Levelling');
  check(/Levelling tab shows the live search/.test(agSrc), 'agent.js optimize message references Levelling tab');
}

console.log('DP3: Delete/Duplicate on project cards + one tab per project with version switcher');
{
  const pjHomeSrc = readFileSync(join(root, 'src/projects/ProjectsHome.jsx'), 'utf8');
  const pjCss = readFileSync(join(root, 'src/projects/projects-home.css'), 'utf8');
  check(/data-testid=\{'project-duplicate-' \+ p\.code\}/.test(pjHomeSrc) && /data-testid=\{'project-delete-' \+ p\.code\}/.test(pjHomeSrc), 'ProjectsHome renders explicit duplicate & delete buttons with testids');
  check(/\.pj-a1 \.links\s*\{[^}]*opacity:\s*1/.test(pjCss) && !/\.pj-a1 \.links\s*\{[^}]*opacity:\s*0/.test(pjCss), 'projects-home.css keeps card action buttons visible (opacity: 1)');

  const rows = [
    { id: 1, code: 'PRJ1', name: 'Project One', cutoffs: [{ id: 11, label: 'Update 1', cutoff_date: '2024-07-15' }, { id: 12, label: 'Update 2', cutoff_date: '2024-07-22' }, { id: 13, label: 'Update 3', cutoff_date: '2024-07-29' }] },
    { id: 2, code: 'PRJ2', name: 'Project Two', cutoffs: [{ id: 21, label: 'Update 1', cutoff_date: '2024-08-01' }] },
  ];
  const st = memStore();
  const tabs = createDocTabs(st, 'u1', 12);
  tabs.add(tabFromRow(rows[0], rows[0].cutoffs[0]));
  tabs.add(tabFromRow(rows[0], rows[0].cutoffs[1]));
  tabs.add(tabFromRow(rows[0], rows[0].cutoffs[2]));
  check(tabs.list().length === 1 && tabs.list()[0].pid === 1 && tabs.list()[0].cid === 13, 'opening 3 versions of same project keeps 1 tab updated to latest version');

  tabs.add(tabFromRow(rows[1], rows[1].cutoffs[0]));
  check(tabs.list().length === 2 && tabs.list().map(t => t.pid).join(',') === '1,2', 'opening a second project adds a second tab (1 per project)');

  tabs.toggleBaseline(13);
  tabs.add(tabFromRow(rows[0], rows[0].cutoffs[0]));
  check(tabs.baselineOf(1, 11) === 13, 'baseline pin on project persists when switching versions in-tab');
  check(compareTarget(tabs, 11, rows) === 13, 'compareTarget resolves pinned baseline version of the same project');

  st.setItem('airl.ws.U08.tabs.v1:legacy', JSON.stringify([
    tabFromRow(rows[0], rows[0].cutoffs[0]),
    tabFromRow(rows[0], rows[0].cutoffs[1]),
    tabFromRow(rows[1], rows[1].cutoffs[0]),
  ]));
  const migrated = createDocTabs(st, 'legacy', 12);
  check(migrated.list().length === 2 && migrated.getByProject(1).cid === 12, 'loading legacy multi-version tabs deduplicates to one tab per project');
}

console.log('DP4: Contract samples match active project dates and currency');
{
  check(normCurrency('£') === 'GBP' && normCurrency('$') === 'USD' && normCurrency('€') === 'EUR' && normCurrency('Rp') === 'IDR' && normCurrency('AUD') === 'AUD', 'normCurrency maps symbols and ISO codes');

  const ag = makeAgreement({ packId: 'building', currency: '£', startDate: '2024-07-15', finishDate: '2024-09-11' });
  check(validate(ag).length === 0, 'seeded agreement with project context is valid');
  check(ag.agreement.currency === 'GBP', 'sample agreement inherits project currency (£ -> GBP)');
  check(ag.agreement.commencementDate === '2024-07-15' && ag.agreement.signedDate === '2024-06-15', 'sample commencement and signed dates follow active project start date');
  check(ag.milestones[0].contractDate === '2024-09-11', 'sample completion milestone matches active project finish date');
  check(ag.exhibits.every(e => e.date === '2024-06-15'), 'sample exhibit dates match signed date derived from project start');

  const fakeApi = {
    project: () => ({ currency: '£' }),
    app: { day0ISO: () => '2024-07-15' },
    cpm: () => ({ makespan: 59 }),
  };
  const opts = seedOptsOf(fakeApi);
  check(opts.currency === '£' && opts.startDate === '2024-07-15' && opts.finishDate === '2024-09-11', 'seedOptsOf computes inclusive finish date (start + makespan - 1) and project currency');

  const devP = withDevAgreement({ name: 'UK Road', currency: '£', activities: [] }, { kind: 'cycle', key: 'road' }, '2024-07-15');
  check(devP.ext.F189.agreement.currency === 'GBP' && devP.ext.F189.agreement.commencementDate === '2024-07-15', 'withDevAgreement forwards project currency and startDate');
  const devDirect = devAgreement({ kind: 'pack', key: 'pack-building' }, '2024-08-01', { currency: 'EUR', finishDate: '2024-12-20' });
  check(devDirect.agreement.currency === 'EUR' && devDirect.milestones[0].contractDate === '2024-12-20', 'devAgreement supports explicit currency and finishDate');
}

console.log(`\ntest-design-points-130: ${passed} passed, ${failed} failed`);
assert.equal(failed, 0, `${failed} check(s) failed`);
