// F137-F139 standards windows UI smoke in the workspace harness (dev server, UI_URL), on the synthetic standards library (rulesDemo.js).
// F137: library levels, the PFCC inheritance (64 = 41 + 15 + 8), 2 hidden, .solstd export then import, the Phase E pin diff and Upgrade, packs
// and release gates. F138: 64 rules, SUB-02 blocks saving, a viewer cannot edit, an edit that fails TV-1 stays draft, CHK-07 unresolved until
// the metric is added, the evidence stamp. F139: Apply blocked then previewed (5 options, 8 of 12 CDs, 3 / 2 checks), applied, risk and LD,
// Unapply restores, the run over 6 sources. Then each ribbon command (props.cmd) opens its view, and every view fits 420 px (pane) and
// 1180 px (sheet) without a horizontal scroll of the window.
// Usage: node node_modules/vite/bin/vite.js --port 33046 --strictPort &  UI_URL=http://localhost:33046 node scripts/test-xlg-rules-ui.mjs
import { chromium } from 'playwright';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.UI_URL || 'http://localhost:33046';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];
const dir = mkdtempSync(join(tmpdir(), 'xlg-rules-'));

async function open(pg, id, props) {
  await pg.goto(BASE + '/ws-harness.html?f=' + id + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  // the dev server sends every module unbundled; a loaded machine can drop some (ERR_INSUFFICIENT_RESOURCES), so one reload is allowed
  const ready = () => pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await ready().catch(async () => { await pg.reload(); await ready(); });
  await pg.waitForSelector(T(id.toLowerCase()), { timeout: 20000 });
}
const text = (pg, id) => pg.innerText(T(id));

try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(e.message));

  // F137 library
  await open(pg, 'F137');
  ok(await pg.locator(T('f137-level-project-row')).count() === 4 && await pg.locator(T('f137-level-shipped-row')).count() === 4, 'F137: 4 project standards, 4 shipped packs', await pg.locator(T('f137-level-project-row')).count());
  ok((await text(pg, 'f137-total')).includes('64') && (await text(pg, 'f137-inherited')).includes('41') && (await text(pg, 'f137-overridden')).includes('15') && (await text(pg, 'f137-own')).includes('8'), 'F137: PFCC 1.2.0 = 64 rules, 41 inherited, 15 overridden, 8 own');
  ok(/2 hidden/.test(await text(pg, 'f137-hidden')), 'F137: other tenants hidden (2)');
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click(T('f137-export'))]);
  const p = join(dir, dl.suggestedFilename());
  await dl.saveAs(p);
  ok(dl.suggestedFilename() === 'PFCC_Contract_v1.2.0.solstd', 'F137: export names the .solstd file', dl.suggestedFilename());
  await pg.setInputFiles(T('f137-import'), p);
  await pg.waitForTimeout(300);
  ok(/already in the library/.test(await text(pg, 'f137-error')), 'F137: importing a version the library holds is refused with a visible alert');
  await pg.click(T('tab-pins'));
  ok(await pg.locator(T('f137-pin-row')).count() === 4 && /2 CDs, 1 checks/.test(await text(pg, 'f137-pin')), 'F137 Pins: 4 pins, Phase E would move 2 CDs and 1 check', await text(pg, 'f137-pin'));
  await pg.locator(T('f137-pin-row')).first().click();
  ok((await text(pg, 'f137-diff-rules')).includes('3') && (await text(pg, 'f137-diff-cds')).includes('2'), 'F137: diff 1.2.0 -> 1.3.0 = 3 rules, 2 CDs');
  await pg.click(T('f137-upgrade'));
  ok(/1\.3\.0/.test(await pg.locator(T('f137-pin-row')).first().innerText()) && /1\.2\.0/.test(await pg.locator(T('f137-pin-row')).nth(1).innerText()), 'F137: Upgrade moves Phase E only');
  await pg.click(T('tab-packs'));
  ok(await pg.locator(T('f137-binds-row')).count() >= 8 && await pg.locator(T('f137-gate-ca-fleet')).innerText() !== '', 'F137 Packs: binds matrix and release gates');
  ok(/blocked/.test(await text(pg, 'f137-gate-opb-contract')), 'F137: Operator B build blocked while CHK-07 is unresolved');

  // F138 rules and bindings (shared library state lives in localStorage of this origin)
  await open(pg, 'F138');
  ok(/64 rules · 53 confirmed · 10 draft · 1 out of range/.test(await text(pg, 'f138-summary')), 'F138: 64 rules, 53 / 10 / 1', await text(pg, 'f138-summary'));
  ok(/SUB-02/.test(await text(pg, 'f138-cansave')), 'F138: SUB-02 out of range blocks saving as confirmed');
  await pg.selectOption(T('f138-user'), 'project planner');
  await pg.locator(T('f138-sec-adj-row')).nth(3).click();
  ok(await pg.locator(T('f138-save')).isDisabled() && await pg.locator(T('f138-viewer')).count() === 1, 'F138: a viewer cannot edit a rule');
  await pg.selectOption(T('f138-user'), 'planning lead');
  await pg.locator(T('f138-sec-adj-row')).nth(3).click();
  await pg.fill(T('f138-value'), '6');
  await pg.click(T('f138-save'));
  ok(/draft: TV-1/.test(await text(pg, 'f138-msg')), 'F138: ADJ-04 = 6 d fails TV-1 and stays draft', await text(pg, 'f138-msg'));
  await pg.fill(T('f138-value'), '7');
  await pg.click(T('f138-save'));
  ok(/saved/.test(await text(pg, 'f138-msg')) && !/fails/.test(await text(pg, 'f138-msg')), 'F138: back to 7 d, every vector passes');
  await pg.click(T('tab-bindings'));
  ok(/20 bindings · 18 resolved · 1 draft · 1 unresolved/.test(await text(pg, 'f138-bind-summary')), 'F138: 20 bindings, 1 unresolved', await text(pg, 'f138-bind-summary'));
  ok(/IF-03/.test(await text(pg, 'f138-unresolved-CHK-07')), 'F138: CHK-07 names the missing metric');
  ok(/PFCC Contract 1\.2\.0 \/ CD-07 \/ no extension \/ P6 R14 forecast 22 Sep 2026 \/ 14 Sep 2026/.test(await pg.locator(T('f138-stamp')).innerText()) || await pg.locator(T('f138-stamp-none')).count() === 1, 'F138: stamp shown, or the reason it cannot be made');

  // F139 apply: blocked first, then the metric is added and Apply goes through
  await open(pg, 'F139');
  await pg.click(T('f139-open'));
  ok(await pg.locator(T('f139-blocked')).count() === 1 && await pg.locator(T('f139-apply')).isDisabled(), 'F139: Apply blocked by the unresolved CHK-07');
  ok(/Options changed · 5/.test(await text(pg, 'f139-options')) && /8 of 12/.test(await text(pg, 'f139-cds')) && /3 newly failing · 2 newly passing/.test(await text(pg, 'f139-checks')), 'F139: preview 5 options, 8 of 12 CDs, 3 failing / 2 passing');
  await pg.click(T('f139-cancel'));
  ok(await pg.locator(T('f139-dialog')).count() === 0 && await pg.locator(T('f139-applied')).count() === 0, 'F139: Cancel writes nothing');
  await open(pg, 'F138');
  await pg.click(T('tab-bindings'));
  await pg.click(T('f138-addmetric-CHK-07'));
  ok(/0 unresolved/.test(await text(pg, 'f138-bind-summary')) && /CD-07/.test(await text(pg, 'f138-stamp-text')), 'F138: metric added, CHK-07 resolved, stamp shown');
  await open(pg, 'F139');
  await pg.click(T('f139-open'));
  await pg.click(T('f139-apply'));
  ok(/12 CDs stamped/.test(await text(pg, 'f139-msg')) && /before PFCC Contract 1\.2\.0/.test(await text(pg, 'f139-saved')), 'F139: applied, 12 CDs stamped, saved before', await text(pg, 'f139-msg'));
  ok(await pg.locator(T('f139-risk-row')).count() === 2 && /flagged|uncapped/.test(await text(pg, 'f139-ld-total')), 'F139: P50 / P80 / P90 for 2 open CDs, LD uncapped and flagged');
  await pg.click(T('f139-unapply'));
  ok(await pg.locator(T('f139-applied')).count() === 0 && await pg.locator(T('f139-hist-row')).count() === 3, 'F139: Unapply restores, history keeps saved / applied / unapplied');
  await pg.click(T('f139-run'));
  ok(await pg.locator(T('f139-run-rows-row')).count() === 6 && /4 ok · 2 errors/.test(await text(pg, 'f139-run-total')), 'F139: run over 6 sources, 4 ok, 2 errors');
  ok(/calendar "PFCC 7d" missing/.test(await text(pg, 'f139-run-rows')) && /wrong standard/.test(await text(pg, 'f139-run-rows')), 'F139: R13 and PFDD rows carry their errors');

  // ribbon commands (props.cmd, as the add-in host opens them) and the pane / sheet widths
  const CMDS = [['F137', 'library', 'f137-library'], ['F137', 'packs', 'f137-packs'], ['F138', 'rules', 'f138-rules'], ['F138', 'bindings', 'f138-bindings'],
    ['F139', 'apply', 'f139-dialog'], ['F139', 'many', 'f139-runmany'], ['F139', 'unapply', 'f139-nothing-applied']];
  for (const w of [420, 1180]) {
    const c2 = await browser.newContext({ viewport: { width: w, height: 900 } }); // a fresh library, as the host opens it
    for (const [f, cmd, view] of CMDS) {
      const pg = await c2.newPage(); // one page per command: many dev-server reloads in one page run into ERR_INSUFFICIENT_RESOURCES
      pg.on('pageerror', (e) => errors.push(e.message));
      await open(pg, f, { cmd, inHost: true });
      ok(await pg.locator(T(view)).count() === 1, `${f} cmd ${cmd}: opens on ${view} at ${w} px`);
      const over = await pg.evaluate((id) => { const el = document.querySelector('[data-testid="' + id + '"]'); return el.scrollWidth - el.clientWidth; }, f.toLowerCase());
      ok(over <= 1, `${f} cmd ${cmd}: no horizontal scroll at ${w} px`, over);
      await pg.close();
    }
    await c2.close();
  }
  await open(pg, 'F139', { cmd: 'many' });
  ok(await pg.evaluate(() => { const b = document.querySelector('[data-testid="f139"] .c4-body'); return [...b.children].find((x) => x.tagName === 'SECTION').dataset.testid; }) === 'f139-runmany', 'F139 cmd many: Run on many is the first section');

  ok(errors.length === 0, 'no page errors', errors);
} catch (e) {
  console.log('  FAIL ' + (e && e.stack || e)); fails++;
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
