// Browser smoke for the nine-group navigation (PRD nav-merge, rows NAV-001 .. NAV-008), written against the signed-off spec
// docs/plans/nav-merge/ia.json and docs/plans/nav-merge-blueprint.md "Stage 1". It FAILS on today's 14-group header on purpose.
// Contract: reads UI_URL (default http://localhost:33033/), opens one clean browser profile per width (1440, 1360), prints one
// PASS / FAIL / SKIP line per check with what was seen, then a summary. Exit code 1 on any FAIL. A SKIP is never counted as a pass
// (the summary lists it apart) and the suite uses none unless a precondition outside the app is missing.
// Server convention (as test-ws-w2-ui / test-fuse-ribbon-ui): a dev server started with SOLV_API_URL pointing nowhere, so no sign-in page:
//   SOLV_API_URL=http://127.0.0.1:9 npx vite --port <free port> ; UI_URL=http://localhost:<port>/ node scripts/test-nav-ia-ui.mjs
// Playwright comes from app/node_modules. The group of a screen is derived from the page (the selected header group button and the URL hash),
// never from the app's own tables; the expected tables below are the spec (ia.json), copied here on purpose.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seedReturningPlanner } from './lib/returning-planner.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033/';
const IA = JSON.parse(readFileSync(fileURLToPath(new URL('../../docs/plans/nav-merge/ia.json', import.meta.url)), 'utf8'));
const SIGNED = IA.groups.map(g => g.id); // ia.json stays the 14 Nov nine-group sign-off
const GROUPS = [...SIGNED.slice(0, SIGNED.indexOf('learn')), 'teams', 'learn']; // ADR 0010 inserts Teams before Learn
const REMOVED = ['mode', 'fuse', 'resources', 'risk', 'model', 'new'];
// the URL names a screen as its label does (state/viewUrl.js HASH_NAME); per group, every #tab= value that belongs to it (internal key, label name, spec key)
const HASH_OF = {
  home: ['home'],
  plan: ['projects', 'dashboard', 'dash', 'data', 'contract', 'portfolio'],
  schedule: ['gantt', 'solvacost', 'timecost', 'generate', 'simulate', 'sim'],
  analyse: ['solvahealth', 'assurance', 'health', 'logic', 'solvaforensic', 'forensics', 'delay', 'compare', 'solvadrag', 'drag', 'solvarisk', 'risk', 'validation', 'valid', 'parity', 'planlab'],
  report: ['reports'],
  assist: ['agent', 'models'],
  addins: ['addins'],
  community: ['community'],
  teams: ['teamchat'],
  learn: ['featuremap', 'tutorials', 'how-it-works', 'how', 'new', 'whatsnew'],
};
// every old route and the screen that must still open (any hash that names a screen of that group is fine, a 404 or a blank is not)
const OLD_ROUTES = ['solvarisk', 'solvacost', 'validation', 'solvahealth', 'solvaforensic', 'simulate', 'planlab'];
// the old "G then letter" table (logic/headerNav.js GO_KEYS before the merge), tab -> letter; the merged app may only add to it
const GO_KEYS = { home: 'O', dash: 'D', gantt: 'G', data: 'T', agent: 'A', models: 'M', timecost: 'C', assurance: 'U', risk: 'R', forensics: 'F', reports: 'P', planlab: 'B', sim: 'I', how: 'H', drag: 'L', valid: 'V', addins: 'E', community: 'K', contract: 'N', tutorials: 'W' };
const HASH_NAME = { dash: 'dashboard', valid: 'validation', sim: 'simulate', how: 'how-it-works', drag: 'solvadrag', assurance: 'solvahealth', forensics: 'solvaforensic', risk: 'solvarisk', timecost: 'solvacost' };
const MODES = ['solvarium', 'p6', 'spider'];

const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0, skip = 0;
const line = (kind, name, seen) => { console.log(`${kind} ${name}${seen ? ' - ' + seen : ''}`); if (kind === 'PASS') pass++; else if (kind === 'FAIL') fail++; else skip++; };
const check = (cond, name, seen) => line(cond ? 'PASS' : 'FAIL', name, seen);

const hashTab = (pg) => pg.evaluate(() => { const m = /[#&]tab=([^&]*)/.exec(location.hash); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; });
const groupButtons = (pg) => pg.$$eval('[data-testid^="hdr-group-"]', bs => bs.filter(b => !b.classList.contains('ctx')).map(b => ({ id: b.dataset.testid.slice(10), on: b.getAttribute('aria-selected') === 'true', box: (() => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; })() })));
const activeGroups = async (pg) => (await groupButtons(pg)).filter(b => b.on).map(b => b.id);
// the main area: the screen's own box under the header, ribbon and KPI strip; "has content" = visible text or a canvas / svg / table / input inside it
const mainState = (pg) => pg.evaluate(() => {
  const loading = !!document.querySelector('[data-testid="tab-loading"]');
  const box = [...document.querySelectorAll('div')].find(d => d.style && d.style.position === 'relative' && /min-height:\s*0/.test(d.getAttribute('style') || '') && d.getBoundingClientRect().height > 150 && d.querySelector('[data-testid="ribbon"]') === null);
  if (!box) return { found: false, loading, text: 0, parts: 0, notFound: false };
  const text = (box.innerText || '').replace(/\s+/g, ' ').trim().length;
  return { found: true, loading, text, parts: box.querySelectorAll('canvas, svg, table, input, textarea, button').length, notFound: !!document.querySelector('[data-testid="screen-404"]'), h: Math.round(box.getBoundingClientRect().height) };
});
const hasContent = (s) => s.found && !s.notFound && (s.text > 20 || s.parts > 2);
// a screen is lazy: poll up to 6 s for content, return the last state (an empty one after 6 s is a real blank)
async function waitMain(pg) { let s = await mainState(pg); for (let i = 0; i < 12 && !hasContent(s); i++) { await pg.waitForTimeout(500); s = await mainState(pg); } return s; }
const settle = async (pg, ms = 500) => { await pg.waitForTimeout(ms); await pg.waitForFunction(() => !document.querySelector('[data-testid="tab-loading"]'), null, { timeout: 15000 }).catch(() => {}); };
const projectName = (pg) => pg.locator(T('switcher-name')).first().innerText({ timeout: 3000 }).then(s => s.replace(/\s+/g, ' ').trim()).catch(() => '(no project name)');

// a fresh page that records console errors and failed requests from first load to the end of its width
async function open(browser, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  await seedReturningPlanner(ctx);
  const pg = await ctx.newPage();
  pg._bad = [];
  // the dev server runs with SOLV_API_URL pointing nowhere (no sign-in page), so every /api/ call answers 502 by design; those lines are the
  // absent backend, not the navigation. Any other URL (and any page error) still counts.
  const backend = (u) => /\/api\//.test(u);
  pg.on('console', m => { if (m.type() === 'error' && !backend((m.location() || {}).url || '')) pg._bad.push('console.error: ' + m.text().slice(0, 160)); });
  pg.on('pageerror', e => pg._bad.push('pageerror: ' + String(e.message).slice(0, 160)));
  pg.on('requestfailed', r => { if (!backend(r.url())) pg._bad.push('requestfailed: ' + r.method() + ' ' + r.url().slice(0, 120) + ' ' + (r.failure() || {}).errorText); });
  pg.on('response', r => { if (r.status() >= 400 && !backend(r.url())) pg._bad.push('http ' + r.status() + ': ' + r.url().slice(0, 120)); });
  await pg.goto(BASE);
  await pg.waitForSelector('[data-testid="ribbon"], [data-testid^="hdr-group-"]', { timeout: 30000 });
  // the first-run checklist floats over the corner; dismiss it as a user would
  const skipBtn = pg.locator('button:text-is("Skip onboarding")');
  if (await skipBtn.count()) await skipBtn.first().click().catch(() => {});
  await settle(pg, 600);
  return { ctx, pg };
}

// switch the app type. The new navigation does it from the top-bar switch (hdr-mode > mode-<id>); today's app has the Mode group instead and,
// inside a P6 / Spider bar, the bar's own Solvarium menu as the way back, so the legacy paths keep the later checks (name, hash, blank)
// meaningful there. The return says which path ran.
async function switchMode(pg, id) {
  if (await pg.locator(T('hdr-mode')).count()) {
    await pg.click(T('hdr-mode')); await pg.waitForSelector(T('mode-' + id), { timeout: 4000 }).catch(() => {});
    if (await pg.locator(T('mode-' + id)).count()) { await pg.click(T('mode-' + id)); await pg.keyboard.press('Escape').catch(() => {}); await settle(pg, 700); return 'hdr-mode'; }
  }
  let via = '';
  if (!(await pg.locator(T('hdr-group-mode')).count())) { // inside a P6 / Spider bar: leave it through its own Solvarium menu (today it lands on the Mode screen)
    for (const [btn, item] of [['p6-menu-btn-solvarium', 'p6-solv-mode'], ['sp-menu-btn-solvarium', 'bar-item-sp-mode']]) {
      if (!(await pg.locator(T(btn)).count())) continue;
      await pg.click(T(btn)); await pg.waitForSelector(T(item), { timeout: 4000 }).catch(() => {});
      if (await pg.locator(T(item)).count()) { await pg.click(T(item)); await settle(pg, 700); via = 'legacy ' + btn; }
      break;
    }
    if (id === 'solvarium') return via || 'none';
  }
  if (await pg.locator(T('hdr-group-mode')).count()) {
    await pg.click(T('hdr-group-mode')); await pg.waitForSelector(T('mode-' + id), { timeout: 4000 }).catch(() => {});
    if (await pg.locator(T('mode-' + id)).count()) { await pg.click(T('mode-' + id)); await settle(pg, 700); return (via ? via + ' + ' : '') + 'legacy hdr-group-mode'; }
  }
  return via || 'none';
}

async function suite(browser, width) {
  const W = width + 'px';
  const { ctx, pg } = await open(browser, width);

  // 1. exactly ten header groups, Teams after Community, no More menu (both widths are at or above 1360 px, ADR 0010)
  const gb = await groupButtons(pg), ids = gb.map(b => b.id);
  check(ids.length === GROUPS.length && ids.every((x, i) => x === GROUPS[i]), `${W} header: exactly ten group buttons, Teams after Community`, `saw ${ids.length}: ${ids.join(' ')}`);
  const more = await pg.locator(T('hdr-more')).count();
  check(more === 0, `${W} header: no More menu`, more ? 'hdr-more exists' : 'none');
  const past = gb.filter(b => b.box[1] > width);
  check(gb.length > 0 && past.length === 0, `${W} header: every group button sits inside the window`, past.length ? 'past the edge: ' + past.map(b => b.id).join(' ') : 'all inside');

  // 2. the merged group buttons are gone
  for (const g of REMOVED) { const n = await pg.locator(T('hdr-group-' + g)).count(); check(n === 0, `${W} header: no hdr-group-${g}`, n ? 'exists' : 'absent'); }

  // 3. each group lands on a screen of that group
  for (const g of GROUPS) {
    const b = pg.locator(T('hdr-group-' + g));
    if (!(await b.count())) { check(false, `${W} click ${g}: lands on a ${g} screen`, 'no hdr-group-' + g + ' button'); continue; }
    await b.click(); await settle(pg, 600);
    const act = await activeGroups(pg), h = await hashTab(pg), m = await waitMain(pg);
    check(act.length === 1 && act[0] === g && HASH_OF[g].includes(h) && hasContent(m), `${W} click ${g}: active group and URL are ${g}, main area has content`, `active=[${act}] hash=#tab=${h} main(text=${m.text}, parts=${m.parts}${m.notFound ? ', 404' : ''})`);
  }

  // 4. Analyse > Guided review: four steps, each keeps the active group Analyse
  await pg.click(T('hdr-group-analyse')).catch(() => {}); await settle(pg, 500);
  const guided = pg.locator(T('rb-guided'));
  if (!(await guided.count())) { check(false, `${W} Analyse > rb-guided: four-step stepper`, 'no rb-guided button'); }
  else {
    await guided.click(); await settle(pg, 600);
    const n = await pg.locator(`${T('fuse-strip')} .as-step`).count();
    check(n === 4, `${W} Analyse > rb-guided: stepper shows four steps`, `${n} steps`);
    for (let i = 0; i < n; i++) {
      await pg.locator(`${T('fuse-strip')} .as-step`).nth(i).click(); await settle(pg, 500);
      const act = await activeGroups(pg), h = await hashTab(pg);
      check(act.length === 1 && act[0] === 'analyse' && HASH_OF.analyse.includes(h), `${W} guided step ${i + 1}: group stays Analyse`, `active=[${act}] hash=#tab=${h}`);
    }
  }

  // 5. Schedule > Generate: the seven Model steps
  await pg.click(T('hdr-group-schedule')).catch(() => {}); await settle(pg, 500);
  const gen = pg.locator(T('rb-generate'));
  if (!(await gen.count())) { check(false, `${W} Schedule > rb-generate: seven Model steps`, 'no rb-generate button'); }
  else {
    await gen.click(); await settle(pg, 600);
    const n = await pg.locator(`${T('model-strip')} .as-step`).count(), act = await activeGroups(pg);
    check(n === 7, `${W} Schedule > rb-generate: stepper shows seven steps`, `${n} steps`);
    check(act.length === 1 && act[0] === 'schedule', `${W} Schedule > rb-generate: group stays Schedule`, `active=[${act}]`);
  }

  // 6. Mode switch: visible in every mode; switching never leaves #tab=mode, never blanks the main area, never renames the project
  const before0 = await projectName(pg);
  console.log(`  project name before the mode switches: "${before0}"`);
  await pg.click(T('hdr-group-plan')).catch(() => {}); await settle(pg, 500);
  let n = 0;
  for (const id of [...MODES, 'solvarium']) {
    const label = id === 'solvarium' ? (n++ ? 'back to solvarium' : 'solvarium') : id;
    const nameBefore = await projectName(pg);
    const via = await switchMode(pg, id);
    const vis = await pg.locator(T('hdr-mode')).first().isVisible().catch(() => false);
    check(vis, `${W} mode ${label}: hdr-mode is visible`, vis ? `via ${via}` : `hdr-mode not visible (switched via ${via})`);
    const h = await hashTab(pg), m = await waitMain(pg), nameAfter = await projectName(pg);
    check(h !== 'mode' && hasContent(m), `${W} mode ${label}: hash is not #tab=mode, main area not blank`, `hash=#tab=${h} main(found=${m.found}, text=${m.text}, parts=${m.parts})`);
    check(nameAfter === nameBefore, `${W} mode ${label}: project name unchanged`, `"${nameBefore}" -> "${nameAfter}"`);
  }
  // the round trip P6 and back, on one screen, leaves the hash on a screen and the area filled
  await pg.click(T('hdr-group-plan')).catch(() => {}); await settle(pg, 400);
  const via1 = await switchMode(pg, 'p6'), via2 = await switchMode(pg, 'solvarium'), hh = await hashTab(pg), mm = await waitMain(pg);
  check(hh !== 'mode' && hh !== '' && hasContent(mm), `${W} P6 and back: URL names a screen, main area has content`, `via ${via1} / ${via2}; hash=#tab=${hh} main(text=${mm.text}, parts=${mm.parts})`);

  // 7. old routes still open a screen with content
  for (const r of OLD_ROUTES) {
    await pg.evaluate((x) => { location.hash = '#tab=' + x; }, r); await settle(pg, 700);
    const h = await hashTab(pg), m = await waitMain(pg);
    check(hasContent(m) && h !== 'notfound', `${W} old route #tab=${r}: opens a screen with content`, `hash=#tab=${h} main(text=${m.text}, parts=${m.parts}${m.notFound ? ', 404' : ''})`);
  }

  // 8. G then the letter opens each screen (old key table; the new app may add to it, never drop)
  for (const [tab, key] of Object.entries(GO_KEYS)) {
    await pg.evaluate(() => { location.hash = '#tab=home'; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }); await settle(pg, 400);
    await pg.keyboard.press('g'); await pg.keyboard.press(key.toLowerCase()); await settle(pg, 700);
    const h = await hashTab(pg), want = HASH_NAME[tab] || tab, m = await waitMain(pg);
    check(h === want && hasContent(m), `${W} G ${key}: opens ${tab}`, `hash=#tab=${h} (want ${want}) main(text=${m.text}, parts=${m.parts})`);
  }

  // 9. nothing bad in the console or on the wire for this whole width
  const bad = [...new Set(pg._bad)];
  check(bad.length === 0, `${W} zero console errors and zero failed requests`, bad.length ? `${bad.length}: ${bad.slice(0, 4).join(' | ')}` : 'clean');
  await ctx.close();
}

const browser = await chromium.launch();
try { for (const w of [1440, 1360]) { console.log(`\n== ${w}px ==`); await suite(browser, w); } }
catch (e) { line('FAIL', 'suite ran to the end', 'crashed: ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
await browser.close();
console.log(`\n${pass} PASS, ${fail} FAIL, ${skip} SKIP (a SKIP is not a pass)`);
process.exit(fail ? 1 : 0);
