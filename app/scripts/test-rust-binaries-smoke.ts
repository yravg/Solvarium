import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Locator } from 'playwright';

const base = process.env.BASE_URL;
assert.ok(base, 'Set BASE_URL to the compiled solvarium-server --dist endpoint');
const executablePath = join(homedir(), 'Applications', 'Aside.app', 'Contents', 'MacOS', 'Aside');
const browser = await chromium.launch({ executablePath });

async function checkOverlap(controls: Locator): Promise<number> {
  const boxes = await controls.evaluateAll(nodes => nodes.map(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return { x, y, width, height };
  }).filter(box => box.width > 0 && box.height > 0));
  assert.ok(boxes.length >= 2, 'layout check must measure at least two visible controls');
  for (const [index, box] of boxes.entries()) {
    for (const next of boxes.slice(index + 1)) {
      const horizontal = Math.min(box.x + box.width, next.x + next.width) - Math.max(box.x, next.x);
      const vertical = Math.min(box.y + box.height, next.y + next.height) - Math.max(box.y, next.y);
      assert.ok(horizontal <= 0 || vertical <= 0, 'visible controls overlap');
    }
  }
  return boxes.length;
}

try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, baseURL: base });
    try {
      await context.addInitScript(() => {
        localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
          welcomeDismissed: true, checklistOpen: false, checklistMinimized: true,
        }));
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('pageerror', error => errors.push(error.message));
      const checkWidth = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        .then(overflow => assert.ok(overflow <= 0, `horizontal overflow: ${overflow}px`));

      const health = await page.request.get('/healthz');
      assert.equal(health.status(), 200);
      assert.equal((await health.json()).ok, true);
      const docs = await page.goto('/docs/');
      assert.equal(docs?.status(), 200);
      assert.ok((await page.locator('h1').innerText()).trim());
      await checkWidth();

      const wasm = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('.wasm'));
      const demo = await page.goto('/demo?engine=wasm#mode=p6');
      assert.equal(demo?.status(), 200);
      const rows = page.locator('[data-testid^="home-demo-row-"] button.home-strip-rw');
      const riverside = page.getByTestId('home-demo-row-demo-riv').locator('button.home-strip-rw');
      await riverside.waitFor();
      const demoControls = await checkOverlap(rows);
      await checkWidth();

      await riverside.click();
      await page.waitForURL(url => url.hash.includes('p=DEMO-RIV'));
      const wasmResponse = await wasm;
      assert.equal(wasmResponse.status(), 200);
      assert.match(wasmResponse.headers()['content-type'], /^application\/wasm\b/);
      await page.keyboard.press('F9');
      const stamp = page.getByTestId('f10-stamp');
      await stamp.waitFor();
      const result = await stamp.innerText();
      assert.match(result, /P6 minute CPM \[wasm\]/);
      assert.match(await page.getByTestId('f10-run').innerText(), /Run \d+ · CPM/);
      const reportControls = await checkOverlap(page.locator('[data-testid="f10"] .c4-head button:visible'));
      await checkWidth();

      const open = async (id: string) => {
        await page.keyboard.press('Control+k');
        const search = page.getByTestId('wq-palette-input');
        await search.fill(id);
        await search.press('Enter');
      };
      await open('F05');
      const designated = page.getByTestId('f05-bl-ref');
      await designated.locator('..').getByRole('button', { name: 'Clear', exact: true }).click();
      await designated.waitFor({ state: 'hidden' });
      await page.getByTestId('ws-close-F05').click();
      await open('F209');
      await page.getByTestId('f209-name-input').fill('Smoke baseline');
      await page.getByTestId('f209-add').click();
      await page.getByTestId('f209-row-BL-00').waitFor();
      await page.getByTestId('f209-slot-primary').selectOption('BL-00');
      await page.getByTestId('ws-close-F209').click();
      await open('F46');
      const slot = page.getByTestId('f46-f209-slot');
      await slot.waitFor();
      assert.equal(await slot.getAttribute('data-tip'), 'Choose the F209 baseline for planned value');
      assert.equal(await slot.getAttribute('title'), await slot.getAttribute('data-tip'));
      await slot.selectOption('primary');
      await page.getByTestId('ws-close-F46').click();
      await open('F05');
      await page.getByTestId('f05-save').click();
      await page.getByTestId('f05-ok').filter({ hasText: /^Saved / }).waitFor();
      await page.getByTestId('ws-close-F05').click();
      await open('F46');
      await slot.waitFor();
      await page.waitForURL(url => new URLSearchParams(url.hash.slice(1)).get('r') === 'F46');
      await page.reload();
      assert.equal(await slot.inputValue(), 'primary');
      await checkWidth();

      assert.deepEqual(errors, []);
      console.log(`PASS ${viewport.width}×${viewport.height} health, docs, Riverside F9 ${result}; F46 tooltip and baseline slot persisted; ${demoControls + reportControls} controls, 0 overlap, 0 overflow, 0 console or page errors`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
