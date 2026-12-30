import { chromium } from 'playwright';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = 'https://solvarium.tail314bf8.ts.net';
const hash = data => createHash('sha256').update(data).digest('hex');
const b = await chromium.launch({ executablePath: homedir() + '/Applications/Aside.app/Contents/MacOS/Aside' });
try {
  const c = await b.newContext({ viewport: {width:1440,height:900}, serviceWorkers:'block' });
  await c.route('**/*', route => ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
  const p = await c.newPage();
  const version = async () => (await (await c.request.get(base + '/healthz')).json()).commit;
  const commit = await version();
  console.log('desk',commit);
  const wasm = [];
  p.on('response', res => {
    if (res.url().includes('.wasm')) wasm.push(res.url());
  });
  await p.goto(base + '/demo#p=DEMO-RIV&tab=gantt');
  const id = key => p.getByTestId(key);
  await id('gt-row-A2').waitFor();
  for (const key of ['planner-welcome-dismiss','planner-checklist-min']) if(await id(key).isVisible()) await id(key).click();
  const local = hash(await readFile('src/engine/wasm/pkg/solvarium_wasm_bg.wasm'));
  const assets = await Promise.all([...new Set(wasm)].map(async url => [new URL(url).pathname, hash(await (await c.request.get(url)).body())]));
  console.log('WASM',assets,local);
  assert.ok(assets.some(([,digest]) => digest === local), 'desk WASM matches test package');
  assert.match(await id('gt-row-A2').innerText(), /Mobilise/);
  console.log(await id('gt-row-A2').innerText(), await id('gt-bar-A2').getAttribute('aria-label'));
  if(process.env.SHOT_DIR) await p.screenshot({path:process.env.SHOT_DIR+'/desk.png'});
  const bar = id('gt-bar-A2');
  const width = (await bar.boundingBox()).width;
  await id('gt-row-A2').getByText('5wd',{exact:true}).dblclick();
  await id('f01-dur').fill('8');
  await id('f01-ok').click();
  await id('gt-row-A2').getByText('8wd',{exact:true}).waitFor();
  await p.waitForFunction(w => document.querySelector(`[data-testid="gt-bar-A2"]`)?.getBoundingClientRect().width > w, width);
  assert.ok((await bar.boundingBox()).width > width);
  console.log('edited', await bar.getAttribute('aria-label'));
  await p.keyboard.press('Control+z');
  await id('gt-row-A2').getByText('5wd',{exact:true}).waitFor();
  await p.waitForFunction(w => document.querySelector('[data-testid="gt-bar-A2"]')?.getBoundingClientRect().width === w, width);
  assert.equal((await bar.boundingBox()).width,width);
  console.log('undo', await bar.getAttribute('aria-label'));
  assert.equal(await version(),commit);
} finally { await b.close(); }
