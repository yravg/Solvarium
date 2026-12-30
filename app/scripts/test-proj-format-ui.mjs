// AUD2 B4 / B5 / B6 / B7 in the browser (dev server, UI_URL, default http://localhost:33033): one date format, one
// currency and one duration unit across the header chips and the Gantt grid (activity AND WBS rows), the header cost
// is the budget at completion, the OVERLOAD chip and the calculation stamp explain themselves.
// Demos only: 1km road #5 (Spider, SP-ROAD-5) and Riverside Depot (day grid, DEMO-RIV).
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';
import { openDemoFromSwitcher } from './lib/open-demo.ts';
import { bridgeDemo, bridgeWithCostCenterTotals } from './lib/bridge-demo-fixture.ts';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const b = await chromium.launch();
async function open(code, costCenterTotals = false) {
  const pg = await (await b.newContext({ viewport: { width: 1800, height: 1000 } })).newPage();
  pg.on('dialog', d => d.dismiss().catch(() => {}));
  if (costCenterTotals) await pg.route('**/solvarium-demo/corridor_5.json', route => route.fulfill({ json: bridgeWithCostCenterTotals() }));
  await pg.goto(new URL('/demo', BASE).href, { waitUntil: 'domcontentloaded' });
  await pg.getByTestId('planner-welcome-dismiss').click();
  await openDemoFromSwitcher(pg, code);
  await openTab(pg, 'Gantt');
  await pg.waitForSelector('[data-testid="gt-cell-dur"]', { timeout: 60000 });
  return pg;
}
const read = (pg) => pg.evaluate(() => {
  const chip = (k) => { const e = document.querySelector('[data-testid="kpi-' + k + '"]'); return e ? { text: e.innerText.replace(/\s+/g, ' ').trim(), title: e.title } : { text: '', title: '' }; };
  const cells = (c) => [...document.querySelectorAll('[data-testid="gt-cell-' + c + '"]')].map(e => e.innerText.trim()).filter(Boolean);
  const stamp = document.querySelector('[data-testid="calc-stamp"]') || document.querySelector('[data-testid="ws-sb-stamp"]');
  return { dur: chip('dur'), cost: chip('cost'), over: chip('over'), finish: chip('finish'), cDur: cells('dur'), cSd: cells('sd'), cFd: cells('fd'), cTf: cells('tf'), cExp: cells('exp'), stamp: stamp ? stamp.title : '' };
});
const dashCost = async (pg) => {
  await openTab(pg, 'Dashboard');
  const t = await pg.locator('[data-testid="ind-value-cost"]').first().innerText({ timeout: 30000 }).catch(() => '');
  await openTab(pg, 'Gantt');
  return t.trim();
};
const all = (xs, re) => xs.length > 0 && xs.every(x => re.test(x));

try {
  // 1km road #5: Spider minute CPM, hours and dd/mm/yy hh:mm everywhere, cost in USD
  let pg = await open('SP-ROAD-5'), r = await read(pg);
  const MIN = /^\d\d\/\d\d\/\d\d \d\d:\d\d$/;
  ok(/ h$/.test(r.dur.text) || /\dh$/.test(r.dur.text.replace(/\s/g, '')), 'SP-ROAD-5 header DUR is in hours like the grid: ' + r.dur.text);
  ok(all(r.cDur, /^[\d.]+h$/), 'SP-ROAD-5 every DUR cell (activities and WBS rows) is in hours: ' + [...new Set(r.cDur.map(x => x.replace(/[\d.]/g, '')))].join());
  ok(all(r.cSd, MIN) && all(r.cFd, MIN), 'SP-ROAD-5 every START / FINISH cell (activities and WBS rows) is dd/mm/yy hh:mm');
  ok(MIN.test(r.finish.text.replace(/^\S+\s/, '')), 'SP-ROAD-5 header FINISH uses the grid date format: ' + r.finish.text);
  const expectedBac = 'USD ' + (bridgeDemo.expenseTotal / 1e6).toFixed(2) + 'm';
  ok(r.cost.text.includes(expectedBac), 'SP-ROAD-5 header BAC matches the bundled bridge assignments: ' + r.cost.text);
  const expSum = r.cExp.reduce((t, x) => t + (parseFloat(x.replace(/,/g, '')) || 0), 0);
  ok(r.cExp.length > 0 && Math.abs(expSum - bridgeDemo.expenseTotal) < 1, 'SP-ROAD-5 Expenses cells add up to the bundled assignment total (' + r.cExp.length + ' cells, ' + expSum.toFixed(2) + ')');
  ok(await dashCost(pg) === r.cost.text.replace(/^BAC /, ''), 'SP-ROAD-5 the Dashboard cost tile shows the header BAC');
  ok(!/Contract value/.test(r.cost.title), 'SP-ROAD-5 omits a contract value when the source has no activity cost centre totals');
  ok(/BAC/.test(r.cost.text) && /Budget at completion/.test(r.cost.title) && /Earned value/.test(r.cost.title), 'SP-ROAD-5 cost chip is labelled BAC with a tooltip naming the EV panel');
  ok(/Level now/.test(r.over.title) && /capacity/.test(r.over.title), 'OVERLOAD tooltip explains the count and points to Level now');
  ok(/minute/.test(r.stamp), 'Spider calculation stamp explains the minute CPM: ' + r.stamp.slice(0, 80));
  await pg.context().close();

  pg = await open('SP-ROAD-5', true); r = await read(pg);
  const contract = Math.round(bridgeDemo.contractTotal).toLocaleString('en-GB');
  ok(bridgeDemo.contractTotal > 0 && r.cost.title.includes('Contract value') && r.cost.title.includes('USD ' + contract) && r.cost.text.includes(expectedBac),
    'a bridge fixture with explicit activity cost centre totals shows the contract value USD ' + contract + ' outside the BAC');
  await pg.context().close();

  // Riverside Depot: day grid, working days and dd-Mon-yy everywhere, cost in pounds
  pg = await open('DEMO-RIV'); r = await read(pg);
  const DAY = /^\d\d-[A-Z][a-z]{2}-\d\d$/;
  ok(/wd$/.test(r.dur.text), 'Riverside header DUR in working days: ' + r.dur.text);
  ok(all(r.cDur, /^\d+wd$/) && all(r.cTf, /^-?\d+wd$/), 'Riverside DUR and TF cells all in wd: ' + [...new Set(r.cTf.map(x => x.replace(/[-\d]/g, '')))].join());
  ok(all(r.cSd, DAY) && all(r.cFd, DAY) && DAY.test(r.finish.text.replace(/^\S+\s/, '')), 'Riverside header FINISH and grid dates share dd-Mon-yy');
  ok(await dashCost(pg) === r.cost.text.replace(/^BAC /, ''), 'Riverside the Dashboard cost tile shows the header BAC');
  // the Earned value panel's cost plan (gtCostPlan: td in thousands) at completion = the BAC, so its BCWS ends on £222,870
  const evBac = await pg.evaluate(() => { const app = window.__wsApp, plan = app && app.gtCostPlan(app.project, app.baseline); return plan ? Object.values(plan).reduce((t, c) => t + ((c.td || 0) + (c.fixed || 0)) * 1000, 0) : null; });
  ok(evBac != null && Math.abs(evBac - 222870) < 1, 'Riverside EV BAC (BCWS at completion) = header BAC = £222,870 (got ' + evBac + ')');
  ok(/direct cost/.test(r.cost.text + r.cost.title) && /time-related overhead £8,500 \/ wd × 93 wd = £790,500/.test(r.cost.title) && /idle crews/.test(r.cost.title) && /LDs/.test(r.cost.title), 'Riverside chip sub says direct cost; the tooltip shows the overhead 8,500 x 93 wd = 790,500, idle and LDs as schedule cost: ' + r.cost.title.slice(-200));
  ok(/£223k/.test(r.cost.text),'Riverside header cost = BAC £223k (sum of the activity budgets, £222,870), not the schedule cost £1.12m: ' + r.cost.text);
  ok(/5 working days a week/.test(r.stamp) && /8 h a working day/.test(r.stamp) && /P6/.test(r.stamp), 'day-grid stamp states the work week, hours a day and the P6 difference');
  await pg.context().close();
} finally { await b.close(); }
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
