import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL('/demo', process.env.UI_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({executablePath:process.env.CHROME});
try {
  const page = await browser.newPage({locale:'en-US'});
  await page.route(url.href, route => route.fulfill({contentType:'text/html',body:'<body></body>'}));
  await page.goto(url.href);
  await page.evaluate(async () => {
    const { showOverlay } = await import('/src/workspace/logic/optOverlay.js');
    await showOverlay({
      unit: () => "days", conv: [{b: 10}], _opt: {iter: 1}, _optTarget: 20,
      state: {anim: {phase:'searching'}},
      completeSearch() { this.state.anim.phase = 'done'; }
    });
  });
  const overlay = page.getByTestId('opt-overlay');
  await overlay.waitFor({timeout:10000});
  assert.doesNotMatch(await overlay.innerHTML(), /ws\.pls\./);
  await overlay.getByRole('button',{name:'Cancel, keep the best so far'}).click({timeout:3000});
  await overlay.waitFor({state:'detached',timeout:3000});
  console.log('Search progress and Cancel translated on first render');
} finally { await browser.close(); }
