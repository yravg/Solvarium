// UI smoke of the settings / i18n / a11y boards A-01 .. A-05 in the workspace dev harness (dev server, UI_URL). Synthetic data only: the harness demo project.
//   ONLY=A01,A02 runs some sections.
// Usage: npx vite --port 33711 & UI_URL=http://localhost:33711 node scripts/test-uia-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const run = (id) => !process.env.ONLY || process.env.ONLY.split(',').includes(id);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']'));

const browser = await chromium.launch();
const errors = [];
async function page(init) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  if (init) await ctx.addInitScript(init);
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const sel = (id) => '[data-testid="' + id + '"]';
const text = async (pg, id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
const has = async (pg, id) => (await pg.locator(sel(id)).count()) > 0;
const click = async (pg, id) => { await pg.locator(sel(id)).first().click(); await pg.waitForTimeout(300); };
const open = async (pg, fid) => { await pg.goto(BASE + '/ws-harness.html?f=' + fid); await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 }); await pg.waitForTimeout(300); };
const pref = (pg, fid, k) => pg.evaluate(([f, kk]) => { const v = localStorage.getItem('airl.ws.' + f + '.' + kk); return v == null ? null : JSON.parse(v); }, [fid, k]);
const css = (pg) => pg.evaluate(() => { const e = document.getElementById('airl-ws-appearance'); return e ? e.textContent : ''; });
const rootFilter = (pg) => pg.evaluate(() => getComputedStyle(document.documentElement).filter);
const token = (pg, k) => pg.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), k);

// ---------------------------------------------------------------- A-01
console.log('A-01 Contrast default and colour themes (F56)');
if (run('A01')) {
  let pg = await page();
  await open(pg, 'F56');
  ok(await has(pg, 'f56-cd') && await has(pg, 'f56-ide'), 'the contrast default and the colour themes sections are on the F56 window');
  ok(await has(pg, 'f56-cd-notice'), 'first run: the one-time notice says text colours were darkened');
  eq(await token(pg, '--muted'), '#746D54', 'the page ships the AA muted token');
  ok(/4\.55/.test(await text(pg, 'f56-cd-after')) && /3\.39/.test(await text(pg, 'f56-cd-before')), 'before / after boxes show the numbers of the mock (3.39 fails, 4.55 passes)');
  await click(pg, 'f56-cd-notice-ok');
  ok(!(await has(pg, 'f56-cd-notice')) && await pref(pg, 'F56', 'aaNotice') === true, 'OK dismisses the notice and remembers it');
  await click(pg, 'f56-cdm-original');
  ok(await pref(pg, 'F56', 'contrast') === 'original' && /--muted: #8A8264 !important/i.test(await css(pg)), 'Original palette: stored, the muted token is overridden');
  eq((await token(pg, '--muted')).toUpperCase(), '#8A8264', 'the page token really changed');
  await click(pg, 'f56-cdm-system');
  ok(await pref(pg, 'F56', 'contrast') === 'system' && /prefers-contrast: more/.test(await css(pg)), 'System: the original palette only while the OS does not ask for more contrast');
  await click(pg, 'f56-cdm-aa');
  ok(await pref(pg, 'F56', 'contrast') === 'aa' && (await css(pg)) === '', 'AA again: no css left, the stylesheet carries it');

  // the picker: sixteen cards, all AA, each applies
  const cards = pg.locator('[data-testid^="f56-ide-"][data-theme-id]');
  eq(await cards.count(), 16, 'the picker lists sixteen themes');
  ok(/16 of 16/i.test(await text(pg, 'f56-ide-count')), 'the header says 16 of 16 pass AA');
  ok(await pg.locator('[role="radiogroup"] [role="radio"]').count() >= 16, 'the cards are one radio group with names');
  await click(pg, 'f56-ide-monokai');
  ok(await pref(pg, 'F56', 'theme') === 'monokai' && /invert\(1\) hue-rotate\(180deg\)/.test(await rootFilter(pg)), 'Monokai: stored, the dark filter is applied');
  ok(await pg.locator(sel('f56-ide-monokai')).getAttribute('aria-checked') === 'true', 'the card is checked');
  ok(/pass|✓/.test(await text(pg, 'f56-ide-table')) && await has(pg, 'f56-ide-row-body'), 'the audit table of the chosen theme lists its pairs');
  await click(pg, 'f56-ide-hc-light');
  ok(await pref(pg, 'F56', 'theme') === 'hc-light' && (await rootFilter(pg)) === 'none', 'High Contrast Light: no page filter');
  ok(await has(pg, 'f56-ide-row-border'), 'a high-contrast theme also audits the border');
  await click(pg, 'f56-ide-ide-light');
  ok(/--panel: #FFFFFF/i.test(await css(pg)), 'IDE Light: its tokens are on the page');
  // every theme applies, with no page error
  for (const id of ['ide-dark', 'ide-night', 'abyss', 'kimbie-dark', 'monokai-dimmed', 'quiet-light', 'red', 'solarized-dark', 'solarized-light', 'tomorrow-night-blue', 'dark-modern', 'light-modern', 'hc-dark']) {
    await click(pg, 'f56-ide-' + id);
    if (await pref(pg, 'F56', 'theme') !== id || (await css(pg)).length < 100) ok(false, id + ' did not apply');
  }
  ok(true, 'the other thirteen themes each apply');
  await pg.close();

  // cold start: the saved named theme is on in the real app
  pg = await page(() => { try { localStorage.setItem('airl.ws.F56.theme', JSON.stringify('solarized-dark')); localStorage.setItem('airl.ws.F56.aaNotice', 'true'); } catch { /* none */ } });
  await pg.goto(BASE + '/');
  await pg.waitForTimeout(2500);
  ok(/invert\(1\) hue-rotate\(180deg\)/.test(await rootFilter(pg)), 'cold start: the saved Solarized Dark is applied before any window opens');
  await pg.close();
}

console.log(errors.length ? 'page errors:\n  ' + errors.join('\n  ') : 'no page errors');
if (errors.length) fails++;
await browser.close();
console.log('\ntest-uia-ui: ' + fails + ' failed');
process.exit(fails ? 1 : 0);
