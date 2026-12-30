import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

import {
  getEpccRulebook,
  sourceLabelOf,
  loadRuleBookIntoProject,
  importRuleBookJson,
  exportRuleBookJson,
  recalcProjectNormDurations,
  applyWbsTemplateToProject,
  createProjectFromWbsTemplate,
} from '../src/workspace/logic/rulebookEngine.ts';
import { rulesOf } from '../src/analysis/progress/credit.ts';
import { setupOf, inputsOf } from '../src/workspace/logic/mcInputs.ts';
import * as NB from '../src/workspace/logic/normBooks.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log('PASS ', name);
    passed += 1;
  } catch (err) {
    console.error('FAIL ', name, '\n  ', err && err.message ? err.message : err);
    failed += 1;
  }
}

const FILES_TO_SCAN = [
  path.join(root, 'src/workspace/windows/F48Window.tsx'),
  path.join(root, 'src/workspace/windows/F48RuleBookPanels.tsx'),
  path.join(root, 'src/workspace/windows/F48RuleBookPanels.css'),
  path.join(root, 'src/workspace/windows/F66Window.tsx'),
  path.join(root, 'src/i18n/ws/c12.json'),
];

const BANNED = [
  ['De', 'wi'].join(''),
  ['Mur', 'wani'].join(''),
  ['4D ', 'Integrators'].join(''),
  ['4di', '-'].join(''),
  ['4DI', '-'].join(''),
  ['Kao', 'mbo'].join(''),
  ['ubr7s', '5SP0bc'].join(''),
  ['EU78O', '36Heek'].join(''),
  ['8M9uD', 'ZXVRAk'].join(''),
  ['0opY2', 'qJD-tA'].join(''),
  ['-dY9K', 'SeD7Y8'].join(''),
  ['lnkd', '.in'].join(''),
  ['handoffs/', 'solvarium-rulebook'].join(''),
];

test('Clean-room banned-word scan across all PR 2 files', () => {
  for (const fp of FILES_TO_SCAN) {
    const txt = fs.readFileSync(fp, 'utf8');
    for (const term of BANNED) {
      assert.equal(txt.includes(term), false, `Banned term found in ${path.relative(root, fp)}`);
    }
  }
});

test('CSS tokens only in F48RuleBookPanels.css (zero raw hex, zero font-size: Npx)', () => {
  const css = fs.readFileSync(path.join(root, 'src/workspace/windows/F48RuleBookPanels.css'), 'utf8');
  const hex = css.match(/#[0-9a-f]{3,8}\b/gi) || [];
  assert.equal(hex.length, 0, `Raw hex found: ${hex.join(', ')}`);
  const pxFont = css.match(/font-size\s*:\s*\d+(?:\.\d+)?px/gi) || [];
  assert.equal(pxFont.length, 0, `Raw font-size px found: ${pxFont.join(', ')}`);
});

test('Zero @ts-ignore / @ts-expect-error in PR 2 TSX files', () => {
  for (const rel of ['src/workspace/windows/F48Window.tsx', 'src/workspace/windows/F48RuleBookPanels.tsx', 'src/workspace/windows/F66Window.tsx']) {
    const txt = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.equal(/@ts-(ignore|expect-error)/.test(txt), false, `TS suppression found in ${rel}`);
  }
});

test('F48Window & F48RuleBookPanels expose all required Rule Book UI controls & testids', () => {
  const f48 = fs.readFileSync(path.join(root, 'src/workspace/windows/F48Window.tsx'), 'utf8');
  const panels = fs.readFileSync(path.join(root, 'src/workspace/windows/F48RuleBookPanels.tsx'), 'utf8');
  const f66 = fs.readFileSync(path.join(root, 'src/workspace/windows/F66Window.tsx'), 'utf8');
  for (const id of [
    'f48-load-epcc',
    'f48-rb-import',
    'f48-rb-export',
    'f48-rulebook-banner',
    'f48-norms-recalc-qty',
  ]) {
    assert.equal(f48.includes(id), true, `Missing ${id} in F48Window.tsx`);
  }
  for (const id of [
    'f48-source-badge',
    'f48-prod-panel',
    'f48-recalc-qty',
    'f48-recalc-result',
    'f48-wbs-panel',
    'f48-wbs-insert-branch',
    'f48-wbs-create-project',
    'f48-credit-panel',
    'f48-credit-apply',
    'f48-risk-panel',
    'f48-risk-apply',
    'f48-risk-open-f66',
  ]) {
    assert.equal(panels.includes(id), true, `Missing ${id} in F48RuleBookPanels.tsx`);
  }
  assert.equal(f66.includes('f66-rulebook-strip'), true, 'Missing f66-rulebook-strip in F66Window.tsx');
});

test('One-action EPCC Rule Book loader loads 10 books, 14 fragnets (87 acts), 13 credit rules, 8 ranges + 4 risk events', () => {
  const baseProject = {
    name: 'Test EPCC Project',
    startDate: '2027-01-04',
    defaultCal: 'wd5',
    calendars: { wd5: { name: '5-day', workdays: [1, 2, 3, 4, 5], hoursPerDay: 8 } },
    resources: [],
    activities: [
      { id: 'A1', name: 'Sphere shell welding', wbs: 'FPU3D.E.01', dur: 10, qty: 1086.9, normKey: 'WELD_CRW', crews: 2 },
      { id: 'A2', name: 'Foundation concrete', wbs: 'FPU3D.C.01', dur: 15, qty: 400, normKey: 'CONC_GNG', crews: 2 },
    ],
    ext: {},
  };

  const rb = getEpccRulebook();
  const res = loadRuleBookIntoProject(baseProject, rb);
  assert.equal(res.ok, true);
  assert.equal(res.state.books.length, 10);

  const expectedCodes = [
    'EPCC-PROD', 'EPCC-CREW', 'EPCC-CAL', 'EPCC-WBS-FPU', 'EPCC-WBS-SPH',
    'EPCC-WBS-JET', 'EPCC-WBS-PLT', 'EPCC-FORMULA', 'EPCC-CREDIT', 'EPCC-RISK',
  ];
  for (const code of expectedCodes) {
    assert.equal(res.state.books.some((b) => b.code === code), true, `Missing book ${code}`);
  }

  assert.equal(res.state.fragnets.length, 14);
  const totalFragActs = res.state.fragnets.reduce((s, f) => s + f.items.length, 0);
  assert.equal(totalFragActs, 87);

  const creditRules = rulesOf(res.project);
  assert.equal(Object.keys(creditRules).length, 13);
  for (const [k, steps] of Object.entries(creditRules)) {
    const sum = steps.reduce((a, x) => a + x.w, 0);
    assert.equal(Math.round(sum), 100, `Credit rule ${k} must sum to 100`);
  }

  const f66 = setupOf(res.project);
  assert.equal(f66.events.length, 4);
  assert.equal((res.project.ext.F66.rulebookRiskTemplate.durationRanges || []).length, 8);
  assert.equal(Object.keys(inputsOf(res.project, { ...f66, base: 'template' }).inputs).length, 2);
});

test('Source provenance labels are explicit on every book, norm, credit rule, risk item, and fragnet', () => {
  const rb = getEpccRulebook();
  const allowed = new Set(['Benchmark', 'Benchmark (assumption)', 'Tunable default']);
  for (const b of rb.books) {
    assert.equal(allowed.has(sourceLabelOf(b.sourceKind)), true);
    for (const r of b.rows) {
      assert.equal(allowed.has(sourceLabelOf(r.sourceKind || b.sourceKind)), true);
    }
  }
  for (const f of rb.fragnets) {
    assert.equal(allowed.has(sourceLabelOf(f.sourceKind)), true);
  }
  const prod = rb.books.find((b) => b.code === 'EPCC-PROD');
  const openRows = prod.rows.filter((r) => NB.isOpenNormRow(r));
  assert.equal(openRows.length, 10);
  for (const r of openRows) {
    assert.equal(sourceLabelOf(r.sourceKind), 'Tunable default');
  }
});

test('Open norm slot editing + Recalculate Quantity Durations updates matched activities and skips open norms', () => {
  const rb = getEpccRulebook();
  const prod = structuredClone(rb.books.find((b) => b.code === 'EPCC-PROD'));
  const baseProject = {
    name: 'Norm Calc Test',
    activities: [
      { id: 'W1', name: 'Weld sphere', dur: 10, qty: 1086.9, normKey: 'WELD_CRW', crews: 2 },
      { id: 'C1', name: 'Pour concrete', dur: 10, qty: 200, normKey: 'CONC_GNG', crews: 2 },
    ],
    ext: { F48: { books: [prod] } },
  };

  const r1 = recalcProjectNormDurations(baseProject, prod);
  assert.equal(r1.updatedCount, 1);
  assert.equal(r1.openNormCount, 1);
  assert.equal(r1.project.activities.find((a) => a.id === 'W1').dur, 39);
  assert.equal(r1.project.activities.find((a) => a.id === 'C1').dur, 10);

  const conc = prod.rows.find((r) => r.key === 'CONC_GNG');
  conc.ratePerDay = 25;
  conc.value = 25 / 8;
  const r2 = recalcProjectNormDurations(baseProject, prod);
  assert.equal(r2.updatedCount, 2);
  assert.equal(r2.openNormCount, 0);
  assert.equal(r2.project.activities.find((a) => a.id === 'C1').dur, 4);
});

test('WBS templates preserve exact codes on Insert WBS Branch and Create Project from Template', () => {
  const rb = getEpccRulebook();
  const fpuBook = rb.books.find((b) => b.code === 'EPCC-WBS-FPU');
  const sphBook = rb.books.find((b) => b.code === 'EPCC-WBS-SPH');
  const jetBook = rb.books.find((b) => b.code === 'EPCC-WBS-JET');
  const pltBook = rb.books.find((b) => b.code === 'EPCC-WBS-PLT');

  const proj = { name: 'Host', activities: [], ext: {} };
  const br = applyWbsTemplateToProject(proj, pltBook, { mode: 'branch' });
  assert.equal(br.ok, true);
  assert.equal(Object.values(br.codeMap).some((c) => c.startsWith('PXY')), true);

  const created = createProjectFromWbsTemplate(fpuBook, { name: 'FPU From Template' });
  assert.equal(created.ok, true);
  assert.equal(Object.values(created.codeMap).includes('FPU3D'), true);
  assert.equal(Object.values(created.codeMap).some((c) => c.startsWith('FPU3D.')), true);

  assert.equal(sphBook.rows.some((r) => String(r.cells?.CODE ?? r.key) === '1.3.1.3.2.1'), true);
  assert.equal(jetBook.rows.some((r) => String(r.cells?.CODE ?? r.key).startsWith('CTJ.')), true);
});

test('Rule Book JSON export and import round-trip preserves books, fragnets, credit rules, and risk template', () => {
  const rb = getEpccRulebook();
  const loaded = loadRuleBookIntoProject({ name: 'RoundTrip', activities: [], ext: {} }, rb);
  const exported = exportRuleBookJson(loaded.project);
  const reimported = importRuleBookJson(exported);
  assert.equal(reimported.ok, true);
  assert.equal(reimported.bundle.books.length, 10);
  assert.equal(reimported.bundle.fragnets.length, 14);
  assert.equal(reimported.bundle.rulesOfCredit.length, 13);
  assert.equal(reimported.bundle.riskTemplate.durationRanges.length, 8);
  assert.equal(reimported.bundle.riskTemplate.riskEvents.length, 4);
});

console.log(`\nUnit: ${passed} passed, ${failed} failed`);

if (process.env.UI_URL) {
  const { chromium } = await import('playwright');
  const BASE = process.env.UI_URL;
  const CHROME = process.env.CHROME || '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';
  const SHOTS_DIR = process.env.SHOTS_DIR || '';
  const launchOpts = fs.existsSync(CHROME) ? { executablePath: CHROME, headless: true } : { headless: true };
  const browser = await chromium.launch(launchOpts);

  async function runViewport(label, width, height, takeShots) {
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null }));
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ role: 'p6', welcomeDismissed: true, dismissed: true, steps: {} }));
      } catch {}
    });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    pg.on('console', (m) => {
      if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) {
        errors.push(`console.error: ${m.text().slice(0, 200)}`);
      }
    });

    await pg.goto(`${BASE}/demo?r=48`, { waitUntil: 'domcontentloaded' });
    await pg.waitForSelector('[data-testid="f48"]', { timeout: 30000 });
    await pg.waitForTimeout(500);
    await pg.click('[data-testid="tab-books"]');
    await pg.waitForSelector('[data-testid="f48-load-epcc"]', { timeout: 10000 });

    await pg.click('[data-testid="f48-load-epcc"]');
    await pg.waitForSelector('[data-testid="f48-rulebook-banner"]', { timeout: 15000 });
    const bannerTxt = await pg.innerText('[data-testid="f48-rulebook-banner"]');
    assert.equal(bannerTxt.includes('10 reference books'), true, `${label}: banner should mention 10 reference books`);
    assert.equal(bannerTxt.includes('14 fragnets'), true, `${label}: banner should mention 14 fragnets`);
    assert.equal(bannerTxt.includes('13 rules of credit'), true, `${label}: banner should mention 13 rules of credit`);

    const badgeTexts = await pg.locator('[data-testid="f48-source-badge"], [data-testid^="f48-norm-src-"]').allInnerTexts();
    const badgeSet = new Set(badgeTexts.map((s) => s.trim()));
    assert.equal(badgeSet.has('Benchmark'), true, `${label}: missing Benchmark badge`);
    assert.equal(badgeSet.has('Benchmark (assumption)'), true, `${label}: missing Benchmark (assumption) badge`);
    assert.equal(badgeSet.has('Tunable default'), true, `${label}: missing Tunable default badge`);

    if (takeShots && SHOTS_DIR) {
      fs.mkdirSync(SHOTS_DIR, { recursive: true });
      await pg.screenshot({ path: path.join(SHOTS_DIR, 'pr2-f48-rulebook-desktop.png'), fullPage: false });
    }

    await pg.click('[data-testid="f48-book-EPCC-PROD"]');
    await pg.waitForSelector('[data-testid="f48-rate-CONC_GNG"]', { timeout: 10000 });
    await pg.fill('[data-testid="f48-rate-CONC_GNG"]', '25');
    await pg.click('[data-testid="f48-recalc-qty"]');
    await pg.waitForSelector('[data-testid="f48-recalc-result"]', { timeout: 10000 });
    const recalcTxt = await pg.innerText('[data-testid="f48-recalc-result"]');
    assert.equal(recalcTxt.includes('updated'), true, `${label}: recalc result should show updated count`);

    await pg.click('[data-testid="f48-book-EPCC-WBS-PLT"]');
    await pg.waitForSelector('[data-testid="f48-wbs-panel"]', { timeout: 10000 });
    const wbsText = await pg.innerText('[data-testid="f48-wbs-panel"]');
    assert.equal(wbsText.includes('PXY'), true, `${label}: WBS panel should show preserved PXY codes`);
    await pg.click('[data-testid="f48-wbs-insert-branch"]');
    await pg.waitForSelector('[data-testid="f48-msg"]', { timeout: 10000 });
    const wbsMsg = await pg.innerText('[data-testid="f48-msg"]');
    assert.equal(wbsMsg.includes('PXY'), true, `${label}: WBS branch insert message should confirm preserved PXY codes`);

    if (takeShots && SHOTS_DIR) {
      await pg.screenshot({ path: path.join(SHOTS_DIR, 'pr2-f48-norms-wbs-desktop.png'), fullPage: false });
    }

    await pg.click('[data-testid="f48-book-EPCC-CREDIT"]');
    await pg.waitForSelector('[data-testid="f48-credit-panel"]', { timeout: 10000 });
    const creditTxt = await pg.innerText('[data-testid="f48-credit-panel"]');
    assert.equal(creditTxt.includes('13 rules'), true, `${label}: credit panel should list 13 rules`);
    await pg.click('[data-testid="f48-credit-apply"]');
    await pg.waitForTimeout(300);

    await pg.click('[data-testid="f48-book-EPCC-RISK"]');
    await pg.waitForSelector('[data-testid="f48-risk-panel"]', { timeout: 10000 });
    const riskTxt = await pg.innerText('[data-testid="f48-risk-panel"]');
    assert.equal(riskTxt.includes('8 duration ranges'), true, `${label}: risk panel should list 8 ranges`);
    assert.equal(riskTxt.includes('4 risk events'), true, `${label}: risk panel should list 4 events`);
    await pg.click('[data-testid="f48-risk-apply"]');
    await pg.waitForTimeout(300);

    const geom = await pg.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
      let overlaps = 0;
      for (const group of document.querySelectorAll('[data-testid="f48"] .f48-rb-actions')) {
        const buttons = [...group.querySelectorAll('button')].map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height };
        }).filter((b) => b.w > 0 && b.h > 0);
        for (let i = 0; i < buttons.length; i++) {
          for (let j = i + 1; j < buttons.length; j++) {
            const a = buttons[i], b = buttons[j];
            if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) overlaps++;
          }
        }
      }
      return { overflow, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overlaps };
    });

    await pg.click('[data-testid="f48-risk-open-f66"]');
    await pg.waitForSelector('[data-testid="f66-rulebook-strip"]', { timeout: 15000 });
    const f66Text = await pg.innerText('[data-testid="f66"]');
    assert.equal(f66Text.includes('RISK-01'), true, `${label}: F66 should display applied RISK-01 event`);

    assert.equal(errors.length, 0, `${label}: console/page errors: ${errors.join(' | ')}`);
    assert.equal(geom.overflow, false, `${label}: horizontal overflow (${geom.scrollWidth} > ${geom.innerWidth})`);
    assert.equal(geom.overlaps, 0, `${label}: button overlaps (${geom.overlaps})`);
    console.log(`PASS  Aside.app E2E ${label} (${width}x${height}): 0 errors, 0 overlaps, overflow=${geom.overflow} (${geom.scrollWidth}/${geom.innerWidth})`);
    await ctx.close();
  }

  try {
    await runViewport('desktop', 1440, 900, true);
    await runViewport('mobile', 390, 844, false);
  } catch (err) {
    console.error('FAIL  Aside.app E2E:', err && err.message ? err.message : err);
    failed += 1;
  } finally {
    await browser.close();
  }
}

process.exit(failed ? 1 : 0);
