// UI smoke of the wave 3 additions of the F66 window through the workspace dev harness: clearing "% after mitigation" on a stored risk, the stop rule
// (QSR-002), the subject and metric selectors (QSR-003), removal influence with bars, the post column and a group row (QSR-006), the run comparison and
// the run record download (QSR-014). No client data.
// Usage: UI_URL=http://localhost:33193 node scripts/test-pl3-risk-ui.mjs      (npx vite --port 33193 first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33193';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + got : '')); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => '[data-testid="' + sel + '"]';
const text = async (sel) => (await pg.innerText(T(sel))).replace(/\s+/g, ' ').trim();
const tab = async (label) => { await pg.locator('.c4 [role="tab"], .c4 button').filter({ hasText: new RegExp('^' + label + '$') }).first().click(); await pg.waitForTimeout(250); };
const set = async (id, v) => { await pg.fill(T(id), String(v)); await pg.press(T(id), 'Enter'); };
// the setup is saved through the app state and the field follows a render later: wait for both before the next keystroke
const until = async (fn) => { const r = await pg.waitForFunction(fn, null, { timeout: 10000 }).then(() => true, () => false); await pg.waitForTimeout(300); return r; };
const f66 = () => pg.evaluate(() => window.__wsApp.project.ext.F66);
const idle = () => pg.waitForFunction(() => !document.querySelector('[data-testid="f66-progress"]') && !document.querySelector('[data-testid="f66-run"]').disabled, null, { timeout: 120000 });

try {
  await pg.goto(BASE + '/ws-harness.html?f=F66&props=' + encodeURIComponent(JSON.stringify({ tab: 'risks' })));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T('f66'), { timeout: 30000 });
  const acts = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return window.__wsApp.project.activities.filter(a => a.dur > 2 && c.TF[a.id] === 0).map(a => a.id); });
  for (const [id, type, act, post] of [['R1', 'Supply', acts[0], 5], ['R2', 'Supply', acts[1], null], ['R3', '', acts[acts.length - 1], null]]) {
    await set('f66-ev-id', id); await set('f66-ev-type', type); await set('f66-ev-acts', act); await set('f66-ev-prob', 60);
    if (post != null) await set('f66-ev-post', post);
    await pg.click(T('f66-ev-add'));
    await pg.waitForSelector(T('f66-ev-' + id));
  }

  console.log('"% after mitigation" on a stored risk');
  await set('f66-ev-post-R1', '');
  await until(() => window.__wsApp.project.ext.F66.events[0].postProb == null);
  ok((await f66()).events[0].postProb == null && (await pg.inputValue(T('f66-ev-post-R1'))) === '', 'emptying the field clears the value on the stored risk', JSON.stringify((await f66()).events[0]));
  await set('f66-ev-post-R1', 5);
  await until(() => window.__wsApp.project.ext.F66.events[0].postProb === 5);
  ok((await f66()).events[0].postProb === 5, 'and a new value is stored again');

  console.log('QSR-002 stop rule');
  await tab('Setup');
  await set('f66-iter', 20000);
  await pg.click(T('f66-stop'), { force: true });
  await pg.waitForSelector(T('f66-stop-tol'), { timeout: 10000 });
  await set('f66-stop-tol', 5);
  await until(() => window.__wsApp.project.ext.F66.stop.tolWd === 5 && window.__wsApp.project.ext.F66.iterations === 20000);
  ok((await f66()).stop.on === true && (await f66()).stop.tolWd === 5, 'the stop rule and its tolerance are kept with the setup', JSON.stringify((await f66()).stop));
  await pg.click(T('f66-run'));
  await pg.waitForSelector(T('f66-runstats'), { timeout: 120000 });
  await idle();
  const stats = await text('f66-runstats'), ran = +(/^([\d,]+) of 20,000/.exec(stats) || [0, '0'])[1].replace(/,/g, '');
  ok(/converged/.test(stats) && ran >= 3000 && ran < 20000 && / s · P80 ± /.test(stats), 'the run stops when P80 is stable and shows iterations, how it ended, runtime and precision', stats);

  console.log('QSR-003 subject and metric selectors');
  const subs = await pg.locator(T('f66-subject') + ' option').evaluateAll(os => os.map(o => [o.value, o.textContent]));
  const mets = await pg.locator(T('f66-metric') + ' option').evaluateAll(os => os.map(o => o.value));
  ok(subs.length >= 2 && /Whole project/.test(subs[0][1]) && mets.includes('finish'), 'subject = whole project or a milestone, metric = finish date (cost when loaded)', JSON.stringify([subs, mets]));
  const whole = await text('f66-p80'), other = subs.find(x => /runs again/.test(x[1])) || subs[subs.length - 1];
  await pg.selectOption(T('f66-subject'), other[0]);
  await pg.waitForTimeout(300);
  await idle();
  ok((await pg.inputValue(T('f66-subject'))) === other[0] && / wd$/.test(await text('f66-p80')) && (await text('f66-p80')) !== whole, 'choosing a milestone shows its own P-values (running again when it was not tracked)', whole + ' / ' + await text('f66-p80'));
  await pg.selectOption(T('f66-subject'), subs[0][0]);
  await idle();

  console.log('QSR-006 removal influence');
  await pg.click(T('f66-removal-run'));
  await pg.waitForSelector(T('f66-removal-prog'), { timeout: 30000 });
  const prog = await text('f66-removal-prog');
  await pg.waitForSelector(T('f66-rm-ALL'), { timeout: 120000 });
  await pg.waitForSelector(T('f66-removal-prog'), { state: 'detached', timeout: 120000 });
  ok(/\d+ of \d+/.test(prog), 'the rows stream in with a count while they run', prog);
  ok(await pg.locator('[data-testid^="f66-rm-bar-"]').count() >= 4 && await pg.locator(T('f66-rm-post-R1')).count() === 1 && /wd|^-|0/.test(await text('f66-rm-post-R1')), 'each risk and All Threats has a bar; the post-mitigation column is filled', await text('f66-removal'));
  await pg.check(T('f66-group-type'), { force: true });
  ok(await pg.locator(T('f66-grp-Supply')).count() === 1 && await pg.locator(T('f66-rm-bar-G:Supply')).count() === 1, 'by type: the group of two Supply risks has its own removal value', await text('f66-grp-Supply'));

  console.log('QSR-014 run records');
  await pg.click(T('f66-run'));
  await pg.waitForTimeout(300);
  await idle();
  await tab('Risk analysis views');
  const n = (await f66()).runs.length;
  ok(n >= 2 && (await f66()).runs.every(r => r.inputs && r.inputs.hash && r.at) && /Latest run against the previous one: P50 .* wd · P80 .* wd/.test(await text('f66-run-cmp')), 'every run is kept with its inputs snapshot; the latest is compared with the previous one', n + ' · ' + await text('f66-run-cmp'));
  const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 15000 }), pg.click(T('f66-run-json-0'))]);
  ok(/^mc-run-.*\.json$/.test(dl.suggestedFilename()), 'a run record downloads as JSON', dl.suggestedFilename());

  console.log('ALR-015 custom constraint on the alerts window');
  await pg.goto(BASE + '/ws-harness.html?f=F76&props=' + encodeURIComponent(JSON.stringify({ tab: 'rules' })));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T('f76-cons'), { timeout: 30000 });
  const last = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return c.order[c.order.length - 1]; });
  ok(await pg.isDisabled(T('f76-cons-add')), 'Add waits for an activity');
  await pg.selectOption(T('f76-cons-act'), last);
  await set('f76-cons-day', 1);
  await pg.click(T('f76-cons-add'));
  await pg.waitForSelector(T('f76-cons-0'), { timeout: 10000 });
  await pg.waitForSelector(T('f76-finding-custom_constraint'), { timeout: 10000 });
  ok(new RegExp(last + ' · finish by · day 1').test(await text('f76-cons-0')) && /Constraint broken/.test(await text('f76-finding-custom_constraint')) && /limit day 1, over by \d+ d/.test(await text('f76-finding-custom_constraint')),
    'a constraint is added and its finding shows on the Rules tab', await text('f76-finding-custom_constraint'));
  await pg.click(T('f76-cons-del-0'));
  await pg.waitForSelector(T('f76-cons-0'), { state: 'detached', timeout: 10000 });
  ok(await pg.locator(T('f76-finding-custom_constraint')).count() === 0, 'removing the constraint removes the finding');
  ok(errors.length === 0, 'no page error', errors.join(' | '));
} catch (e) { ok(false, 'script error', String(e && e.message).slice(0, 400)); } finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
