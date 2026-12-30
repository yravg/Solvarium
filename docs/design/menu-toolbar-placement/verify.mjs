import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [playwright, aside, out] = process.argv.slice(2);
assert(out, 'Usage: node verify.mjs PLAYWRIGHT_INDEX ASIDE_EXECUTABLE PNG_OUTPUT_DIR');
const { chromium } = await import(pathToFileURL(resolve(playwright)));
await mkdir(out, { recursive: true });

const menuGroups = {
  file: [['Project files', 3], ['Interchange', 3]],
  edit: [['Edit history', 2], ['Activities', 4]],
  view: [['Views', 5], ['Panels', 2]],
  project: [['Project setup', 3], ['Reference plan', 2]],
  schedule: [['Calculate', 4], ['Track', 2]],
  resources: [['People & assignments', 3], ['Demand & cost', 3]],
  analysis: [['Quality & logic', 3], ['Risk & comparison', 3]],
  reports: [['Publish', 3], ['Progress reporting', 3]],
  tools: [['Assist & automate', 3], ['Setup', 3]],
  help: [['Learn', 4], ['Support', 2]],
};
const viewports = [[2040, 1000], [2040, 946], [1440, 900], [390, 844]];
const file = name => new URL(name + '.html', import.meta.url).href;

const browser = await chromium.launch({ executablePath: aside, headless: true });
const choice = (page, name) => page.getByRole('button', { name, exact: true });
const locator = (page, kind, id) => page.locator(`[data-${kind}="${id}"]`);
const openMobile = page => choice(page, '☰ Menu').click();

async function assertToolbar(page, id, compact) {
  const result = await page.locator('.oe-tbar').evaluate((toolbar, expectedMenu) => {
    const { commands } = JSON.parse(document.querySelector('#data').textContent);
    const source = new DOMParser().parseFromString(commands[expectedMenu].toolbar, 'text/html');
    const describe = root => [...root.querySelectorAll('.oe-tbar-grp')].map(group => ({
      id: group.dataset.testid,
      title: group.querySelector('.oe-tbar-glbl').textContent,
      buttons: [...group.querySelectorAll('button')].map(button => ({
        id: button.dataset.testid,
        label: button.querySelector(':scope > span').textContent,
        title: button.title,
        fid: button.dataset.fid,
        pressed: button.getAttribute('aria-pressed'),
        expanded: button.getAttribute('aria-expanded'),
        disabled: button.disabled,
        classes: button.className,
        shortcut: button.getAttribute('aria-keyshortcuts'),
        icon: button.querySelector('svg').outerHTML,
        badge: button.querySelector('.oe-tb-badge')?.textContent,
      })),
    }));
    const groups = [...toolbar.querySelectorAll('.icon-group')];
    const icons = groups.flatMap(group => [...group.querySelectorAll('button svg')]);
    const badges = [...toolbar.querySelectorAll('.oe-tb-badge')];
    const boundary = toolbar.getBoundingClientRect();
    const inBounds = el => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left >= boundary.left && r.right <= boundary.right + 1 &&
        r.top >= boundary.top && r.bottom <= boundary.bottom + 1;
    };
    return {
      actual: describe(toolbar), expected: describe(source), selected: toolbar.dataset.activeMenu,
      iconWidths: icons.map(icon => icon.getBoundingClientRect().width),
      iconsVisible: icons.every(inBounds),
      badgesVisible: badges.every(el => inBounds(el) && getComputedStyle(el).clipPath === 'none'),
      commandGroups: groups.map(group => [group.querySelector('.oe-tbar-glbl').textContent, group.querySelectorAll('button').length]),
      start: groups[0]?.getBoundingClientRect().left - boundary.left,
      scroll: toolbar.scrollWidth - toolbar.clientWidth,
    };
  }, id);
  assert.equal(result.selected, id);
  assert.deepEqual(result.actual, result.expected, id + ' differs from PR 306');
  if (compact) {
    assert.deepEqual(result.commandGroups, menuGroups[id]);
    assert.ok(result.iconWidths.every(width => width === 12), id + ' icon size');
    assert.ok(result.start < 16, id + ' left alignment');
    assert.ok(result.iconsVisible && result.badgesVisible, id + ' clipped an icon or badge');
    assert.ok(result.scroll <= 1, id + ' toolbar overflow');
  }
}

async function assertAfter(page, selector) {
  const asset = page.locator(selector);
  await asset.evaluate(img => img.decode());
  assert.equal(await page.locator('nav.wf-bar-nav,.wf-bar-row').count(), 0);
  assert.ok(await asset.evaluate(img => img.naturalHeight));
}

async function inspectPlacement(page, phone, makeSheet) {
  const cards = [];
  for (const id of Object.keys(menuGroups)) {
    if (phone) await openMobile(page);
    await locator(page, 'select', id).click();
    await assertToolbar(page, id, true);
    if (makeSheet) cards.push(await page.locator('.oe-tbar').evaluate(el => el.outerHTML));

    const enabled = page.locator('.icon-group button:enabled').first();
    await enabled.hover();
    assert.equal(await page.locator('.tool-tooltip').innerText(), await enabled.getAttribute('title'));
    await enabled.click();
    assert.match(await page.getByRole('status').innerText(), /Command preview/);

    if (phone) await openMobile(page);
    await locator(page, 'menu', id).click();
    const drop = page.locator(phone ? '.phone-menu-pairs > .oe-drop' : '#frame > .oe-drop');
    assert.ok(await drop.getByRole('menuitem').count());
    assert.equal(await drop.getAttribute('data-testid'), 'oe-dropdown-' + id);
    await assertToolbar(page, id, true);
    await page.keyboard.press('Escape');
    assert.equal(await drop.count(), 0);
  }
  return cards;
}

async function saveSheet(page, cards) {
  await page.evaluate(markups => {
    const sheet = document.createElement('main');
    sheet.id = 'contact-sheet';
    sheet.style.cssText = 'color:var(--text);background:var(--review-bg);width:800px;padding:16px';
    const heading = document.createElement('h1');
    heading.textContent = 'Solvarium · Compact toolbar by menu';
    sheet.append(heading);
    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 10px';
    for (const markup of markups) {
      const card = document.createElement('section');
      card.style.cssText = 'border:1px solid var(--line-2);border-radius:4px;background:var(--surface);overflow:hidden';
      const title = document.createElement('h2');
      title.style.cssText = 'font-size:12px;margin:0;padding:5px 8px;background:var(--panel)';
      const template = document.createElement('template');
      template.innerHTML = markup;
      const toolbar = template.content.firstElementChild;
      title.textContent = toolbar.getAttribute('aria-label').replace(/ toolbar$/, '');
      toolbar.style.height = '47px';
      card.append(title, toolbar);
      grid.append(card);
    }
    sheet.append(grid);
    document.body.replaceChildren(sheet);
  }, cards);
  assert.equal(await page.locator('#contact-sheet .oe-tbar').evaluateAll(
    toolbars => toolbars.every(toolbar => toolbar.scrollWidth <= toolbar.clientWidth),
  ), true);
  await page.locator('#contact-sheet').screenshot({ path: join(out, 'toolbar-contact-sheet.png') });
}

async function exercisePreview(name) {
  const placement = name === 'placement';
  const page = await browser.newPage({ viewport: { width: 2040, height: 1200 } });
  const errors = [];
  const remote = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (/^https?:/.test(req.url())) remote.push(req.url()); });
  await page.goto(file(name));
  await page.evaluate(() => document.fonts.ready);
  if (!placement) {
    assert.equal(await choice(page, 'Existing SDPM toolbar').getAttribute('aria-pressed'), 'true');
    await assertAfter(page, '.baseline');
    const baseline = await page.locator('.baseline').getAttribute('src');
    await choice(page, 'Before').click();
    assert.notEqual(await page.locator('.baseline').getAttribute('src'), baseline);
    await choice(page, 'Opt in to split toolbar').click();
    await page.reload();
    assert.equal(await choice(page, 'Opt in to split toolbar').getAttribute('aria-pressed'), 'true');
    await page.getByRole('menu', { name: 'Schedule menu', exact: true }).waitFor();
    await page.goto(file('placement'));
    await assertToolbar(page, 'schedule', true);
    assert.equal(await choice(page, 'Compact tools + ribbon').getAttribute('aria-pressed'), 'true');
    await page.goto(file(name));
    await page.getByRole('menu', { name: 'Schedule menu', exact: true }).waitFor();
    await choice(page, 'Existing SDPM toolbar').click();
    await page.reload();
    assert.equal(await choice(page, 'Existing SDPM toolbar').getAttribute('aria-pressed'), 'true');
  }

  let cards = [];
  for (const [width, height] of viewports) {
    const phone = width === 390;
    const suffix = height === 946 ? '2040x946' : String(width);
    await page.setViewportSize({ width, height: height + 150 });
    await choice(page, width + ' × ' + height).click();
    const frame = page.locator('#frame');
    for (const ui of ['Old UI', 'New UI']) {
      await choice(page, ui).click();
      await choice(page, 'Before').click();
      assert.deepEqual(await frame.evaluate(el => [el.offsetWidth, el.offsetHeight]), [width, height]);
      assert.deepEqual(await frame.locator('.baseline').evaluate(async img => {
        await img.decode();
        return [img.naturalWidth, img.naturalHeight];
      }), [width, height]);
      await choice(page, placement ? 'Compact tools + ribbon' : 'Opt in to split toolbar').click();
      if (ui === 'Old UI') {
        assert.equal(await frame.locator('.oe-tbar').count(), 0);
        continue;
      }

      if (placement) {
        await assertAfter(page, phone ? '.phone-workspace' : '.placement-workspace');
        const snapshots = await inspectPlacement(page, phone, width === 1440);
        if (snapshots.length) cards = snapshots;
        if (phone) await openMobile(page);
        await locator(page, 'select', 'schedule').click();
        if (!phone) {
          const ribbon = frame.locator('.restored-ribbon');
          assert.equal((await ribbon.boundingBox()).height, 130);
          await ribbon.getByRole('button', { name: 'Report', exact: true }).click();
          assert.equal(await locator(page, 'ribbon', 'report').getAttribute('aria-pressed'), 'true');
          await assertToolbar(page, 'schedule', true);
          await ribbon.locator('img').evaluate(img => img.decode());
          await page.evaluate(() => document.activeElement.blur());
          await frame.screenshot({ path: join(out, 'placement-report-' + suffix + '.png') });
          await locator(page, 'ribbon', 'schedule').click();
          await page.keyboard.press('Escape');
        }
      } else if (phone) {
        await assertAfter(page, '.baseline');
        await openMobile(page);
        for (const id of Object.keys(menuGroups)) {
          const name = id[0].toUpperCase() + id.slice(1);
          const summary = frame.locator('summary').getByText(name, { exact: true });
          await summary.click();
          await frame.getByRole('menu', { name: name + ' menu', exact: true }).waitFor();
          await summary.click();
        }
        await page.keyboard.press('Escape');
      } else {
        await assertAfter(page, '.sdpm-workspace');
        for (const id of Object.keys(menuGroups)) {
          await locator(page, 'select', id).click();
          await assertToolbar(page, id, false);
          assert.equal(await frame.locator(':scope > .oe-drop').count(), 0);
          await locator(page, 'menu', id).click();
          assert.ok(await frame.locator(':scope > .oe-drop [role="menuitem"]').count());
          await page.keyboard.press('Escape');
        }
        await choice(page, 'Use existing SDPM toolbar').click();
        await assertAfter(page, '.baseline');
        if (height === 946) await frame.screenshot({ path: join(out, 'coexistence-existing-2040x946.png') });
        await choice(page, 'Opt in to split toolbar').click();
        await page.getByRole('menu', { name: 'Schedule menu', exact: true }).waitFor();
      }

      if (!phone) {
        if (placement) await locator(page, 'menu', 'schedule').click();
        await frame.getByRole('menuitem', { name: /Progress, Control & Field Screens/ }).click();
        assert.ok(await frame.locator('.oe-drop-sub [role="menuitem"]').count());
        await page.keyboard.press('Escape');
        if (!placement) await locator(page, 'menu', 'schedule').click();
      }
      await page.evaluate(() => document.activeElement.blur());
      await frame.screenshot({ path: join(out, name + '-' + suffix + '.png') });
      await choice(page, 'Classic Layout').click();
      assert.equal(await frame.locator('.preview-nav').count(), 0);
    }
  }
  if (placement) await saveSheet(page, cards);
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
  await page.close();
  console.log(name, 'passed at', viewports.map(v => v.join('×')).join(', '));
}

try {
  await Promise.all(['placement', 'coexistence'].map(exercisePreview));
  const direct = await browser.newPage();
  await direct.goto(file('coexistence') + '?toolbar=split&size=2040x946');
  await direct.getByRole('menu', { name: 'Schedule menu', exact: true }).waitFor();
  assert.equal(await choice(direct, '2040 × 946').getAttribute('aria-pressed'), 'true');
  assert.equal(await direct.evaluate(() => localStorage.getItem('solv.preview.sdpmToolbar')), null);
  await direct.close();
  console.log('SDPM default, persisted opt-in, independent Solvarium mode and direct split link passed.');
} finally {
  await browser.close();
}
