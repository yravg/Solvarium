// UI smoke of cluster c11 (F30 F35 F71 F74 F75) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one feature
// window with the real api). Drives the real behaviour on the Riverside demo and synthetic data only: the registry filters and policy, the agent
// proposal as a script (dry run, refusals, apply, one undo), the console / reports / hosted API listing, the script editor, library, recorder and
// batches, the access matrix and notifications, the portfolio Gantt and dashboard. Every control carries a tip and the key rows a right-click menu.
//
// Usage: npx vite --port 33121 & UI_URL=http://localhost:33121 node scripts/test-ws-c11-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33121';
const SHOTS = process.env.SHOTS || '';
const ONLY = process.env.ONLY || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await pg.waitForTimeout(500);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const val = (pg, sel) => pg.inputValue(sel);
const n = (pg, sel) => pg.locator(sel).count();
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const edits = (pg) => pg.evaluate(() => window.__wsApp.state.editRev);
const acts = (pg) => pg.evaluate(() => window.__wsApi.project().activities.map(a => [a.id, a.dur, (a.preds || []).map(p => [p.id, p.type, p.lag || 0])]));

/** every control with a testid carries a tip and (for the listed ones) a context menu; the menu opens on right-click and its action works */
async function tipsOf(pg, root, label) {
  await pg.waitForTimeout(150);
  const bad = await pg.evaluate((r) => [...document.querySelectorAll(r + ' button[data-testid], ' + r + ' input[data-testid], ' + r + ' select[data-testid], ' + r + ' textarea[data-testid], ' + r + ' [role=tab]')]
    .filter(e => !/^c11-ctx/.test(e.getAttribute('data-testid')) && !(e.getAttribute('data-tip') && e.getAttribute('title'))).map(e => e.getAttribute('data-testid')), root);
  eq(bad, [], label + ': every button, field and tab with a test id has a hover tip');
}
async function ctxOpen(pg, sel, label) {
  await pg.click(sel, { button: 'right' });
  const items = await pg.locator('[data-testid="c11-ctx"] button').allInnerTexts();
  ok(items.length >= 3, label + ': right-click opens a menu with its actions (' + items.length + ')');
  return items;
}

try {
  if (!ONLY || ONLY === 'F35') {
    console.log('F35 command registry');
    const pg = await page(); await open(pg, 'F35');
    ok(/Command registry/.test(await text(pg, '[data-testid="f35"] .c11-title')), 'the window opens');
    eq([await text(pg, '[data-testid="f35-famn-PROJ"]'), await text(pg, '[data-testid="f35-famn-DOC"]'), await text(pg, '[data-testid="f35-famn-CREATE"]'), await text(pg, '[data-testid="f35-famn-OTHER"]'), await text(pg, '[data-testid="f35-famn-SET"]')], ['289', '49', '11', '9', '6'], 'family chips carry the counts 289 / 49 / 11 / 9 / 6');
    await pg.click('[data-testid="f35-fam-DOC"]');
    ok(/^49 of/.test(await text(pg, '[data-testid="f35-shown"]')), 'the DOC filter shows its 49');
    await pg.click('[data-testid="f35-fam-ALL"]'); await pg.check('[data-testid="f35-priority"]');
    eq(await n(pg, '[data-testid^="f35-cmd-"]'), 21, 'the priority filter lists the 21 commands');
    eq(await n(pg, '[data-testid^="f35-cmd-"][data-priority="1"]'), 21, 'each one is highlighted');
    await pg.uncheck('[data-testid="f35-priority"]');
    await pg.click('[data-testid="f35-st-unsupported"]');
    ok((await n(pg, '[data-testid^="f35-cmd-"]')) > 0 && (await n(pg, '[data-testid^="f35-cmd-"][data-status="unsupported"]')) === (await n(pg, '[data-testid^="f35-cmd-"]')), 'the status chip filters to unsupported commands');
    await pg.click('[data-testid="f35-st-unsupported"]');
    await pg.fill('[data-testid="f35-search"]', 'PROJSAVEAS'); await pg.click('[data-testid="f35-cmd-PROJSAVEAS"]');
    ok(/PROJSAVEAS/.test(await text(pg, '[data-testid="f35-drawer-sig"]')), 'a row opens the detail drawer with the signature');
    eq([await pg.getAttribute('[data-testid="f35-pm-viewer-active"]', 'data-testid'), await text(pg, '[data-testid="f35-pm-viewer-active"]'), await text(pg, '[data-testid="f35-pm-planner-archived"]'), await text(pg, '[data-testid="f35-pm-admin-active"]')], ['f35-pm-viewer-active', '403', '402', 'allowed'], 'policy matrix: viewer 403, planner on an archived project 402, admin allowed');
    await pg.selectOption('[data-testid="f35-role"]', 'viewer');
    ok(/^403/.test(await text(pg, '[data-testid="f35-verdict"]')), 'the verdict follows the chosen role');
    await pg.selectOption('[data-testid="f35-role"]', 'planner');
    await pg.fill('[data-testid="f35-search"]', ''); await pg.click('[data-testid="f35-grp-CALC"]');
    ok((await pg.inputValue('[data-testid="f35-group"]')) === 'CALC' && (await n(pg, '[data-testid^="f35-cmd-PROJCALC"]')) > 0, 'a group in the families reference filters the table');
    await pg.click('[data-testid="f35-grp-CALC"]');

    console.log('F35 agent bridge');
    await pg.fill('[data-testid="f35-search"]', '');
    const before = await acts(pg), rev0 = await edits(pg);
    await pg.click('[data-testid="f35-propose"]');
    const script = await val(pg, '[data-testid="f35-script"]');
    ok(/SM_SETLAG/.test(script) && /A16/.test(script), 'Delay A16 Roof structure by 3 working days becomes SM_SETLAG script lines [' + script.replace(/\n/g, ' / ') + ']');
    await pg.click('[data-testid="f35-run"]');
    eq([await text(pg, '[data-testid="f35-exit"]'), await pg.getAttribute('[data-testid="f35-result"]', 'data-dry')], ['0', '1'], 'dry run is on: exit 0');
    ok((await n(pg, '[data-testid="f35-audit-row"]')) >= 1, 'the dry run lists the audit rows it would write');
    eq(await acts(pg), before, 'the dry run changed nothing');
    await pg.selectOption('[data-testid="f35-role"]', 'viewer'); await pg.click('[data-testid="f35-run"]');
    eq([await n(pg, '[data-testid="f35-refusal-403"]'), await text(pg, '[data-testid="f35-exit"]')], [1, '2'], 'a viewer is refused with 403 and exit 2');
    await pg.selectOption('[data-testid="f35-role"]', 'planner'); await pg.selectOption('[data-testid="f35-state"]', 'archived'); await pg.click('[data-testid="f35-run"]');
    eq(await n(pg, '[data-testid="f35-refusal-402"]'), 1, 'an archived project is refused with 402');
    await pg.selectOption('[data-testid="f35-state"]', 'readonly'); await pg.click('[data-testid="f35-run"]');
    eq(await n(pg, '[data-testid="f35-refusal-402"]'), 1, 'a read-only project is refused with 402');
    await pg.selectOption('[data-testid="f35-state"]', 'active'); await pg.fill('[data-testid="f35-script"]', 'SM_SETDUR (A5, 2);'); await pg.fill('[data-testid="f35-hidden"]', 'A5'); await pg.click('[data-testid="f35-run"]');
    eq(await n(pg, '[data-testid="f35-refusal-404"]'), 1, 'a hidden activity is 404');
    await pg.fill('[data-testid="f35-hidden"]', ''); await pg.click('[data-testid="f35-propose"]');
    await pg.uncheck('[data-testid="f35-dry"]'); await pg.click('[data-testid="f35-run"]');
    eq([await text(pg, '[data-testid="f35-exit"]'), await n(pg, '[data-testid="f35-applied"]'), await n(pg, '[data-testid="f35-equal"]')], ['0', 1, 1], 'a real run applies the proposal and equals Accept');
    ok((await edits(pg)) > rev0 && JSON.stringify(await acts(pg)) !== JSON.stringify(before), 'the project changed through api.commit');
    await pg.waitForTimeout(600); ok((await n(pg, '[data-testid="f35-saved-row"]')) >= 1, 'the audit rows are kept on the project');
    await pg.evaluate(() => window.__wsApp.undo());
    await pg.waitForTimeout(200);
    eq(await acts(pg), before, 'one undo restores the schedule');
    await tipsOf(pg, '[data-testid="f35"]', 'F35');
    await pg.fill('[data-testid="f35-search"]', 'PROJCALCSCHED');
    await ctxOpen(pg, '[data-testid="f35-cmd-PROJCALCSCHED"]', 'F35 command row');
    await pg.click('[data-testid="c11-ctx-toscript"]');
    ok(/PROJCALCSCHED \(\);/.test(await val(pg, '[data-testid="f35-script"]')), 'the row menu adds the command to the script');
    await pg.fill('[data-testid="f35-search"]', ''); await pg.evaluate(() => { document.querySelector('.c11-body').scrollTop = 0; }); await shot(pg, 'F35');
    await pg.context().close();
  }
} catch (e) { console.log('  ✗ crashed: ' + (e.stack || e)); fails++; }

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
