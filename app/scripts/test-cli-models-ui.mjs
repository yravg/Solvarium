// The Home model chooser in the browser: pick a provider's and a CLI's model, the header chip follows, a refused save is shown,
// at 1440x900, 390x844 and 344x882 with 0 page errors and no sideways scroll. The model setup and CLI routes are answered here, so nothing is written.
// Needs a dev server on UI_URL (default http://127.0.0.1:33033). Run from app/: node scripts/test-cli-models-ui.mjs
import { chromium } from 'playwright';
import { applyPatch, publicSetup, loadSetup } from '../modelsetup.mjs';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const json = (r, status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const b = await chromium.launch();

for (const [W, H] of [[1440, 900], [390, 844], [344, 882]]) {
  console.log(`-- ${W} x ${H}`);
  let cfg = applyPatch(loadSetup('/nonexistent/model-setup.json'), { on: true, providerId: 'openai', provider: { id: 'openai', apiKey: 'test-key', model: 'gpt-old' } });
  cfg = applyPatch(cfg, { provider: { id: 'openai', connected: true, models: ['gpt-old', 'gpt-new'] } });
  let refuse = false;
  const puts = [];
  const ctx = await b.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  await ctx.route(/\/api\/ai\/setup/, r => json(r, 404, { error: 'not found' }));
  await ctx.route(/\/api\/model-setup(\?.*)?$/, r => {
    if (r.request().method() !== 'PUT') return json(r, 200, publicSetup(cfg));
    const body = r.request().postDataJSON(); puts.push(body);
    if (refuse) return json(r, 400, { error: 'refused for the test' });
    cfg = applyPatch(cfg, body); return json(r, 200, publicSetup(cfg));
  });
  let picked = '';
  const cliPuts = [];
  await ctx.route(/\/api\/agents\/cli(\/.*)?$/, r => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/api/agents/cli/models' && r.request().method() === 'PUT') { const body = r.request().postDataJSON(); cliPuts.push(body); picked = body.model; return json(r, 200, { cli: body.cli, picked }); }
    if (p === '/api/agents/cli/models') return json(r, 200, { clis: [{ id: 'claude', provider: 'claude-login', source: 'curated', models: ['sonnet', 'opus'], picked }] });
    if (p === '/api/agents/cli/sessions') return json(r, 200, { sessions: [] });
    if (p === '/api/agents/cli') return json(r, 200, { clis: [{ id: 'claude', name: 'Claude Code', installed: true, version: '1.0' }] });
    return json(r, 200, {});
  });
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(BASE + '/#tab=home');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready && window.__wsApp.state.agent.model, null, { timeout: 40000 }).catch(() => {});
  const chip = pg.locator('[data-testid=home-cmp-model]').first();
  await chip.waitFor({ timeout: 20000 });
  ok(await chip.evaluate(e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), 'a tap at the centre of the model chip reaches the chip');
  ok(await pg.evaluate(() => { const f = document.querySelector('.home-cmp-f'); const q = [...f.children].map(c => c.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 1);
    const kids = [...f.querySelectorAll('button')].map(c => c.getBoundingClientRect()).filter(r => r.width > 0), box = f.getBoundingClientRect();
    return q.length > 0 && kids.every((a, i) => a.left >= box.left - 1 && a.right <= box.right + 1 && !kids.slice(i + 1).some(c => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1)); }), 'no composer button overlaps another or leaves the row');
  const wide = (await chip.boundingBox()).width;
  ok(wide >= 44, `the model chip is at least 44 px wide (${Math.round(wide)})`);
  const top = async () => Math.round((await chip.boundingBox()).y);
  const openPicker = async () => {
    await chip.evaluate(e => e.scrollIntoView({ block: 'center' }));
    const before = await top();
    await chip.click();
    await pg.waitForTimeout(150);
    ok(Math.abs((await top()) - before) <= 1, 'opening the picker does not scroll the page');
  };
  const geo = () => pg.evaluate(() => {
    const pk = document.querySelector('[data-testid=hc-picker]').getBoundingClientRect();
    const rows = [...document.querySelectorAll('.hc-mx-r, .hc-mch-o')].map(e => e.getBoundingClientRect());
    const overlap = rows.some((a, i) => rows.slice(i + 1).some(c => a.top < c.bottom - 1 && c.top < a.bottom - 1 && a.left < c.right - 1 && c.left < a.right - 1));
    return { inside: pk.left >= 0 && pk.right <= innerWidth + 1, overlap, sw: document.documentElement.scrollWidth, iw: innerWidth };
  });
  const fits = async (what) => { const g = await geo(); ok(g.inside && !g.overlap && g.sw <= g.iw + 2, `${what}: inside the page, no overlap, scrollWidth ${g.sw} <= ${g.iw} + 2`); };

  await openPicker();
  await pg.locator('[data-testid=hc-pk-models]').waitFor({ timeout: 10000 });
  ok(await pg.locator('[data-testid=hc-mx-cur-openai]').innerText() === 'gpt-old', 'the provider row shows its saved model');
  ok(await pg.locator('[data-testid=hc-mx-cur-cli-claude]').count() === 1, 'the installed CLI engine has a row');
  await fits('model rows');
  await pg.locator('[data-testid=hc-mx-open-openai]').click();
  ok(await pg.locator('[data-testid=hc-mch-item]').count() === 2, 'the chooser lists the provider models');
  await fits('chooser');
  await pg.keyboard.press('Escape');
  ok(await pg.locator('[data-testid=hc-picker]').count() === 1 && await pg.locator('[data-testid=hc-mch]').count() === 0, 'Escape goes back to the rows, the picker stays');
  ok(await pg.evaluate(() => document.activeElement.dataset.testid) === 'hc-mx-open-openai', 'focus returns to the Model button');
  await pg.locator('[data-testid=hc-mx-open-openai]').click();
  await pg.locator('[data-testid=hc-mch-search]').fill('new');
  await pg.keyboard.press('Enter');
  await pg.locator('[data-testid=hc-picker]').waitFor({ state: 'detached', timeout: 10000 });
  ok(puts.at(-1).provider.id === 'openai' && puts.at(-1).provider.model === 'gpt-new' && puts.at(-1).providerId === 'openai', 'the pick is saved and that provider answers chat');
  const readout = pg.locator('[data-testid=model-readout]').first();
  if (await readout.count()) ok((await readout.getAttribute('title')).includes('gpt-new'), 'the header chip shows the new model');
  else ok(await pg.evaluate(() => window.__wsApp.state.agent.model.providers.openai.model) === 'gpt-new', 'no header chip at this width: the app state holds the new model');
  ok((await chip.innerText()).includes('gpt-new'), 'the composer chip shows the new model');

  await openPicker();
  await pg.locator('[data-testid=hc-mx-open-cli-claude]').click();
  await pg.locator('[data-testid=hc-mch-item][data-model=opus]').click();
  await pg.locator('[data-testid=hc-picker]').waitFor({ state: 'detached', timeout: 10000 });
  ok(puts.at(-1).provider.id === 'claude-login' && puts.at(-1).provider.model === 'opus', 'the CLI engine model is saved');
  ok(cfg.providers['claude-login'].model === 'opus' && cfg.providerId === 'openai', 'a CLI that is not signed in keeps its model without taking over chat');

  ok(cliPuts.at(-1).cli === 'claude' && cliPuts.at(-1).model === 'opus', 'the pick is also stored for the CLI Terminal');
  await openPicker();
  await pg.locator('[data-testid=hc-mx-open-cli-claude]').click();
  await pg.locator('[data-testid=hc-mch-default]').click();
  await pg.locator('[data-testid=hc-picker]').waitFor({ state: 'detached', timeout: 10000 });
  ok(cliPuts.at(-1).model === '', 'the terminal can go back to the CLI default');

  refuse = true;
  await openPicker();
  await pg.locator('[data-testid=hc-mx-open-openai]').click();
  await pg.locator('[data-testid=hc-mch-search]').fill('typed/model-x');
  await pg.locator('[data-testid=hc-mch-custom]').click();
  await pg.locator('[data-testid=hc-mch-error]').waitFor({ timeout: 10000 }).catch(() => {});
  ok((await pg.locator('[data-testid=hc-mch-error]').innerText().catch(() => '')).includes('refused for the test'), 'a refused save is shown and the chooser stays open');
  ok(errs.length === 0, '0 page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
await b.close();
console.log(`${n - bad}/${n} ok`);
process.exit(bad ? 1 : 0);
