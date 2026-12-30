// Aside.app E2E verification for IFC STEP, version-pinned IFCX (`ifcx_alpha`),
// and self-contained `.slv` (`SLV1`) workflows in F12 (Export & IFC 4D Binding).
// Uses Aside.app exclusively (never Chrome).
// Run: node app/scripts/test-ifc-ifcx-slv-ui.mjs

import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { recoverModelSource, unpackProjectFromSlv } from '../src/io/ifcExchange.ts';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const ASIDE_BIN =
  process.env.ASIDE_BIN ||
  '/Users/ricodmarlon/Applications/Aside.app/Contents/MacOS/Aside';

if (!ASIDE_BIN.endsWith('/Aside.app/Contents/MacOS/Aside') || !existsSync(ASIDE_BIN)) {
  throw new Error(`Aside.app binary not found at ${ASIDE_BIN}`);
}

const suppliedUrl = process.env.SOLV_IFC_UI_URL;
const PORT = Number(process.env.SOLV_IFC_UI_PORT || 41923);
const BASE_URL = new URL(suppliedUrl || `http://127.0.0.1:${PORT}`).origin;
assert.equal(new URL(BASE_URL).hostname, '127.0.0.1');

const server = suppliedUrl ? null : spawn(
  process.execPath,
  [join(appDir, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: appDir, stdio: ['ignore', 'pipe', 'pipe'] },
);

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`vite preview did not start at ${url}`);
}

const tmp = mkdtempSync(join(tmpdir(), 'solv-ifcx-e2e-'));
const validIfcxPath = join(tmp, 'synthetic-sphere.ifcx');
const brokenIfcxPath = join(tmp, 'broken-version.ifcx');

writeFileSync(
  validIfcxPath,
  JSON.stringify(
    {
      header: {
        id: 'solvarium:e2e:sphere',
        ifcxVersion: 'ifcx_alpha',
        dataVersion: '1.0.0',
        author: 'Solvarium E2E',
        timestamp: '2026-12-30T00:00:00.000Z',
      },
      imports: [{ uri: 'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx' }],
      schemas: {},
      data: [
        {
          path: 'proj-1',
          children: { Site: 'site-1' },
          attributes: { 'bsi::ifc::class': { code: 'IfcProject' }, 'bsi::ifc::prop::Name': 'Sphere E2E' },
        },
        {
          path: 'site-1',
          children: { Building: 'bldg-1' },
          attributes: { 'bsi::ifc::class': { code: 'IfcSite' }, 'bsi::ifc::prop::Name': 'Site' },
        },
        {
          path: 'bldg-1',
          children: { Foundation: 'st-1' },
          attributes: { 'bsi::ifc::class': { code: 'IfcBuilding' }, 'bsi::ifc::prop::Name': 'Area 1' },
        },
        {
          path: 'st-1',
          children: { Pile: 'el-1', Shell: 'el-2' },
          attributes: { 'bsi::ifc::class': { code: 'IfcBuildingStorey' }, 'bsi::ifc::prop::Name': 'Foundation' },
        },
        {
          path: 'el-1',
          attributes: {
            'bsi::ifc::class': { code: 'IfcFooting' },
            'bsi::ifc::prop::Name': 'SP-101A Pile Group 1',
            'bsi::ifc::prop::GlobalId': '1000000000000000000101',
            'solvarium::elementId': 'SP-101A-CIV-PIL-0001',
            'usd::usdgeom::mesh': {
              points: [[0, 0, -4], [14, 0, -4], [14, 14, -4], [0, 14, -4], [0, 0, 0], [14, 0, 0], [14, 14, 0], [0, 14, 0]],
              faceVertexIndices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
            },
          },
        },
        {
          path: 'el-2',
          attributes: {
            'bsi::ifc::class': { code: 'IfcBuildingElementProxy' },
            'bsi::ifc::prop::Name': 'SP-101A Equator Shell 1',
            'bsi::ifc::prop::GlobalId': '1000000000000000000102',
            'solvarium::elementId': 'SP-101A-EQUIP-SHELL-0001',
            'usd::usdgeom::mesh': {
              points: [[0, 0, 9.5], [13, 0, 9.5], [13, 13, 9.5], [0, 13, 9.5], [0, 0, 15.5], [13, 0, 15.5], [13, 13, 15.5], [0, 13, 15.5]],
              faceVertexIndices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
            },
          },
        },
      ],
    },
    null,
    2,
  ),
);

writeFileSync(
  brokenIfcxPath,
  JSON.stringify({ header: { ifcxVersion: 'ifcx_v99_unsupported' }, data: [] }),
);

let browser;
try {
  await waitForServer(BASE_URL);
  browser = await chromium.launch({ executablePath: ASIDE_BIN, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.goto(`${BASE_URL}/demo#tab=gantt`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const roleBtn = page.locator('[data-testid="planner-role-p6"]');
  if (await roleBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
    await roleBtn.click();
    await page.waitForTimeout(300);
  }
  await page.goto(`${BASE_URL}/demo?r=12`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForSelector('[data-testid="f12"]', { timeout: 20000 });

  // 1. Verify Export formats include SLV, IFC 4.3, and IFCX
  await page.waitForSelector('[data-testid="f12-fmt-slv"]');
  await page.waitForSelector('[data-testid="f12-fmt-ifc"]');
  await page.waitForSelector('[data-testid="f12-fmt-ifcx"]');

  // 2. Switch to IFC 4D tab, import valid synthetic .ifcx, check groups and 3D view
  await page.click('[data-testid="f12-tab"] button:nth-child(2)');
  await page.waitForSelector('[data-testid="f12-ifc"]');
  await page.setInputFiles('[data-testid="f12-ifc-file"]', validIfcxPath);
  await page.locator('[data-testid="f12-ifc-file-name"], [data-testid="f12-ifc-msg"]').first().waitFor();
  assert.deepEqual(pageErrors, []);
  assert.equal(await page.locator('[data-testid="f12-ifc-msg"]').count(), 0, await page.locator('[data-testid="f12-ifc"]').innerText());
  await page.waitForSelector('[data-testid="f12-ifc-file-name"]', { timeout: 15000 });
  const fileName = await page.textContent('[data-testid="f12-ifc-file-name"]');
  assert.equal(fileName.trim(), 'synthetic-sphere.ifcx');
  const summary = await page.textContent('[data-testid="f12-ifc-summary"]');
  assert.ok(summary.includes('ifcx_alpha'), `expected ifcx_alpha in summary, got: ${summary}`);

  // Switch to 3D view and confirm no reopen-required prompt
  await page.click('[data-testid="f12-ifc-view-3d"]');
  const canvas = page.getByTestId('f12-ifc-3d-canvas');
  await canvas.waitFor();
  assert.ok(await canvas.evaluate(el => {
    const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    let changed = 0;
    for (let i = 4; i < pixels.length; i += 4) if (pixels[i] !== pixels[0] || pixels[i + 1] !== pixels[1] || pixels[i + 2] !== pixels[2]) changed++;
    return changed > 100;
  }), 'model canvas contains drawn geometry');
  const reopenPrompt = await page.locator('[data-testid="f12-ifc-3d-reopen"]').count();
  assert.equal(reopenPrompt, 0, '3D view should render directly from imported IFCX snapshot');

  // 3. Upload malformed/unsupported IFCX version and verify error alert with 0 pageerrors
  await page.setInputFiles('[data-testid="f12-ifc-file"]', brokenIfcxPath);
  await page.waitForSelector('[data-testid="f12-ifc-msg"]', { timeout: 10000 });
  const errMsg = await page.textContent('[data-testid="f12-ifc-msg"]');
  assert.ok(/unsupported|ifcx_alpha/i.test(errMsg), `expected unsupported version alert, got: ${errMsg}`);

  // 4. Switch back to Export tab, export IFCX and SLV, verify round-trip badges
  await page.click('[data-testid="f12-tab"] button:nth-child(1)');
  await page.click('[data-testid="f12-fmt-ifcx"]');
  await page.waitForSelector('[data-testid="f12-ifcx-opts"]');
  const optsText = await page.textContent('[data-testid="f12-ifcx-opts"]');
  assert.ok(optsText.includes('ifcx_alpha'));
  const captureExports = currentPage => currentPage.evaluate(() => {
    const create = URL.createObjectURL.bind(URL);
    window.capturedExport = null;
    URL.createObjectURL = value => {
      if (value instanceof Blob) window.capturedExport = value.arrayBuffer().then(bytes => Array.from(new Uint8Array(bytes)));
      return create(value);
    };
  });
  await captureExports(page);
  const save = async (selector, filename, currentPage = page) => {
    await currentPage.evaluate(() => { window.capturedExport = null; });
    await currentPage.getByTestId(selector).click();
    await currentPage.waitForFunction(() => !!window.capturedExport);
    const bytes = Buffer.from(await currentPage.evaluate(() => window.capturedExport));
    writeFileSync(join(tmp, filename), bytes);
    return bytes;
  };
  const ifcx = await save('f12-export', 'output.ifcx');
  assert.equal(JSON.parse(ifcx).header.ifcxVersion, 'ifcx_alpha');
  assert.equal(JSON.parse(ifcx).data.filter(item => item.attributes?.['usd::usdgeom::mesh']).length, 2);
  assert.deepEqual(await save('f12-model-source', 'original.ifcx'), readFileSync(validIfcxPath));
  await page.getByTestId('f12-fmt-ifc').click();
  assert.match(await page.getByTestId('f12-lost').first().innerText(), /parametric solids/i);
  const step = await save('f12-export', 'output.ifc');
  assert.match(step.toString(), /FILE_SCHEMA\(\('IFC4X3_ADD2'\)\)/);
  assert.equal((step.toString().match(/=IFCTRIANGULATEDFACESET\(/g) || []).length, 2);
  await page.getByTestId('f12-fmt-slv').click();
  const slv = await save('f12-export', 'output.slv');
  assert.equal(slv.subarray(0, 2).toString(), 'PK');
  const before = unpackProjectFromSlv(slv);
  assert.equal(before.bimModel.elements.length, 2);
  assert.deepEqual(Buffer.from(recoverModelSource(before.project).bytes), readFileSync(validIfcxPath));
  const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await fresh.route('**/*', route => new URL(route.request().url()).origin === BASE_URL ? route.continue() : route.abort());
  const reopened = await fresh.newPage();
  reopened.on('pageerror', e => pageErrors.push(String(e)));
  await reopened.goto(`${BASE_URL}/demo?r=12#tab=gantt`, { waitUntil: 'domcontentloaded' });
  await reopened.getByTestId('f12').waitFor();
  await reopened.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first().setInputFiles(join(tmp, 'output.slv'));
  try {
    await reopened.locator('[data-testid="import-preview-confirm"], [data-testid="import-panel"]').first().waitFor({ timeout: 12000 });
  } catch (error) {
    const state = await reopened.evaluate(() => ({ url: location.href, error: window.__wsApp?.state?.importError, text: document.body.innerText.slice(-3000) }));
    throw new Error(JSON.stringify(state), { cause: error });
  }
  const confirm = reopened.getByTestId('import-preview-confirm');
  if (await confirm.isVisible()) await confirm.click();
  const importPanel = reopened.getByTestId('import-panel');
  await importPanel.waitFor();
  assert.equal(await importPanel.getByTestId('import-error-view').count(), 0, await importPanel.innerText());
  await importPanel.getByRole('button', { name: 'Close', exact: true }).click();
  await reopened.locator('[data-testid="f12-tab"] button:nth-child(2)').click();
  assert.equal((await reopened.getByTestId('f12-ifc-file-name').innerText()).trim(), 'synthetic-sphere.ifcx');
  await reopened.getByTestId('f12-ifc-3d-canvas').waitFor();
  if (process.env.SOLV_IFC_EVIDENCE) {
    await reopened.screenshot({ path: join(process.env.SOLV_IFC_EVIDENCE, 'pr296-aside-slv-reopen.png') });
  }
  await reopened.locator('[data-testid="f12-tab"] button:nth-child(1)').click();
  await reopened.getByTestId('f12-fmt-slv').click();
  await captureExports(reopened);
  assert.deepEqual(await save('f12-model-source', 'reopened-original.ifcx', reopened), readFileSync(validIfcxPath));
  const after = unpackProjectFromSlv(await save('f12-export', 'reopened.slv', reopened));
  assert.deepEqual(after.bimModel, before.bimModel);
  assert.deepEqual(after.rulebookControls, before.rulebookControls);
  assert.deepEqual(after.project.ext.F12.ifc, before.project.ext.F12.ifc);
  await reopened.locator('[data-testid="f12-tab"] button:nth-child(2)').click();
  await reopened.getByTestId('f12-ifc-file').setInputFiles(join(tmp, 'output.ifc'));
  await reopened.getByText('output.ifc', { exact: true }).waitFor();
  assert.match(await reopened.getByTestId('f12-ifc-summary').innerText(), /IFC4X3_ADD2/);
  await reopened.getByTestId('f12-ifc-3d-canvas').waitFor();
  if (process.env.SOLV_IFC_EVIDENCE) {
    await reopened.screenshot({ path: join(process.env.SOLV_IFC_EVIDENCE, 'pr296-aside-step-import.png') });
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
  assert.equal(overflow, true, 'no horizontal overflow at 1440x900');
  assert.equal(pageErrors.length, 0, `pageErrors: ${pageErrors.join('; ')}`);

  console.log('PASS  Aside.app F12 IFCX and STEP import, painted geometry, rejected version, original/IFCX/STEP/SLV export, and fresh local-only SLV reopen with identical source bytes and normalized state (0 pageerrors, 0 overflow)');
} finally {
  if (browser) await browser.close();
  server?.kill('SIGTERM');
  rmSync(tmp, { recursive: true, force: true });
}
