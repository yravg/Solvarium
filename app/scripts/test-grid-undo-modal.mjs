import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const bundle = await build({
  entryPoints: ['bombadil/grid.ts'], bundle: true, write: false, globalName: 'gridProbe', format: 'iife',
  plugins: [{ name: 'local-actions', setup(api) {
    api.onResolve({filter: /^@antithesishq\/bombadil\/browser$/}, () => ({path:'actions', namespace:'local'}));
    api.onLoad({filter: /.*/, namespace:'local'}, () => ({contents:'export const registerCustomAction = (_, action) => action;'}));
  }}],
});
const vite = await createServer({server:{ host:'127.0.0.1', port:38534, strictPort:true, proxy:{'/api':'http://127.0.0.1:1'} }, logLevel:'silent'});
await vite.listen();
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(vite.resolvedUrls.local[0] + 'demo#tab=data');
  await page.getByTestId('planner-welcome-dismiss').click();
  const cell = page.locator('input[data-testid^="dur-"]').first();
  await cell.fill('4'); await cell.blur(); await page.getByTestId('data-apply').click();
  await page.waitForFunction(() => window.__wsApp.project.activities[0].dur === 4);
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  await page.evaluate(() => window.gridProbe.run.pasteGrid(document, window, '1'));
  await page.getByTestId('hdr-mode').click();
  await page.keyboard.press('Tab');
  const result = await page.evaluate(async () => {
    const app = window.__wsApp, original = app.project, actions = window.gridProbe.run;
    let applies = 0;
    document.querySelector('[data-testid=data-apply]').addEventListener('click', () => applies++);
    await actions.pressUndo(document, window);
    await actions.pasteGrid(document, window, '9');
    return [applies, app.project === original, !!document.activeElement.closest('[data-testid=mode-pop]')];
  });
  assert.deepEqual(result, [0, true, true], 'no background Apply, no history change, focus remains in the mode dialog');
  assert.equal(await cell.inputValue(), '1');
  await page.keyboard.press('Escape'); await page.getByTestId('mode-pop').waitFor({state:'detached'});
  await page.evaluate(() => window.gridProbe.run.pressUndo(document, window));
  assert.equal(await page.evaluate(() => window.__undoCheck), true, 'the new duration lands and Undo restores every row');
  assert.equal(await cell.inputValue(), '4');
  console.log('PASS mode dialog leaves draft untouched; edit 4 to 5 then Undo restores 4');
} finally { await browser?.close(); await vite.close(); }
