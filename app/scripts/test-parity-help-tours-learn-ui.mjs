import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../../deploy/serve.mjs';
import { GUIDED_TOURS } from '../src/onboarding/guidedTours.ts';
import { LEARN_LESSONS } from '../src/learn/learnCheckers.ts';

const aside = process.env.ASIDE_EXECUTABLE || join(homedir(), 'Applications/Aside.app/Contents/MacOS/Aside');
const server = process.env.UI_URL ? null : await createApp();
if (server) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = process.env.UI_URL || `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: aside });

async function visible(page, id) {
  const item = page.getByTestId(id).first();
  await item.waitFor({ state: 'visible' });
  return item;
}

async function click(page, id) {
  await (await visible(page, id)).click();
}

async function layout(page, id, spotlight) {
  const panel = await visible(page, id);
  const result = await panel.evaluate((element, spot) => {
    const rect = element.getBoundingClientRect();
    const anchor = spot && document.querySelector(`[data-testid="${spot}"]`)?.getBoundingClientRect();
    const overlap = anchor && Math.max(0, Math.min(rect.right, anchor.right) - Math.max(rect.left, anchor.left))
      * Math.max(0, Math.min(rect.bottom, anchor.bottom) - Math.max(rect.top, anchor.top));
    return {
      viewport: rect.left >= -1 && rect.top >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
      overflow: Math.max(document.documentElement.scrollWidth - innerWidth, element.scrollWidth - element.clientWidth),
      overlap: overlap || 0,
    };
  }, spotlight);
  assert.deepEqual(result, { viewport: true, overflow: 0, overlap: 0 }, id);
}

async function walkTours(page) {
  let count = 0;
  for (const tour of GUIDED_TOURS) {
    await click(page, `planner-tour-launch-${tour.id}`);
    for (const [index, step] of tour.steps.entries()) {
      await page.locator(`[data-testid="guided-tour-card"][data-step="${step.id}"]`).waitFor();
      await page.waitForFunction(({ allowed }) => {
        const ring = document.querySelector('[data-testid="guided-tour-spotlight"]');
        return !!ring && [...document.querySelectorAll(allowed)].some(node => node.getAttribute('data-testid') === ring.dataset.target);
      }, { allowed: step.selector }, { timeout: 4000 });
      await layout(page, 'guided-tour-card', 'guided-tour-spotlight');
      const next = index === tour.steps.length - 1 ? 'guided-tour-finish' : 'guided-tour-next';
      await click(page, next);
      count++;
    }
    await page.getByTestId('guided-tour-card').waitFor({ state: 'detached' });
  }
  console.log(`Guided tours: ${count} target and card checks`);
}

async function checklist(page) {
  await click(page, 'planner-step-go-baseline');
  const completion = page.getByTestId('planner-step-check-baseline');
  assert.equal(await completion.getAttribute('aria-checked'), 'false');
  await click(page, 'f209-add');
  await page.locator('[data-testid="planner-step-check-baseline"][aria-checked="true"]').waitFor();
  await click(page, 'ws-close-F209');
}

async function practice(page, manual) {
  await page.goto(base + '/demo?r=221');
  await visible(page, 'f221');
  const projectLabel = () => page.getByTestId('switcher-name').first().textContent();
  const original = await projectLabel();
  assert.equal(await page.getByTestId('planner-welcome').count(), 0);
  assert.equal(await page.getByTestId('planner-checklist').count(), 0);
  let count = 0;
  for (const lesson of LEARN_LESSONS) {
    await click(page, count ? 'learn-next-lesson' : `f221-start-${lesson.id}`);
    if (!count) {
      await click(page, 'learn-show-me');
      await page.locator('[data-testid="learn-side-card"][data-step-index="1"]').waitFor();
      await click(page, 'learn-reset');
    }
    const step = index => page.locator(`[data-testid="learn-side-card"][data-lesson-id="${lesson.id}"][data-step-index="${index}"]`);
    await step(0).waitFor();
    for (let index = 0; index < lesson.steps.length; index++) {
      await step(index).waitFor();
      await layout(page, 'learn-side-card');
      if (manual && lesson.id === 'run-f9-cpm' && index === 0) {
        await page.keyboard.press('F9');
      } else if (manual && lesson.id === 'three-week-lookahead' && index > 0) {
        if (index === 1) {
          await click(page, 'smw-tab-lookahead');
          await click(page, 'smw-la-6w');
          assert.equal(await step(1).count(), 1, 'six weeks must not complete three-week step');
          await click(page, 'smw-la-3w');
        } else {
          await visible(page, 'smw-lookahead-table');
          await click(page, 'smw-lookahead-copy');
          const clipboard = await page.evaluate(() => navigator.clipboard.readText());
          assert.match(clipboard, /Finish/);
        }
      } else if (manual && lesson.id === 'export-report' && index === 2) {
        const download = page.waitForEvent('download');
        await click(page, 'f85-docx');
        assert.match((await download).suggestedFilename(), /assurance_report.*\.docx/i);
      } else {
        await click(page, 'learn-show-me');
      }
    }
    await visible(page, 'learn-complete-state');
    console.log(`Practice: ${lesson.id} complete`);
    count++;
  }
  await click(page, 'learn-all-lessons');
  assert.match(await (await visible(page, 'f221-progress')).innerText(), /8 of 8/);
  await click(page, 'learn-exit');
  await page.getByTestId('learn-side-card').waitFor({ state: 'detached' });
  assert.equal(await projectLabel(), original, 'exiting practice restores the project label');
  await page.goto(base + '/demo?r=221');
  assert.match(await (await visible(page, 'f221-progress')).innerText(), /8 of 8/);
}

async function glossaryAndHelp(page, width) {
  await page.goto(base + '/demo#tab=gantt');
  if (width < 600) await click(page, 'phone-menu');
  await click(page, 'help-link');
  await click(page, 'hdr-help-glossary');
  await layout(page, 'glossary-drawer');
  await (await visible(page, 'glossary-search')).fill('Total Float');
  await click(page, 'glossary-open-F06');
  await visible(page, 'ws-win-F06');
  await page.goto(base + '/demo?r=220');
  await (await visible(page, 'f220-search')).fill('Weekly Progress');
  await click(page, 'f220-guide-weekly-progress-lookahead');
  assert.match(await (await visible(page, 'f220-title')).innerText(), /Progress/i);
  await page.goto(base + '/demo#tab=gantt');
  if (width < 600) await click(page, 'phone-menu');
  await click(page, 'help-link');
  await click(page, 'hdr-help-centre');
  await (await visible(page, 'help-search')).fill('import xer');
  await click(page, 'help-guide-import-xer');
  await visible(page, 'help-open-import-xer');
  await layout(page, 'help-dialog');
  assert.equal(await (await visible(page, 'help-centre')).evaluate(el => el.scrollWidth - el.clientWidth), 0);
}

async function updates(page) {
  await page.goto(base + '/demo?r=102');
  await (await visible(page, 'wn-q')).fill('How-to Center');
  await click(page, 'wn-play-F220');
  await visible(page, 'wn-card');
  await click(page, 'wn-next');
  await visible(page, 'wn-spot');
  await layout(page, 'wn-card', 'wn-spot');
  assert.equal(await page.getByTestId('wn-missing').count(), 0);
  await click(page, 'wn-prev');
  await click(page, 'wn-skip');
  await page.getByTestId('wn-card').waitFor({ state: 'detached' });
  await page.goto(base + '/demo?r=102');
  await (await visible(page, 'wn-q')).fill('Practice Lessons');
  await click(page, 'wn-play-F221');
  await click(page, 'wn-next');
  await visible(page, 'wn-spot');
  await layout(page, 'wn-card', 'wn-spot');
  await click(page, 'wn-next');
  await page.getByTestId('wn-card').waitFor({ state: 'detached' });
}

async function docs(page, width) {
  const external = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(base).origin) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  const response = await page.goto(base + '/docs/');
  assert.equal(response.status(), 200);
  if (width < 900) await page.locator('#doc-menu-btn').click();
  await page.locator('#doc-search').fill('Weekly Progress');
  await page.locator('#doc-search-results a').first().click();
  await page.locator('main h1').filter({ hasText: /Weekly Progress/i }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  assert.deepEqual(external, []);
}

async function docsIntegrity() {
  const response = await fetch(base + '/docs/search-index.json');
  assert.equal(response.status, 200);
  const index = await response.json();
  const pages = new Map([...new Set(index.map(item => item.url.split('#')[0]))].map(url => [url, '']));
  await Promise.all([...pages.keys()].map(async url => {
    const article = await fetch(base + url, { redirect: 'manual' });
    assert.equal(article.status, 200, url);
    const html = await article.text();
    assert.match(html, /<main class="doc-main"/, url);
    pages.set(url, html);
  }));
  const assets = new Set();
  for (const [page, html] of pages) {
    for (const [, path] of html.matchAll(/(?:href|src)="((?:\/(?!\/)|#)[^"]*)"/g)) {
      const url = new URL(path, base + page);
      if (!pages.has(url.pathname)) assets.add(url.pathname);
      if (url.hash && pages.has(url.pathname)) assert.ok(pages.get(url.pathname)?.includes(`id="${url.hash.slice(1)}"`), `${page} → ${path}`);
    }
  }
  for (const item of index) {
    const [path, fragment] = item.url.split('#');
    if (fragment) assert.ok(pages.get(path)?.includes(`id="${fragment}"`), item.url);
  }
  for (const path of assets) assert.equal((await fetch(base + path, { method: 'HEAD', redirect: 'manual' })).status, 200, path);
  console.log(`Documentation: ${pages.size} HTTP 200 pages, ${assets.size} linked assets, ${index.length} indexed destinations`);
}

try {
  await docsIntegrity();
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    for (const mode of ['old', 'new']) {
      const context = await browser.newContext({ viewport: { width, height }, permissions: ['clipboard-read', 'clipboard-write'], reducedMotion: 'reduce' });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      await context.addInitScript(value => localStorage.setItem('solv.uiMode.v1', value), mode);
      console.log(`${mode} UI at ${width}×${height}`);
      await page.goto(base + '/demo');
      await click(page, 'planner-role-msp');
      await layout(page, 'planner-checklist');
      assert.equal(await page.locator('html').getAttribute('data-ui-mode'), mode);
      if (width === 1440 && mode === 'old') await checklist(page);
      await walkTours(page);
      await click(page, 'planner-checklist-min');
      await page.reload();
      await visible(page, 'planner-checklist-pill');
      assert.equal(await page.getByTestId('planner-checklist').count(), 0);
      assert.equal(await page.getByTestId('planner-welcome').count(), 0);
      await updates(page);
      if (mode === 'old') {
        await glossaryAndHelp(page, width);
        console.log('Glossary and both help viewers verified');
        await practice(page, width === 1440);
        await docs(page, width);
      }
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
} finally {
  await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
}
