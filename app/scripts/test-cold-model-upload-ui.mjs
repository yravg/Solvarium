import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const executablePath = process.env.ASIDE_EXECUTABLE;
assert.ok(executablePath?.endsWith('/Aside.app/Contents/MacOS/Aside'));
const base = new URL(process.env.UI_URL);
assert.equal(base.hostname, '127.0.0.1');
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let release;
  let requested;
  const held = new Promise(resolve => { release = resolve; });
  const requestedWasm = new Promise(resolve => { requested = resolve; });
  await page.route('**/*solvarium_wasm_bg*.wasm', async route => {
    requested();
    await held;
    await route.continue();
  });
  await page.goto(new URL('/demo?r=12#tab=gantt', base).href);
  const picker = page.locator('[data-testid="import-input"], [data-testid="smw-import-input"]').first();
  const upload = (name, buffer) => picker.setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  const log = process.env.SOLV_COLD_UPLOAD_TRACE;
  if (log) {
    const recorded = readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line).action).filter(Boolean);
    assert.equal(recorded.length, 2);
    assert.equal(recorded[1].Custom?.name, 'importMalformed');
    await page.keyboard.insertText(recorded[0].TypeText.text);
  }
  const coldName = 'malformed.xer';
  await upload(coldName, Buffer.from('ERMHDR\tnot-a-version\n%T\tTASK\n'));
  await Promise.race([requestedWasm, new Promise((_, reject) => setTimeout(() => reject(new Error('WASM request missing')), 8000).unref())]);
  await page.waitForFunction(() => document.querySelector('[data-testid="f12"]'));
  assert.equal(await page.evaluate(() => window.__wsApp?.state?.importError || ''), '', 'import must not enter the WASM-backed reader while startup is held');
  assert.deepEqual(errors, []);
  release();
  const error = page.getByTestId('import-error-view');
  await error.waitFor();
  assert.match(await page.getByTestId('import-panel').innerText(), /malformed\.xer/);
  await page.getByTestId('import-panel').getByRole('button', { name: 'Close', exact: true }).click();
  await upload('warm-malformed.slv', Buffer.from('synthetic invalid archive'));
  await error.waitFor();
  assert.match(await page.getByTestId('import-panel').innerText(), /warm-malformed\.slv/);
  assert.deepEqual(errors, []);
  console.log(`PASS ${log ? 'recorded typing and malformed XER actions, ' : ''}cold XER and warm SLV error handling in Aside`);
} finally {
  await browser.close();
}
