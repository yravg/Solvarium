// Shared harness of the W3 UI smoke: one browser page, helpers, and a pass / fail counter. Sections (f28.mjs, u06.mjs ...) export
// default async (h) => { ... } and run in the same page, in order.
import { chromium } from 'playwright';
import { seedReturningPlanner } from '../lib/returning-planner.ts';

export async function start() {
  const BASE = process.env.UI_URL || 'http://localhost:33033';
  const SHOTS = process.env.SHOT_DIR || '';
  const h = { fails: 0, errors: [], BASE };
  h.ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) h.fails++; };
  h.shot = (n) => (SHOTS ? h.pg.screenshot({ path: SHOTS + '/ws-w3-' + n + '.png' }) : null);
  h.browser = await chromium.launch();
  h.ctx = await h.browser.newContext({ viewport: { width: 1500, height: 1300 } /* the menu bar, toolbar and KPI strip leave a 900 px page too little Gantt */ });
  await h.ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  h.pg = await h.ctx.newPage();
  h.pg.setDefaultTimeout(30000);
  await seedReturningPlanner(h.pg);
  // a click on a Gantt row lands on its id cell: the centre is a start / finish cell, which opens the F53 Why panel and toggles the selection back off
  const click = h.pg.click.bind(h.pg);
  h.pg.click = (sel, o = {}) => click(sel, /^\[data-testid="gt-row-/.test(sel) && !o.position ? { ...o, position: { x: 20, y: 8 } } : o);
  h.pg.on('pageerror', e => h.errors.push(e.message));
  await h.pg.goto(BASE);
  await h.pg.waitForSelector('.gtop');
  h.shortcutModifier = await h.pg.evaluate(() => /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? 'Cmd' : 'Ctrl');
  // the sections edit the Riverside sample: the Demo project switch on Riverside keeps Time-cost (F8) from seeding 1km road #5 on a cold start
  await h.pg.evaluate(() => { try { localStorage.clear(); localStorage.setItem('airl.demo.project.v1', 'riverside'); } catch { /* ignore */ } });
  await h.pg.reload();
  await h.pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  h.T = (id) => '[data-testid="' + id + '"]';
  h.app = (fn, arg) => h.pg.evaluate(fn, arg);
  h.toGantt = async () => { await h.app(() => window.__wsApp.setState({ tab: 'gantt', menu: null })); await h.pg.waitForSelector(h.T('gantt-scroll')); await h.pg.mouse.move(700, 600); };
  h.makespan = () => h.pg.evaluate(() => window.__wsApp.baseline.makespanWd);
  h.act = (id) => h.pg.evaluate((i) => window.__wsApp.project.activities.find(x => x.id === i) || null, id);
  h.undo = async () => { await h.app(() => window.__wsApp.undo()); await h.pg.waitForTimeout(90); };
  // makespan (working days) of an edited copy of the open project, computed by the engine independently of the feature code
  h.expect = (edit) => h.pg.evaluate((src) => { const a = window.__wsApp, p = JSON.parse(JSON.stringify(a.project)); new Function('p', src)(p); return a.E.solveCPM(p).makespanWd; }, edit);
  // a clean browser state (storage cleared, page reloaded) for a section that left windows, pins or presets behind
  h.reset = async () => { await h.pg.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('airl.demo.project.v1', 'riverside'); } catch { /* ignore */ } }); await h.pg.goto(BASE); await h.pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 }); };
  h.finish = async () => {
    h.ok(h.errors.length === 0, 'no page errors (' + h.errors.slice(0, 2).join(' | ') + ')');
    await h.browser.close();
    console.log(h.fails ? '\n' + h.fails + ' failed' : '\nall passed');
    process.exit(h.fails ? 1 : 0);
  };
  return h;
}
