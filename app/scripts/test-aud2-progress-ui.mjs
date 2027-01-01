// Audit v2 W2 in the browser (dev server, UI_URL): T-B2 one finish on every screen and T-B1 the data date on the Gantt status line.
// On Riverside Depot and 1km road #5 (SP-ROAD-5), CPM and levelled: Dashboard FINISH tile = header FINISH = Gantt project-row finish
// (column and bar label). SP-ROAD-5: the Gantt status line names the data date 27-Jan-20 (the file's CurTime 26-Jan-20 18:00).
// Usage: UI_URL=http://localhost:33102 node scripts/test-aud2-progress-ui.mjs
import { chromium } from 'playwright';
import { openTab as openTab0 } from './nav-lib.mjs';
import { openDemoFromSwitcher } from './lib/open-demo.ts';
import { bridgeDemo } from './lib/bridge-demo-fixture.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const pg = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errs = [];
pg.on('pageerror', e => errs.push(e.message));
pg.on('dialog', d => d.dismiss().catch(() => {}));
const login = async () => { const g = pg.locator('[data-testid="login-submit"]'); if (await g.count()) await g.click().catch(() => {}); };
const openTab = async (n) => { await login(); return openTab0(pg, n); };
const text = async (sel) => (await pg.locator(sel).first().innerText({ timeout: 20000 })).trim();

async function finishes() {
  const header = await text('[data-testid="kpi-finish"] .v, [data-testid="kpi-line-finish"] b');
  await openTab('Gantt');
  const col = await text('[data-testid="gt-sum-fd"]'), lbl = await text('[data-testid="gt-sum-lbl"]');
  const status = await text('[data-testid="gantt-status"]').catch(() => '');
  await openTab('Dashboard');
  const dash = await text('[data-testid="ind-value-finish"]');
  return { header, col, lbl, dash, status };
}
async function check(name) {
  for (const mode of ['CPM', 'levelled']) {
    if (mode === 'levelled') {
      await pg.click('[data-testid="level-airl"]');
      const rsc = pg.locator('[data-testid="level-spider-rsc"]');
      await (await rsc.count() ? rsc : pg.locator('[data-testid="hdr-menu-level-now"]')).first().click({ timeout: 20000 });
      await pg.waitForTimeout(3000);
    }
    const f = await finishes();
    console.log(`  ${name} ${mode}: header ${f.header} · gantt ${f.col} / ${f.lbl} · dashboard ${f.dash}`);
    ok(f.header && f.header === f.dash, `${name} ${mode}: Dashboard FINISH = header FINISH`);
    ok(f.header === f.col && f.header === f.lbl, `${name} ${mode}: Gantt project row (column and bar label) = header FINISH`);
    if (name === 'SP-ROAD-5' && mode === 'CPM') {
      const [year, month, day] = bridgeDemo.dataDate.split('-');
      const monthName = new Date(bridgeDemo.dataDate + 'T12:00:00Z').toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' });
      const formats = [bridgeDemo.dataDate, `${day}/${month}/${year.slice(2)}`, `${day}-${monthName}-${year.slice(2)}`, `${day} ${monthName} ${year}`];
      ok(formats.some(date => f.status.includes(date)), `SP-ROAD-5: Gantt names the bundled bridge data date ${bridgeDemo.dataDate} (${f.status.slice(0, 120)})`);
    }
  }
}

console.log('SP-ROAD-5');
await pg.goto(new URL('/demo', BASE).href, { waitUntil: 'domcontentloaded' });
await pg.getByTestId('planner-welcome-dismiss').click();
await openDemoFromSwitcher(pg, 'SP-ROAD-5');
await login();
await openTab('Gantt');
await pg.waitForFunction(() => document.body.textContent.includes('Calculation: Spider minute CPM'), null, { timeout: 30000 });
await check('SP-ROAD-5');

console.log('Riverside Depot');
await openDemoFromSwitcher(pg, 'DEMO-RIV');
await check('Riverside');

ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
