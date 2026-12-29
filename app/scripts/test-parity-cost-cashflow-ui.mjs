import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { unzipSync, strFromU8 } from 'fflate';

const port = 33187,
  url = 'http://127.0.0.1:' + port + '/?r=64';
const vite = spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  'preview',
  '--port',
  String(port),
  '--strictPort',
  '--host',
  '127.0.0.1',
]);
let browser;
try {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: homedir() + '/Applications/Aside.app/Contents/MacOS/Aside' });
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const pg = await browser.newPage({ viewport: { width, height } });
    const downloadPath = await mkdtemp(tmpdir() + '/cost-cashflow-');
    pg.setDefaultTimeout(8000);
    const errors = [];
    pg.on('pageerror', (e) => errors.push(e.message));
    pg.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text());
    });
    const root = pg.locator('.cost-ledger');
    const click = (name) => root.getByRole('button', { name, exact: true }).click();
    const field = (x) => root.locator('[name="' + x + '"]');
    const open = async () => {
      await pg.locator('#root > *').first().waitFor({ state: 'attached', timeout: 45000 });
      await pg.getByTestId('f64-tab-ledger').click();
      await field('code').waitFor();
    };
    const save = async () => {
      if (width === 390) await pg.keyboard.press('ControlOrMeta+s');
      else await pg.getByTestId('wq-save').click();
      await pg.waitForFunction(
        () =>
          !document.querySelector('[data-testid="wq-save-dot"]') &&
          JSON.parse(localStorage.getItem('airl.projects.v1') || '{}').projects?.length,
      );
    };
    try {
      await pg.route('**/healthz', (route) => route.fulfill({ json: { mode: 'standalone', authEnabled: false } }));
      const session = await pg.context().newCDPSession(pg);
      await session.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath });
      await pg.goto(url);
      await open();
      await save();
      await pg.reload();
      await open();
      const totals = async (row) => (await row.locator('b').allTextContents()).map(Number);
      const project = root.locator('.cl-totals').first();
      const initial = await totals(project);
      await field('code').fill('C-7');
      await click('Add account');
      await field('activity').selectOption('A4');
      const add = async (kind, curve, qty, rate, actual) => {
        await root.getByLabel('Expense', { exact: true }).selectOption(kind);
        await root.getByLabel('Spread', { exact: true }).selectOption(curve);
        if (qty) await field('qty').fill(String(qty));
        await field('rate').fill(String(rate));
        await field('actual').fill(String(actual));
        await click('Add charge');
      };
      const costs = async () => (await root.locator('tbody tr td:nth-child(2)').allTextContents()).map(Number);
      const before = await costs();
      await add('Lump sum', 'Linear', 0, 100, 20);
      const linear = await costs();
      await click('Capture baseline');
      await add('Per unit', 'Front', 3, 20, 10);
      const front = await costs();
      await add('Resource', 'Back', 2, 50, 0);
      const back = await costs();
      const deltas = (a, b) => a.map((v, i) => Number((v - b[i]).toFixed(2))).filter((x) => x);
      assert.deepEqual(deltas(linear, before), [50, 50]);
      assert.deepEqual(deltas(front, linear), [45, 15]);
      assert.deepEqual(deltas(back, front), [25, 75]);
      const expected = [260, 30, 230, 260];
      assert.deepEqual(
        await totals(project),
        initial.map((n, i) => Number((n + expected[i]).toFixed(2))),
      );
      assert.deepEqual(await totals(root.locator('.cl-totals').filter({ hasText: 'CBS C-7' })), expected);
      await root.locator('summary').click();
      const wbs = await root.locator('details .cl-totals').all();
      assert.ok(wbs.length);
      const sum = [0, 0, 0, 0];
      for (const item of wbs) (await totals(item)).forEach((n, i) => (sum[i] += n));
      const final = await totals(project);
      sum.forEach((n, i) => assert.ok(Math.abs(n - final[i]) < 0.01 * wbs.length));
      const table = root.locator('tbody tr');
      const weekly = await table.count();
      const period = root.getByLabel('Period', { exact: true });
      await period.selectOption('monthly');
      assert.ok((await table.count()) <= weekly);
      const last = (await table.last().locator('td').allTextContents()).map(Number);
      assert.equal(last[2], final[3]);
      assert.equal(last[3], Number((initial[3] + 100).toFixed(2)));
      await period.selectOption('weekly');
      const index = linear.findIndex((value, i) => value > before[i]);
      assert.ok(index >= 0);
      await field('bucket').selectOption({ index });
      await field('cap').fill('1');
      await click('Set cap');
      const over = root.locator('tr[data-over=true]');
      const cells = await over.locator('td').allTextContents();
      assert.equal(Number(cells[5]), Number((Number(cells[1]) - 1).toFixed(2)));
      for (const name of ['CSV', 'Excel']) {
        const file = name === 'CSV' ? 'cashflow.csv' : 'cashflow.xlsx';
        await click(name);
        for (let n = 0; n < 100 && !(await readdir(downloadPath)).includes(file); n++) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        const bytes = await readFile(downloadPath + '/' + file);
        console.log(file, bytes.length);
        const content = name === 'CSV' ? bytes.toString() : strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml']);
        assert.ok(content.includes(cells[0]) && content.includes(String(Number(cells[5]))));
      }
      for (const size of ['A4', 'A3', 'A2', 'A1']) {
        await root.getByLabel('Paper', { exact: true }).selectOption(size);
        const [pop] = await Promise.all([pg.waitForEvent('popup'), click('Preview')]);
        await pop.getByText('Print ' + size).waitFor();
        assert.equal(await pop.locator('polyline').count(), 2);
        assert.equal(await pop.locator('tbody tr').count(), weekly);
        assert.ok((await pop.locator('body').innerText()).includes(cells[5]));
        await pop.close();
      }
      const metrics = await root.evaluate((el) => {
        const controls = [...el.querySelectorAll('button,input,select,summary')].map((x) => x.getBoundingClientRect());
        const overlaps = controls.filter((a, i) =>
          controls
            .slice(i + 1)
            .some(
              (b) =>
                Math.min(a.right, b.right) > Math.max(a.left, b.left) &&
                Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top),
            ),
        ).length;
        return {
          overlaps,
          overflow: Math.max(
            document.documentElement.scrollWidth - innerWidth,
            el.scrollWidth - el.clientWidth,
            el.parentElement.scrollWidth - el.parentElement.clientWidth,
          ),
          invalid: /NaN|Infinity/.test(el.innerHTML),
        };
      });
      assert.deepEqual(metrics, { overlaps: 0, overflow: 0, invalid: false });
      await save();
      await pg.reload();
      await open();
      assert.deepEqual(await totals(project), final);
      assert.deepEqual(await over.locator('td').allTextContents(), cells);
      await field('bucket').selectOption({ index });
      await field('cap').fill('0');
      await click('Set cap');
      assert.equal(await over.locator('td').nth(4).innerText(), '0.00');
      if (width === 390) await pg.keyboard.press('ControlOrMeta+z');
      else await pg.getByTestId('wq-undo').click();
      await pg.waitForFunction(
        () => document.querySelector('.cost-ledger tr[data-over=true] td:nth-child(5)')?.textContent === '1.00',
      );
      await pg.getByTestId('f64-tab-cash').click();
      const cash = pg.getByTestId('f64-cash').locator('tr.tot td').nth(2);
      assert.equal(Number((await cash.innerText()).replace(/[^0-9.]/g, '')), final[3]);
      await pg.goto(url.replace('r=64', 'r=213'));
      await pg
        .getByText(/^Cost Accounts & Expenses/)
        .first()
        .click();
      const register = pg.getByTestId('f213-tab-accounts');
      assert.ok((await register.innerText()).includes('C-7'));
      assert.match(await pg.getByTestId('f213-exp-budgeted').innerText(), /260/);
      assert.deepEqual(errors, []);
      console.log({ width, height, initial, final, weekly, cells, metrics, errors });
    } catch (error) {
      console.error(errors, (await pg.locator('body').innerText()).slice(-650));
      throw error;
    } finally {
      await pg.close();
      await rm(downloadPath, { recursive: true, force: true });
    }
  }
} finally {
  await browser?.close();
  vite.kill();
}
