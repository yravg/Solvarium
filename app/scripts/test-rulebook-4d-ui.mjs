import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.UI_URL || 'http://127.0.0.1:4193');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), 'Use an isolated local preview');
const aside = process.env.ASIDE_EXECUTABLE || join(homedir(), 'Applications/Aside.app/Contents/MacOS/Aside');
assert.match(aside, /\/Aside\.app\/Contents\/MacOS\/Aside$/);
const evidence = process.env.EVIDENCE_DIR;
const stamp = new Date().toISOString().slice(0, 10);
const demos = [
  ['rb-sphere-tanks', 'Sphere Storage Tanks EPCC', 25, 'SPH-A-SH-01', 'SP-101A Horton Sphere Shell', 'SPH-ENG-SE-01', 'SPH-COM-EL-01'],
  ['rb-epcc-jetty', 'EPCC Marine Jetty', 17, 'C-MJ-19-PIL', 'Axis 19: 5 Steel Pipe Piles', 'CTJ-ENG-DOC-01', 'C-MJ-ELE'],
  ['rb-offshore-platforms', 'Offshore Platforms & Bridge', 10, 'PLT-BR-STR', '45 m Inter-Platform Open-Truss Bridge', 'PLT-ENG-01', 'PLT-LO-07'],
  ['rb-fpu-epcc-risk', 'FPU EPCC + Monte Carlo Risk', 13, 'FPU-CO-MY-02', 'Compressor Module (CO) Gas Turbines', 'FPU-ENG-GN', 'FPU-HK-01'],
  ['rb-separator-piping-deck', 'Separator & Piping Deck Sequence', 11, 'SI-02', 'Production Separator Vessel V-2101', 'SPD-MAT-01', 'SPD-CLOSE-01'],
];

if (evidence) await mkdir(evidence, { recursive: true });
const browser = await chromium.launch({
  executablePath: aside,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
});
const results = [];
const status = (date, row) => date < row.start ? 'Not started' : date <= row.finish ? 'In progress' : 'Done';
const iso = (date) => date.split('/').reverse().join('-');

async function verifyDemo([key, name, elements, activity, component, edit, successor]) {
  const report = { key, activity, component };
  results.push(report);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  // Match the static-host account response so this synthetic run never writes account data.
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 404, body: '' }));
  await ctx.addInitScript(() => localStorage.setItem('solv.plannerOnboarding.v1',
    JSON.stringify({ welcomeDismissed: true, checklistOpen: false, checklistMinimized: true })));
  const page = await ctx.newPage();
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/^Failed to load resource:.*404/.test(message.text())) errors.push(message.text());
  });

  const id = (name) => page.getByTestId(name);
  const win = () => page.locator('.ws-win').filter({ has: id('f187') });
  const shot = async (phase) => evidence && page.screenshot({ path: join(evidence, stamp + '-' + key + '-' + phase + '.png') });
  const buttonState = () => id('bim-an-play').getAttribute('aria-pressed');
  const row = async (act) => {
    const [name, start, finish, state] = await id('bim-an-row-' + act).locator('td').allTextContents();
    assert.ok(name?.startsWith(act + ' ') && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(finish), act + ' has scheduled dates');
    return { name, start, finish, state };
  };
  const frame = async () => page.evaluate(() => {
    const panel = document.querySelector('[data-testid="bim-an"]');
    const viewer = document.querySelector('[data-testid="bim-3d"]');
    const range = panel.querySelector('input[type=range]');
    const counts = Object.fromEntries(['done', 'progress', 'notstarted', 'unlinked'].map((state) =>
      [state, Number(panel.querySelector('[data-testid="bim-an-n-' + state + '"]').textContent)]));
    return {
      day: Number(panel.dataset.day), date: range.getAttribute('aria-valuetext'),
      min: Number(range.min), max: Number(range.max), counts,
      tris: Number(viewer.dataset.tris), states: viewer.dataset['4d'], camera: viewer.dataset.cam,
    };
  });
  const waitDay = (day) => page.waitForFunction((value) => Number(
    document.querySelector('[data-testid="bim-an"]')?.getAttribute('data-day')) === value, day);
  const scrub = async (day) => {
    await id('bim-an-scrub').evaluate((range, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(range, String(value));
      range.dispatchEvent(new Event('input', { bubbles: true }));
      range.dispatchEvent(new Event('change', { bubbles: true }));
    }, day);
    await waitDay(day);
    return frame();
  };
  const open4d = async () => {
    const navigationStart = performance.now();
    const menu = id('phone-menu');
    const phone = await menu.isVisible();
    if (phone) {
      await menu.click();
    } else {
      await id('hdr-group-schedule').click();
      if (!await id('model-strip').isVisible()) await id('rb-generate').click();
    }
    const viewerStart = performance.now();
    await id(phone ? 'model-v-bim4d' : 'model-s-fourd').click();
    if (phone && await menu.getAttribute('aria-expanded') === 'true') await menu.click();
    await id('bim-title').filter({ hasText: key + '.ifc' }).waitFor();
    await page.waitForFunction(() => Number(document.querySelector('[data-testid="bim-3d"]')?.getAttribute('data-tris')) > 0);
    const canvasReady = performance.now();
    if (await win().getAttribute('data-mode') !== 'max') await win().getByTestId(/^ws-max-/).click();
    assert.equal(await id('bim-view-schedule-viewer').getAttribute('aria-selected'), 'true');
    assert.equal(await id('ws-close-F12').count(), 0, 'the demo goes straight to F187');
    return { ribbonMs: Math.round(viewerStart - navigationStart), viewerMs: Math.round(canvasReady - viewerStart),
      maximizeMs: Math.round(performance.now() - canvasReady) };
  };
  const checkFrame = async (value, act) => {
    const schedule = await row(act);
    assert.equal(schedule.state, status(iso(value.date), schedule), schedule.name + ' at ' + value.date);
    assert.equal(value.states.split(',').length, elements);
    for (const [state, count] of Object.entries(value.counts)) {
      assert.equal(value.states.split(',').filter((item) => item === state).length, count, state + ' canvas vs legend');
    }
    return { ...value, schedule };
  };

  const playAndRestart = async (first) => {
    await scrub(first.max);
    await id('bim-an-play').click();
    assert.equal(await buttonState(), 'true');
    await waitDay(first.min);
    await page.waitForFunction((start) => Number(document.querySelector('[data-testid="bim-an"]').dataset.day) > start, first.min);
    await id('bim-an-play').click();
    assert.equal(await buttonState(), 'false');
    const paused = (await frame()).day;
    await page.waitForTimeout(1100);
    await waitDay(paused);
    await id('bim-an-fwd').click();
    assert.ok((await frame()).day > paused);
    await id('bim-an-back').click();
    await waitDay(paused);
    await id('bim-an-reset').click();
    await waitDay(first.min);
    return { paused, restartedAt: first.min };
  };
  const editAndCheckBoundary = async (first, phase) => {
    const original = await row(successor);
    const start = iso((await scrub(first.min)).date);
    const beforeDay = first.min + (Date.parse(original.start) - Date.parse(start)) / 86400000;
    assert.equal((await checkFrame(await scrub(beforeDay), successor)).schedule.state, 'In progress');

    await win().getByTestId(/^ws-close-/).click();
    const sheet = id('phone-sheet');
    const phone = await sheet.isVisible();
    if (phone) {
      await sheet.click();
    } else {
      await id('gt-row-' + edit).click();
      if (!await id('insp-panel').isVisible()) await page.keyboard.press('Alt+i');
    }
    const input = id('insp-dur');
    if (!await input.isVisible()) await id('insp-tab-props').click();
    await id('insp-panel').getByText(edit, { exact: true }).first().waitFor();
    await input.fill(String(Number(await input.inputValue()) + 100));
    await input.press('Enter');
    if (phone) await sheet.click();
    await open4d();

    const revised = await row(successor);
    assert.ok(revised.start > original.start, successor + ' starts later after schedule edit');
    const oldBoundary = await checkFrame(await scrub(beforeDay), successor);
    assert.equal(oldBoundary.schedule.state, 'Not started');
    await shot(phase);
    const newDay = beforeDay + (Date.parse(revised.start) - Date.parse(original.start)) / 86400000;
    const newBoundary = await checkFrame(await scrub(newDay), successor);
    assert.equal(newBoundary.schedule.state, 'In progress');
    return { edit, successor, original, revised, oldBoundary, newBoundary };
  };

  try {
    console.log('Opening ' + key);
    await page.goto(new URL('/#tab=projects', base).href, { waitUntil: 'domcontentloaded' });
    await id('home-shelf-demos').evaluate((button) => button.click());
    assert.equal(await id('home-shelf-demos').getAttribute('aria-selected'), 'true');
    const card = id('home-demos').getByRole('button', { name, exact: true });
    await card.scrollIntoViewIfNeeded();
    const start = performance.now();
    await card.evaluate((button) => button.click());
    const prompt = page.getByRole('button', { name: 'Just open', exact: true });
    await prompt.waitFor();
    const promptReady = performance.now();
    await prompt.evaluate(button => button.click());
    await page.waitForURL(url => new URLSearchParams(url.hash.slice(1)).get('p')?.startsWith('RB-'));
    const projectReady = performance.now();
    report.timing = { cloneMs: Math.round(promptReady - start), confirmMs: Math.round(projectReady - promptReady), ...await open4d() };
    report.shelfToCanvasMs = Math.round(performance.now() - start);
    console.log('Rendered ' + key + ' in ' + report.shelfToCanvasMs + ' ms');

    const first = await frame();
    assert.ok(first.tris >= 1000, key + ' IFC triangles');
    assert.equal(first.counts.unlinked, 0);
    assert.equal(first.counts.done + first.counts.progress + first.counts.notstarted, elements);
    report.linkedElements = elements;
    report.triangles = first.tris;

    await id('bim-view-3d-view').click();
    await id('bim-an-row-' + activity).click();
    const property = id('bim-props-body').getByText(component, { exact: false }).first();
    await property.waitFor();
    report.globalId = await id('bim-props-body').getByRole('row', { name: /^GlobalId\b/ }).locator('td').innerText();
    assert.match(report.globalId, /^[0-3][0-9A-Za-z_$]{21}$/);
    await id('bim-an-display').selectOption('Selection');
    assert.equal(await page.locator('[data-testid^="bim-an-row-"]').count(), 1);
    assert.ok(await id('bim-an-row-' + activity).isVisible());
    await shot('linked-component');
    await id('bim-an-display').selectOption('Tasks');

    const box = await id('bim-canvas').boundingBox();
    assert.ok(box?.width > 200 && box.height > 80, 'visible WebGL surface');
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const camera = async () => id('bim-3d').getAttribute('data-cam');
    const before = await camera();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 85, y - 28, { steps: 8 });
    await page.mouse.up();
    const waitForCamera = (last) => page.waitForFunction((old) =>
      document.querySelector('[data-testid="bim-3d"]')?.getAttribute('data-cam') !== old, last);
    await waitForCamera(before);
    const orbited = await camera();
    await page.mouse.wheel(0, -210);
    await waitForCamera(orbited);
    report.camera = { before, orbited, zoomed: await camera() };
    await id('bim-cmd-fit-to-bounds').click();
    await id('bim-view-schedule-viewer').click();

    const middle = Math.round((first.min + first.max) / 2);
    let previousImage;
    for (const [stage, day] of [['early', first.min], ['middle', middle], ['finish', first.max], ['scrub-back', middle]]) {
      report[stage] = await checkFrame(await scrub(day), activity);
      const image = await id('bim-canvas').screenshot();
      assert.ok(!previousImage || !image.equals(previousImage), stage + ' changes rendered canvas pixels');
      previousImage = image;
      if (stage !== 'scrub-back') await shot(stage);
    }
    assert.deepEqual(report['scrub-back'].counts, report.middle.counts);
    assert.equal(report.finish.counts.done, elements);
    assert.ok(report.early.counts.done < report.middle.counts.done + report.middle.counts.progress);
    assert.ok(report.middle.counts.done < elements);

    report.playback = await playAndRestart(first);
    report.reschedule = await editAndCheckBoundary(first, 'rescheduled');

    await page.setViewportSize({ width: 390, height: 844 });
    await id('phone-menu').waitFor();
    await id('bim-canvas').scrollIntoViewIfNeeded();
    const phoneCanvas = await id('bim-canvas').boundingBox();
    assert.ok(phoneCanvas?.width >= 300 && phoneCanvas.height >= 150, 'phone has a usable canvas');
    const phoneFirst = await frame();
    assert.ok(phoneFirst.tris >= 1000, 'phone renders linked IFC triangles');
    const phoneMiddle = Math.round((phoneFirst.min + phoneFirst.max) / 2);
    const phoneStages = [];
    for (const day of [phoneFirst.min, phoneMiddle, phoneFirst.max, phoneMiddle]) {
      phoneStages.push(await checkFrame(await scrub(day), activity));
    }
    assert.equal(phoneStages[2].counts.done, elements);
    assert.deepEqual(phoneStages[3].counts, phoneStages[1].counts);
    const phonePlayback = await playAndRestart(phoneFirst);
    await shot('phone');
    const phoneReschedule = await editAndCheckBoundary(phoneFirst, 'phone-rescheduled');
    report.phone = { canvasWidth: phoneCanvas.width, canvasHeight: phoneCanvas.height,
      playback: phonePlayback, stages: phoneStages, reschedule: phoneReschedule };
    assert.ok(await id('f187').evaluate(root => root.scrollWidth <= root.clientWidth + 1), 'no horizontal overflow in F187');
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    console.log(JSON.stringify({ ...report, outcome: 'passed' }));
  } catch (error) {
    report.failure = error.message;
    report.errors = errors;
    report.url = page.url();
    report.alerts = await page.getByRole('alert').allInnerTexts();
    report.lastScreen = (await page.locator('body').innerText()).slice(-2800);
    await shot('failure');
    console.error(JSON.stringify(report));
  } finally {
    await ctx.close();
  }
}

try {
  const selected = demos.filter(([key]) => !process.env.DEMO_KEY || key === process.env.DEMO_KEY);
  assert.ok(selected.length, 'Unknown DEMO_KEY');
  for (const demo of selected) await verifyDemo(demo);
} finally {
  await browser.close();
  if (evidence) await writeFile(join(evidence, stamp + '-' + (process.env.DEMO_KEY || 'pr3') + '-4d-results.json'), JSON.stringify(results, null, 2));
}
assert.deepEqual(results.filter((result) => result.failure).map((result) => result.key), [], 'All demos pass in Aside');
