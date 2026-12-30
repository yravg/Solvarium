import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { strFromU8, unzipSync } from 'fflate';

const base = new URL(process.env.UI_URL || 'http://127.0.0.1:4419');
assert.equal(base.hostname, '127.0.0.1');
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

try {
  for (const [key, name, count] of demos.filter(([value]) => !process.env.DEMO_KEY || value === process.env.DEMO_KEY)) {
    for (const [width, height] of [[1440, 900], [390, 844]].filter(([value]) => !process.env.VIEWPORT_WIDTH || value === Number(process.env.VIEWPORT_WIDTH))) {
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        await context.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== base.origin) return route.abort();
          return url.pathname.startsWith('/api/') ? route.fulfill({ status: 404, body: '' }) : route.continue();
        });
        await dismissOnboarding(context);
        const page = await context.newPage();
        page.setDefaultTimeout(24000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const id = name => page.getByTestId(name);
        const shot = stage => evidence && page.screenshot({ path: join(evidence, `${key}-${width}-${stage}.png`) });
        const open = async (screen, props) => {
          const opened = await page.evaluate(({ screen, props }) => window.__wsApp.wsApi().open(screen, props), { screen, props });
          assert.notEqual(opened?.ok, false, JSON.stringify(opened));
          const root = id(screen.toLowerCase());
          try { await root.waitFor(); } catch (error) {
            await shot(screen + '-open-failure');
            throw new Error(JSON.stringify({ screen, state: (await page.locator('body').innerText()).slice(-2300), errors }), { cause: error });
          }
          const window = page.locator('.ws-win').filter({ has: root });
          if (await window.getAttribute('data-mode') !== 'max') await window.getByTestId(/^ws-max-/).click();
          return window;
        };
        await page.goto(new URL('/#tab=projects', base).href);
        await id('home-shelf-demos').evaluate(button => button.click());
        await id('home-demos').getByRole('button', { name, exact: true }).evaluate(button => button.click());
        await page.getByRole('button', { name: 'Just open', exact: true }).click();
        await page.waitForURL(url => new URLSearchParams(url.hash.slice(1)).get('p')?.startsWith('RB-'));
        await page.waitForFunction(() => !!window.__wsApp?.wsApi);
        await open('F48', { tab: 'books' });
        await id('f48-open-4d-planner').click();
        const window = page.locator('.ws-win').filter({ has: id('f187') });
        await id('f187').waitFor();
        if (await window.getAttribute('data-mode') !== 'max') await window.getByTestId(/^ws-max-/).click();
        try {
          await page.waitForFunction(() => Number(document.querySelector('[data-testid="bim-3d"]')?.dataset.tris) > 0);
        } catch (error) {
          await shot('model-load-failure');
          throw new Error(JSON.stringify({ screen: await id('f187').innerText(), errors }), { cause: error });
        }
        await id('bim-planner-audit').waitFor();
        assert.match(await id('bim-planner-audit').innerText(), new RegExp(`${count} model elements.*${count} work elements`));
        await shot('inventory');
        const panel = id('bim-planner');
        const choose = name => panel.getByRole('button', { name, exact: true }).click();
        await panel.getByRole('spinbutton', { name: 'Expected scope count' }).fill(String(count + 1));
        await panel.getByRole('textbox', { name: 'Scope reference' }).fill('Synthetic demo scope reconciliation test');
        await choose('Save scope total');
        assert.match(await id('bim-planner-reconciliation').innerText(), /requires review/);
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
          const baseline = await open('F209');
          await id('f209-add').click();
          const original = await page.evaluate(() => {
            const activity = window.__wsApp.project.activities.find(a => a.id === 'FPU-CO-MY-02');
            return { finish: activity.blFinish, duration: activity.dur };
          });
          assert.ok(Number.isFinite(original.finish));
          await baseline.getByTestId(/^ws-close-/).click();
          await page.evaluate(() => {
            window.__wsApp.wsApi().close('F187');
            window.__wsApp.wsApi().close('F48');
            window.__wsApp.wsApi().goTab('gantt');
          });
          await id('gt-row-FPU-CO-MY-02').click();
          if (!await id('insp-panel').isVisible()) await page.keyboard.press('Alt+i');
          if (!await id('insp-dur').isVisible()) await id('insp-tab-props').click();
          await id('insp-dur').fill(String(original.duration + 12));
          await id('insp-dur').press('Enter');
          await page.waitForFunction(value => window.__wsApp.project.activities.find(a => a.id === 'FPU-CO-MY-02').dur === value, original.duration + 12);
          await open('F187', { tab: '4d', planner: true });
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
        if (key === 'fpu' && width === 1440) {
          await choose('Monte Carlo setup');
          await id('f66-run').click();
          await id('f66-runstats').waitFor({ timeout: 90000 });
          const saved = await page.evaluate(() => window.__wsApp.project.ext.F66.plannerCriticality);
          assert.ok(saved.iterations > 1 && Object.values(saved.crit).some(value => value > 0 && value < 1));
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
        await open('F187', { tab: '4d', planner: true });
        await choose('4D overlays');
        assert.equal(await panel.getByRole('combobox', { name: 'Model colour' }).inputValue(), 'mc_criticality');
        if (process.env.ARCHIVE_CHECK !== '0') {
          await choose('Keep model in project');
          await panel.getByText('Model is saved with this project.', { exact: true }).waitFor();
          const before = await page.evaluate(() => {
            const { activities, ext, bimModel } = window.__wsApp.project;
            return { activities, state: ext.F187.planner, links: ext.F187.links, books: ext.F48, risk: ext.F66, baseline: ext.F209, model: bimModel };
          });
          await open('F12', { tab: 'export' });
          await id('f12-fmt-slv').click();
          await page.evaluate(() => {
            const make = URL.createObjectURL.bind(URL);
            URL.createObjectURL = value => {
              if (value instanceof Blob) window.plannerExport = value.arrayBuffer().then(bytes => Array.from(new Uint8Array(bytes)));
              return make(value);
            };
          });
          const download = async button => {
            await page.evaluate(() => { window.plannerExport = null; });
            await id(button).click();
            await page.waitForFunction(() => !!window.plannerExport);
            return Buffer.from(await page.evaluate(() => window.plannerExport));
          };
          const original = await download('f12-model-source');
          const archive = await download('f12-export');
          const entries = unzipSync(archive);
          assert.deepEqual(Buffer.from(entries['envelope/source_raw.bin']), original);
          assert.deepEqual(JSON.parse(strFromU8(entries['ir/bim_model.json'])).elements.map(x => x.guid), before.model.elements.map(x => x.guid));
          const fresh = await browser.newContext({ viewport: { width, height } });
          try {
            await dismissOnboarding(fresh);
            await fresh.route('**/*', request => new URL(request.request().url()).origin === base.origin &&
              !new URL(request.request().url()).pathname.startsWith('/api/') ? request.continue() : request.abort());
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
            await reopened.waitForFunction(() => !!window.__wsApp?.project?.ext?.F187?.planner);
            const after = await reopened.evaluate(() => {
              const { activities, ext, bimModel } = window.__wsApp.project;
              return { activities, state: ext.F187.planner, links: ext.F187.links, books: ext.F48, risk: ext.F66, baseline: ext.F209, model: bimModel };
            });
            assert.deepEqual(after, before);
            await reopened.evaluate(() => window.__wsApp.wsApi().open('F187', { tab: '4d', planner: true }));
            await reopened.waitForFunction(() => Number(document.querySelector('[data-testid="bim-3d"]')?.dataset.tris) > 0);
            const restored = reopened.getByTestId('bim-planner');
            await restored.getByRole('button', { name: '4D overlays', exact: true }).click();
            assert.equal(await restored.getByRole('combobox', { name: 'Model colour' }).inputValue(), 'mc_criticality');
            if (key === 'fpu' && width === 1440) await restored.getByText(/Green · low/).waitFor();
            if (evidence) await reopened.screenshot({ path: join(evidence, `${key}-${width}-offline-reopen.png`) });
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
