import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { strFromU8, unzipSync } from 'fflate';

const base = new URL(process.env.UI_URL || 'http://127.0.0.1:4419');
const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
const deskState = process.env.SOLV_DESK_STORAGE_STATE;
assert.ok(loopback || (base.protocol === 'https:' && deskState), 'Remote smoke requires HTTPS and an explicit Aside session-state file');
assert.ok(!base.username && !base.password, 'Use a URL without embedded credentials');
async function sessionCookies() {
  if (!deskState) return [];
  try {
    const { cookies } = JSON.parse(await readFile(deskState, 'utf8'));
    return cookies.filter(cookie => cookie.domain.replace(/^\./, '') === base.hostname);
  } catch {
    throw new Error('Could not read the Aside session-state file.');
  }
}
const cookies = await sessionCookies();
assert.ok(loopback || cookies.length, 'Provide cookies scoped to the desk hostname');
const aside = process.env.ASIDE_EXECUTABLE || join(homedir(), 'Applications/Aside.app/Contents/MacOS/Aside');
assert.match(aside, /\/Aside\.app\/Contents\/MacOS\/Aside$/);
const evidence = process.env.EVIDENCE_DIR;
if (evidence) await mkdir(evidence, { recursive: true });
const demos = [
  ['sphere', 'Sphere Storage Tanks EPCC', 25],
  ['jetty', 'EPCC Marine Jetty', 17],
  ['platforms', 'Offshore Platforms & Bridge', 10],
  ['fpu', 'FPU EPCC + Monte Carlo Risk', 13],
  ['separator', 'Separator & Piping Deck Sequence', 11],
];
const browser = await chromium.launch({ executablePath: aside, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const dismissOnboarding = context => context.addInitScript(() =>
  localStorage.setItem('solv.plannerOnboarding.v1',
    JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })));

async function isolatedContext(width, height, archiveOnly = false) {
  const context = await browser.newContext({
    viewport: { width, height }, serviceWorkers: 'block',
    storageState: { cookies, origins: [] },
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base.origin || !['GET', 'HEAD'].includes(request.method())) return route.abort();
    if (/^\/(?:api|graphql)(?:\/|$)/i.test(url.pathname)) return route.fulfill({ status: 404, body: '' });
    if (archiveOnly && /rulebookDemoGeometry|\.(?:ifc|ifcx|slv)$/i.test(url.pathname)) return route.abort();
    return route.continue();
  });
  await dismissOnboarding(context);
  return context;
}

async function openScreen(page, screen) {
  await page.keyboard.press('Control+k');
  const search = page.getByTestId('wq-palette-input');
  await search.fill(screen);
  const option = page.getByTestId('wq-pal-row-open:' + screen);
  await option.click();
  const window = page.locator('.ws-win').filter({ has: page.getByTestId(screen.toLowerCase()) });
  await window.waitFor();
  if (await window.getAttribute('data-mode') !== 'max') await window.getByTestId(/^ws-max-/).click();
  return window;
}

async function openPlanner(page) {
  await openScreen(page, 'F48');
  await page.getByTestId('f48-open-4d-planner').click();
  const window = page.locator('.ws-win').filter({ has: page.getByTestId('f187') });
  await window.waitFor();
  if (await window.getAttribute('data-mode') !== 'max') await window.getByTestId(/^ws-max-/).click();
  return window;
}

async function captureExport(page, button) {
  await page.evaluate(() => {
    window.plannerExport = null;
    if (window.plannerExportHook) return;
    const make = URL.createObjectURL.bind(URL);
    URL.createObjectURL = value => {
      if (value instanceof Blob) window.plannerExport = value.arrayBuffer().then(bytes => Array.from(new Uint8Array(bytes)));
      return make(value);
    };
    window.plannerExportHook = true;
  });
  await page.getByTestId(button).click();
  await page.waitForFunction(() => !!window.plannerExport);
  return Buffer.from(await page.evaluate(() => window.plannerExport));
}

function readArchive(bytes) {
  const entries = unzipSync(bytes);
  const json = name => JSON.parse(strFromU8(entries[name]));
  const project = json(entries['envelope/raw_json.json'] ? 'envelope/raw_json.json' : 'domains/project.json');
  const { activities, ext } = project;
  assert.ok(activities.length && ext.F48.books.length && ext.F187.planner);
  return {
    activities, state: ext.F187.planner, links: ext.F187.links, books: ext.F48,
    risk: ext.F66, baseline: ext.F209, model: json('ir/bim_model.json'),
    source: Buffer.from(entries['envelope/source_raw.bin']),
  };
}

try {
  for (const [key, name, count] of demos.filter(([value]) => !process.env.DEMO_KEY || value === process.env.DEMO_KEY)) {
    for (const [width, height] of [[1440, 900], [390, 844]].filter(([value]) => !process.env.VIEWPORT_WIDTH || value === Number(process.env.VIEWPORT_WIDTH))) {
      const context = await isolatedContext(width, height);
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(24000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const id = name => page.getByTestId(name);
        const shot = stage => evidence && page.screenshot({ path: join(evidence, `${key}-${width}-${stage}.png`) });
        await page.goto(new URL('/#tab=projects', base).href);
        await page.locator('html[data-store="local"]').waitFor({ state: 'attached' });
        await id('home-shelf-demos').click();
        await id('home-demos').getByRole('button', { name, exact: true }).click();
        const prompt = page.getByRole('button', { name: 'Just open', exact: true });
        try { await prompt.click(); } catch (error) {
          await shot('demo-open-failure');
          if (loopback) console.error((await page.locator('body').innerText()).slice(-1500));
          throw error;
        }
        await page.waitForURL(url => new URLSearchParams(url.hash.slice(1)).get('p')?.startsWith('RB-'));
        const window = await openPlanner(page);
        try {
          await page.waitForFunction(() => Number(document.querySelector('[data-testid="bim-3d"]')?.dataset.tris) > 0);
        } catch (error) {
          await shot('model-load-failure');
          throw new Error(JSON.stringify({ screen: await id('f187').innerText(), errors }), { cause: error });
        }
        await id('bim-planner-audit').waitFor();
        assert.match(await id('bim-planner-audit').innerText(), new RegExp(`${count} model elements.*${count} work elements`));
        assert.ok(await id('bim-planner').getByRole('list', { name: 'Discipline totals' }).getByRole('listitem').count());
        const proposal = id('bim-planner').locator('summary').filter({ hasText: /EPCC-WBS/ }).first();
        await proposal.click();
        await proposal.locator('..').getByText(/Level [234]/).first().waitFor();
        await shot('inventory');
        const panel = id('bim-planner');
        const choose = name => panel.getByRole('button', { name, exact: true }).click();
        await panel.getByRole('spinbutton', { name: 'Expected scope count' }).fill(String(count + 1));
        await panel.getByRole('textbox', { name: 'Scope reference' }).fill('Synthetic demo scope reconciliation test');
        await choose('Save scope total');
        assert.match(await id('bim-planner-reconciliation').innerText(), /requires review/);
        await panel.getByText('Element assignments and exclusions', { exact: true }).click();
        const category = panel.getByRole('textbox', { name: 'Exclusion category' });
        const reason = panel.getByRole('textbox', { name: 'Exclusion reason' });
        await category.fill('Smoke fixture');
        await reason.fill('Verify exclusion and restore the synthetic element');
        await choose('Save element changes');
        assert.match(await id('bim-planner-audit').innerText(), new RegExp(`${count - 1} work elements · 1 excluded`));
        await category.clear();
        await reason.clear();
        await choose('Save element changes');
        assert.match(await id('bim-planner-audit').innerText(), new RegExp(`${count} work elements · 0 excluded`));
        await choose('Schedule completeness');
        assert.match(await id('bim-planner-completeness').innerText(), /Checked inputs/);
        const contract = id('bim-planner-check-contract_milestones');
        await contract.locator('summary').click();
        const form = id('bim-planner-evidence-contractMilestones');
        await form.getByRole('textbox', { name: 'Checked source reference' }).fill('Synthetic acceptance fixture');
        await form.getByRole('checkbox', { name: 'Contract scope checked' }).check();
        await form.getByRole('button', { name: 'Save evidence' }).click();
        assert.notEqual(await contract.getAttribute('data-status'), 'missing');
        await shot('completeness');
        await choose('Auto-link review');
        assert.match(await id('bim-planner-link-totals').innerText(), new RegExp(`${count} saved links`));
        await panel.getByRole('textbox', { name: 'Schedule element ID field' }).fill('Smoke Element ID');
        await choose('Use field');
        await panel.getByText(/^Unmatched activities · /).click();
        assert.match(await id('bim-planner-link-totals').innerText(), new RegExp(`${count} saved links`));
        await choose('4D overlays');
        const overlay = panel.getByRole('combobox', { name: 'Model colour' });
        const group = panel.getByRole('combobox', { name: 'Group model by' });
        const canvas = id('bim-3d');
        await overlay.selectOption('critical_path');
        await page.waitForFunction(n => document.querySelector('[data-testid="bim-3d"]')?.dataset.paint === String(n), count);
        await shot('critical-path');
        await overlay.selectOption('baseline_variance');
        assert.match(await panel.innerText(), /Red · late/);
        if (key === 'fpu' && width === 1440 && process.env.BASELINE_CHECK !== '0') {
          const baseline = await openScreen(page, 'F209');
          await id('f209-add').click();
          await baseline.getByTestId(/^ws-close-/).click();
          await window.getByTestId(/^ws-close-/).click();
          const ruleBookWindow = page.locator('.ws-win').filter({ has: id('f48') });
          if (await ruleBookWindow.isVisible()) await ruleBookWindow.getByTestId(/^ws-close-/).click();
          const gantt = id('wq-pal-row-nav:gantt').or(id('wq-pal-row-tab:gantt')).first();
          await page.keyboard.press('Control+k');
          await id('wq-palette-input').fill('Gantt');
          await gantt.click();
          await id('gt-row-FPU-CO-MY-02').click();
          if (!await id('insp-panel').isVisible()) await page.keyboard.press('Alt+i');
          if (!await id('insp-dur').isVisible()) await id('insp-tab-props').click();
          const duration = Number(await id('insp-dur').inputValue());
          assert.ok(duration > 0);
          await id('insp-dur').fill(String(duration + 12));
          await id('insp-dur').press('Enter');
          await openPlanner(page);
          await choose('4D overlays');
          await page.waitForFunction(() => Number.parseInt(document.querySelector('[data-testid="bim-planner-late-count"]')?.textContent) > 0);
          await id('bim-an-scrub').focus();
          await id('bim-an-scrub').press('End');
          await shot('late-baseline');
          await id('bim-an-scrub').press('Home');
        }
        await group.selectOption('commissioning_system');
        await id('bim-planner-groups').getByRole('button').first().click();
        await id('bim-planner-selection').waitFor();
        await shot('systems');
        await group.selectOption('area_deck');
        await overlay.selectOption('mc_criticality');
        assert.match(await panel.innerText(), /Run Monte Carlo on the current schedule/);
        if (key === 'fpu') {
          await choose('Monte Carlo setup');
          await id('f66-run').click();
          await id('f66-runstats').waitFor({ timeout: 90000 });
          await page.locator('.ws-win').filter({ has: id('f66') }).getByTestId(/^ws-close-/).click();
          await panel.getByText(/Green · low/).waitFor();
          await id('bim-planner-groups').getByRole('button').first().click();
          assert.match(await id('bim-planner-selection').innerText(), /Criticality \d/);
          await shot('criticality');
        }
        const scrub = id('bim-an-scrub');
        const first = await canvas.getAttribute('data-4d');
        await scrub.focus();
        await scrub.press('End');
        await page.waitForFunction(value => document.querySelector('[data-testid="bim-3d"]')?.dataset['4d'] !== value, first);
        const finish = await canvas.getAttribute('data-4d');
        await scrub.press('Home');
        await page.waitForFunction(value => document.querySelector('[data-testid="bim-3d"]')?.dataset['4d'] === value, first);
        assert.notEqual(first, finish);
        await window.getByTestId(/^ws-close-/).click();
        await openPlanner(page);
        await choose('4D overlays');
        assert.equal(await panel.getByRole('combobox', { name: 'Model colour' }).inputValue(), 'mc_criticality');
        if (process.env.ARCHIVE_CHECK !== '0') {
          await choose('Keep model in project');
          await panel.getByText('Model is saved with this project.', { exact: true }).waitFor();
          await openScreen(page, 'F12');
          await id('f12-fmt-slv').click();
          const original = await captureExport(page, 'f12-model-source');
          const archive = await captureExport(page, 'f12-export');
          const before = readArchive(archive);
          assert.deepEqual(before.source, original);
          assert.equal(before.model.elements.length, count);
          assert.equal(before.state.udfField, 'Smoke Element ID');
          if (key === 'fpu') {
            const saved = before.risk.plannerCriticality;
            assert.ok(saved.iterations > 1 && Object.values(saved.crit).some(value => value > 0 && value < 1));
          }
          const fresh = await isolatedContext(width, height, true);
          try {
            const reopened = await fresh.newPage();
            reopened.on('pageerror', error => errors.push(error.message));
            await reopened.goto(new URL('/demo#tab=gantt', base).href);
            await reopened.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first().setInputFiles({
              name: `${key}.slv`, mimeType: 'application/vnd.solvarium.slv+zip', buffer: archive,
            });
            const confirm = reopened.getByTestId('import-preview-confirm');
            const importPanel = reopened.getByTestId('import-panel');
            await confirm.or(importPanel).first().waitFor();
            if (await confirm.isVisible()) await confirm.click();
            await importPanel.waitFor();
            assert.equal(await importPanel.getByTestId('import-error-view').count(), 0, await importPanel.innerText());
            await importPanel.getByRole('button', { name: 'Close', exact: true }).click();
            await openPlanner(reopened);
            await reopened.waitForFunction(() => Number(document.querySelector('[data-testid="bim-3d"]')?.dataset.tris) > 0);
            const restored = reopened.getByTestId('bim-planner');
            await restored.getByRole('button', { name: '4D overlays', exact: true }).click();
            assert.equal(await restored.getByRole('combobox', { name: 'Model colour' }).inputValue(), 'mc_criticality');
            if (key === 'fpu') await restored.getByText(/Green · low/).waitFor();
            if (evidence) await reopened.screenshot({ path: join(evidence, `${key}-${width}-offline-reopen.png`) });
            await openScreen(reopened, 'F12');
            await reopened.getByTestId('f12-fmt-slv').click();
            const after = readArchive(await captureExport(reopened, 'f12-export'));
            assert.deepEqual(after, before);
          } finally { await fresh.close(); }
        }
        assert.deepEqual(errors, []);
        console.log(`${key} ${width}×${height}: ${count} model elements, evidence, linking, grouping and playback`);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
