import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright';

const base = new URL(process.env.UI_URL);
const executablePath = process.env.ASIDE_EXECUTABLE;
assert.ok(executablePath?.endsWith('/Aside.app/Contents/MacOS/Aside'), 'Set ASIDE_EXECUTABLE to the Aside binary');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));

const readBurst = async (path, fallback) => [...(path ? await readFile(path, 'utf8') : fallback).trimEnd()];
const first = await readBurst(process.env.SOLV_F218_FIRST_TEXT, 'à日e\u0301🀯—'.repeat(28) + 'x9{}✓:Qxyz');
const last = await readBurst(process.env.SOLV_F218_FINAL_TEXT, 'Ü日⁀\u0308〒\u200d🤡'.repeat(10) + 'a5[]?!');
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
page.setDefaultTimeout(15000);
const errors = [];
const requests = new Map();
const log = (event, fields = {}) => console.log(JSON.stringify({ time: performance.now(), event, ...fields }));
page.on('request', r => requests.set(r, { url: r.url(), started: performance.now() }));
page.on('response', r => {
  const entry = requests.get(r.request());
  if (entry) Object.assign(entry, { status: r.status(), mime: r.headers()['content-type'] });
});
page.on('requestfinished', r => {
  const entry = requests.get(r);
  if (entry) entry.finished = performance.now();
});
page.on('requestfailed', r => {
  const entry = requests.get(r);
  if (entry) entry.failure = r.failure();
});
page.on('pageerror', error => { errors.push(error.stack ?? error.message); log('page-error', { error: error.stack ?? error.message }); });

try {
  await page.addInitScript(() => {
    if (location.protocol === 'http:') {
      localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true }));
    }
    window.f218Probe = { longTasks: [], uploads: [], inputCount: 0 };
    document.addEventListener('input', () => window.f218Probe.inputCount++, true);
    new PerformanceObserver(list => {
      for (const item of list.getEntries()) window.f218Probe.longTasks.push([item.startTime, item.duration]);
    }).observe({ type: 'longtask', buffered: true });
  });
  const cdp = await page.context().newCDPSession(page);
  const wasm = page.waitForResponse(response => response.url().includes('.wasm') && response.ok());
  await page.goto(new URL('/demo#p=DEMO-J30&tab=data&mode=p6', base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__wsApp?._storageReady && window.__wsApp?._custom?.proj?.code === 'DEMO-J30' &&
    window.__wsApp.project.activities.length === 32 && window.__wsApp.wsFeature('F218'));
  const grid = page.getByTestId('dur-J1');
  await grid.waitFor();

  await page.evaluate(() => {
    const app = window.__wsApp;
    const feature = app.wsFeature('F218');
    window.f218Probe.open = app.wsOpen('F218', undefined, 'dock-bottom');
    window.f218Probe.module = { phase: 'pending' };
    feature.load().then(
      module => { window.f218Probe.module = { phase: 'evaluated', hasDefault: typeof module.default === 'function', time: performance.now() }; },
      error => { window.f218Probe.module = { phase: 'rejected', error: String(error), time: performance.now() }; },
    );
  });
  await page.waitForFunction(() => window.f218Probe.module.phase !== 'pending');
  const module = await page.evaluate(() => window.f218Probe.module);
  log('window-module', module);
  assert.equal(module.phase, 'evaluated');
  assert.equal(module.hasDefault, true);
  const bottom = page.getByTestId('ws-dock-bottom');
  await bottom.waitFor();
  const folded = await bottom.getAttribute('data-folded');
  log('bottom-dock', { folded, bodyVisible: await page.getByTestId('f218-window').isVisible() });
  if (folded === '1') {
    await page.evaluate(() => window.__wsApp.wsOpen('F218', undefined, 'float'));
  }
  await page.getByTestId('f218-window').waitFor();
  await page.getByTestId('smw-rem-J3').waitFor();
  assert.equal(await (await wasm).finished(), null);
  await page.evaluate(() => {
    const app = window.__wsApp;
    const importFile = app.importFile;
    app.importFile = function (...args) {
      const item = { phase: 'pending', start: performance.now(), name: args[0].name };
      window.f218Probe.uploads.push(item);
      const promise = importFile.apply(this, args);
      window.f218Probe.promise = promise;
      promise.then(value => Object.assign(item, { phase: 'resolved', end: performance.now(), value }),
        error => Object.assign(item, { phase: 'rejected', end: performance.now(), value: String(error) }));
      return promise;
    };
  });

  const snapshot = () => page.evaluate(() => {
    const { promise, ...probe } = window.f218Probe;
    return { ...probe, pageTime: performance.now(), modalCount: document.querySelectorAll('[aria-modal=true]').length,
      field: document.activeElement?.getAttribute('data-testid'), f218: !!document.querySelector('[data-testid=f218-window]'),
      importPanel: document.querySelector('[data-testid=import-panel]')?.textContent };
  });
  const upload = async tag => {
    await page.evaluate(() => {
      const input = document.querySelector('[data-testid=import-input]');
      if (!(input instanceof HTMLInputElement)) throw new Error('Missing upload control');
      const files = new DataTransfer();
      files.items.add(new File(['ERMHDR\tnot-a-version\n%T\tTASK\n'], 'malformed.xer', { type: 'text/plain' }));
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const start = performance.now();
    const response = await cdp.send('Runtime.evaluate', {
      expression: 'window.f218Probe.promise', awaitPromise: true, returnByValue: true,
    });
    log('upload-ack', { tag, elapsed: performance.now() - start, response });
    assert.equal(response.exceptionDetails, undefined);
    assert.match(response.result.value, /XER has no PROJECT row/);
    await page.getByTestId('import-panel').filter({ hasText: 'XER has no PROJECT row' }).waitFor();
  };
  const burst = async (tag, chars) => {
    const requested = performance.now();
    await Promise.all(chars.map(async (text, i) => {
      const result = await cdp.send('Input.insertText', { text });
      log('typing-ack', { tag, i, elapsed: performance.now() - requested, result });
    }));
  };
  await upload('primer');
  await grid.selectText();
  const before = await snapshot();
  assert.equal(before.field, 'dur-J1');
  assert.equal(before.modalCount, 0);
  log('before', before);
  await burst('recorded', first);
  await upload('recorded');
  await burst('terminal', last);
  const frame = await cdp.send('Runtime.evaluate', {
    expression: 'new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))', awaitPromise: true, returnByValue: true,
  });
  assert.equal(frame.exceptionDetails, undefined);
  log('terminal-frame', frame);
  const after = await snapshot();
  log('complete', after);
  assert.equal(after.f218, true);
  assert.equal(after.modalCount, 0);
  assert.equal(after.inputCount - before.inputCount, first.length + last.length);
  assert.equal(after.uploads.length, 2);
  assert.ok(after.uploads.every(item => item.phase === 'resolved'));
  assert.deepEqual(errors.filter(error => !error.includes('chrome-extension://fjdhphbdlfjogobdofoaagnlnkoibdge/')), []);
} finally {
  log('requests', { requests: [...requests.values()] });
  log('screen', { href: page.url(), screen: await page.locator('body').innerText({ timeout: 2000 }).then(text => text.slice(0, 1800), () => null) });
  if (process.env.SOLV_F218_SCREENSHOT) await page.screenshot({ path: process.env.SOLV_F218_SCREENSHOT, timeout: 3000 }).catch(error => log('screenshot-error', { message: error.message }));
  await browser.close();
}
