import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const { outputFiles } = await build({
  stdin: { resolveDir: import.meta.dirname, contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import '../src/i18n/ws/register.ts';
    import '../src/dashboard/board.css';
    import Chart from '../src/dashboard/Chart.tsx';
    import { sampleResult } from '../src/dashboard/forms/sample.ts';
    import { engineApi } from '../src/engine/engineApi.js';
    import initWasm, * as wasm from '../src/engine/wasm/pkg/solvarium_wasm.js';
    const rustReady = initWasm({ module_or_path: '/engine.wasm' }).then(() => engineApi.load(wasm));
    import { tokensOf } from '../src/dashboard/styles.ts';
    const root = createRoot(document.getElementById('root'));
    window.draw = async ({fixture, width = 660, zoom = 1, name = 'classic', format = {}, form = fixture}) => {
      await rustReady;
      const look = { name, mode: name === 'classic' ? 'light' : 'dark', skin: 'sol' };
      window.marks = [];
      const desc = { form, title: fixture, options: { decimals: 1 }, format };
      const onMark = (mark, e) => window.marks.push([mark, e.shiftKey]);
      const out = sampleResult(fixture);
      if (fixture === 'stacked' && width === 480) out.series = Array.from({length:18}, (_, i) => ({...out.series[0], name: 'Crew ' + (i + 1)}));
      const style = { ...tokensOf(look), width, height: 260, display: 'flex', zoom };
      root.render(React.createElement('div', { className: 'dshb', style, 'data-dstyle': name },
        React.createElement(Chart, { key: fixture, desc, res: out, onMark,
          look: [name, 'sol', look.mode].join('/'), fmtT: t => 'Day ' + t })));
    };` },
  bundle: true, write: false, outfile: 'chart.js', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
});
const wasmBytes = readFileSync(new URL('../src/engine/wasm/pkg/solvarium_wasm_bg.wasm', import.meta.url));
const server = createServer((req, res) => {
  if (req.url === '/engine.wasm') {
    res.setHeader('Content-Type', 'application/wasm');
    res.end(wasmBytes);
    return;
  }
  const file = outputFiles.find(f => f.path.endsWith(req.url) && req.url !== '/');
  res.setHeader('Content-Type', file ? req.url.endsWith('.js') ? 'text/javascript' : 'text/css' : 'text/html; charset=utf-8');
  res.end(file?.contents ?? '<link rel="stylesheet" href="/chart.css"><div id="root"></div><script src="/chart.js"></script>');
});
let browser;
try {
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  browser = await chromium.launch();
  const page = await browser.newPage({ locale: 'en-GB' }), errors = [];
  page.setDefaultTimeout(4000);
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  const hit = page.locator('.dshb-hit'), tip = page.getByRole('tooltip'), guide = page.locator('.dshb-guide');
  const draw = async options => {
    await page.mouse.move(0, 0);
    await page.evaluate(o => window.draw(o), options);
    await page.locator(`svg[aria-label^="${options.fixture}:"] .dshb-hit`).waitFor();
  };
  const within = async () => {
    const p = await page.locator('[data-yc-plot] .dshb-plot').boundingBox(), t = await tip.boundingBox();
    assert.ok(t.x >= p.x && t.y >= p.y && t.x + t.width <= p.x + p.width && t.y + t.height <= p.y + p.height);
    assert.ok(await tip.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
  };
  const heading = () => tip.locator('b').innerText();
  const marks = () => page.evaluate(() => window.marks);
  await draw({ fixture: 'banana', zoom: 1.25 });
  const box = await hit.boundingBox();
  const move = x => page.mouse.move(box.x + box.width * x, box.y + box.height / 2);
  await move(.002); await within();
  assert.equal(await heading(), 'Day 0');
  assert.deepEqual(await tip.locator('em').allTextContents(), ['2', '0']);
  assert.equal(await guide.locator('circle').count(), 2);
  assert.deepEqual(await tip.locator('i').evaluateAll(xs => xs.map(x => getComputedStyle(x).backgroundColor)),
    await page.locator('.ln').evaluateAll(xs => xs.map(x => getComputedStyle(x).stroke)));
  await move(9.48 / 19); assert.equal(await heading(), 'Day 63');
  const line = await guide.locator('line').boundingBox();
  assert.ok(Math.abs(line.x - box.x - box.width / 2) < 1);
  await page.mouse.click(line.x, box.y + 45, { button: 'left' });
  assert.deepEqual(await marks(), [[{ t0: 63, t1: 70, text: 'Day 63' }, false]]);
  await move(.998); await within(); assert.equal(await heading(), 'Day 126');
  await page.keyboard.press('Escape'); await tip.waitFor({ state: 'detached' });
  assert.equal(await guide.count(), 0);
  await move(.5); await tip.waitFor(); await page.mouse.move(0, 0); await tip.waitFor({ state: 'detached' });
  console.log('PASS zoom, swatches, edge periods, exact crosshair, click, Escape and leave');
  await draw({ fixture: 'line', name: 'B1', width: 235, format: { axes: { y2: { number: 'pct', series: ['Planned BL1'] } } } });
  await hit.focus(); await within();
  assert.equal(await hit.getAttribute('aria-describedby'), await tip.getAttribute('id'));
  assert.equal(await heading(), 'Day 0');
  assert.deepEqual(await tip.locator('em').allTextContents(), ['2.0%', '2']);
  await page.keyboard.press('End'); await within(); assert.equal(await heading(), 'Day 126');
  await page.keyboard.press('ArrowLeft'); assert.equal(await heading(), 'Day 119');
  await page.keyboard.press('Shift+Enter');
  assert.deepEqual(await marks(), [[{ t0: 119, t1: 126, text: 'Day 119' }, true]]);
  await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); assert.equal(await heading(), 'Day 7');
  await page.keyboard.press('Tab'); await tip.waitFor({ state: 'detached' });
  console.log('PASS narrow dark B1 tile, dual axes, focus description, keyboard drill, blur');
  await draw({ fixture: 'scurve', form: 'line' }); await hit.focus();
  assert.equal(await tip.locator('em').last().innerText(), '—');
  assert.equal(await guide.locator('circle').count(), 2);
  await draw({ fixture: 'stacked', format: { rules: [{ when: 'below', at: 2, color: '#DC2626' }] } }); await hit.focus(); await within();
  assert.equal(await tip.locator('span').count(), 6);
  assert.equal(await tip.locator('i').first().evaluate(x => getComputedStyle(x).backgroundColor), 'rgb(220, 38, 38)');
  assert.deepEqual(await guide.locator('circle').evaluateAll(xs => xs.map(x => x.cy.baseVal.value)),
    await page.locator('.col').evaluateAll(xs => xs.slice(0, 6).map(x => x.y.baseVal.value)));
  await draw({ fixture: 'ranked', form: 'histogram' }); await hit.focus(); await page.keyboard.press('ArrowRight');
  assert.equal(await heading(), 'Groundworks & foundations'); await page.keyboard.press('Space');
  assert.deepEqual(await marks(), [[{ label: 'Groundworks & foundations' }, false]]);
  await draw({ fixture: 'stacked', width: 480 });
  await hit.locator('rect').hover(); await tip.waitFor();
  assert.ok((await page.locator('svg').getAttribute('aria-label')).includes('Crew 18'));
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => document.querySelector('[role=tooltip]').scrollTop > 0);
  await page.evaluate(() => { const input = document.createElement('input'); document.body.append(input); input.focus(); input.onkeydown = e => window.sawEscape = e.key === 'Escape' && !e.defaultPrevented; });
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => window.sawEscape), true);
  await draw({fixture:'probtrend',format:{axes:{y:{number:'pct'}}}}); await hit.focus(); await tip.waitFor();
  assert.match(await tip.locator('em').innerText(), /^[0-9.]+%$/);
  assert.ok(!(await page.locator('svg').textContent()).includes('%%'));
  assert.deepEqual(errors, []);
  console.log('PASS stacked endpoints, full category names and Space activation');
} finally {
  await browser?.close(); server.close();
}
