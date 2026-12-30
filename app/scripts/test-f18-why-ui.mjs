// UI smoke of the F18 limits section, the F53 why-trace on a limit-delayed activity and the F10 / Alt+R keys, in the real app (Playwright, dev server on
// :33033 or UI_URL). SYNTHETIC Spider JSON built here: A, B, C of 8 h, no links, funding A 60, B 50, C 30 (F32 fixed components) against a limit of 100 a week
// (Monday 2024-01-01): B (60 + 50 > 100) waits one week, C fills week 1 (hand-computed in scripts/test-ws-c04.mjs "F18 limits").
//
// Usage: node scripts/test-f18-why-ui.mjs    (dev server first, or UI_URL=...; SHOTS=<dir> saves screenshots)
import { chromium } from 'playwright';
import { build, act } from './spider-synth.mjs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const file = (name, spj) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });
const fileData = () => build({ acts: [act('A', 8, { Name: 'Alpha' }), act('B', 8, { Name: 'Beta' }), act('C', 8, { Name: 'Gamma' })], links: [] });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (fn, arg) => pg.evaluate(fn, arg);
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const importProject = async (f) => {
  await openTab(pg, 'Projects');
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(500);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
};
const winOpen = async (fid, props) => { await app(([f, p]) => window.__wsApp.wsOpen(f, p), [fid, props]); };
const delayB = () => app(() => { const a = window.__wsApp, run = a.spiderRunOf(a.leveled); return run ? { kind: run.rows.get('B').delay.kind, res: run.rows.get('B').delay.resource, text: a.spiderDelayText(run.rows.get('B')) } : null; });

try {
  await pg.goto(BASE);
  await pg.waitForSelector('.gtop');
  await importProject(file('f18-limits.json', fileData()));
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 20000 });
  // funding per activity: F32 fixed components flagged use-in-scheduling (the same modules the app loaded)
  await app(async () => {
    const C = await import('/src/workspace/logic/costModel.js');
    let cm = C.seedModel(window.__wsApp.project);
    for (const [a, v] of [['A', 60], ['B', 50], ['C', 30]]) cm = C.addEntry(cm, { kind: 'activity', comp: 'FX', obj: a, fix: v }).model;
    window.__wsApp.wsSetExt('F32', cm, 'smoke funding');
  });

  console.log('F18 limits section');
  await winOpen('F18');
  await pg.waitForSelector('[data-testid="f18"]');
  await pg.click('[data-testid="f18"] [data-testid="tab-sched"]');
  await pg.waitForSelector('[data-testid="f18-limits"]');
  ok(await pg.isVisible('[data-testid="f18-lim-none"]'), 'no limit yet: the empty line shows');
  ok(await pg.isEnabled('[data-testid="f18-lim-id"]'), 'the form is enabled on a Spider project');
  await pg.click('[data-testid="f18-lim-add"]');
  ok(await pg.isVisible('[data-testid="f18-lim-bad"]'), 'an empty form is rejected with a visible alert');
  await pg.fill('[data-testid="f18-lim-id"]', 'fund');
  await pg.fill('[data-testid="f18-lim-from0"]', '2024-01-08'); await pg.fill('[data-testid="f18-lim-to0"]', '2024-01-01'); await pg.fill('[data-testid="f18-lim-cap0"]', '100');
  await pg.click('[data-testid="f18-lim-add"]');
  ok(await pg.isVisible('[data-testid="f18-lim-bad"]') && await pg.isVisible('[data-testid="f18-lim-none"]'), 'a period that ends before it starts is rejected, nothing added');
  await pg.fill('[data-testid="f18-lim-cap0"]', '-5'); await pg.fill('[data-testid="f18-lim-from0"]', '2024-01-01'); await pg.fill('[data-testid="f18-lim-to0"]', '2024-01-08');
  await pg.click('[data-testid="f18-lim-add"]');
  ok(await pg.isVisible('[data-testid="f18-lim-none"]'), 'a negative cap is rejected');
  await pg.fill('[data-testid="f18-lim-cap0"]', '100');
  await pg.click('[data-testid="f18-lim-addp"]');
  await pg.fill('[data-testid="f18-lim-from1"]', '2024-01-08'); await pg.fill('[data-testid="f18-lim-to1"]', '2024-01-15'); await pg.fill('[data-testid="f18-lim-cap1"]', '100');
  await shot('f18-limits-form');
  await pg.click('[data-testid="f18-lim-add"]');
  await pg.waitForSelector('[data-testid="f18-lim-fund"]');
  const row = await text('[data-testid="f18-lim-fund"]');
  ok(/fund/.test(row) && row.includes('2024-01-01 – 2024-01-08: USD 100') && row.includes('2024-01-08 – 2024-01-15: USD 100'), 'the limit lists both periods with USD caps: ' + row);
  ok(!(await pg.isVisible('[data-testid="f18-lim-bad"]')), 'the alert clears after a valid add');
  await pg.fill('[data-testid="f18-lim-id"]', 'fund'); await pg.fill('[data-testid="f18-lim-from0"]', '2024-02-01'); await pg.fill('[data-testid="f18-lim-to0"]', '2024-02-08'); await pg.fill('[data-testid="f18-lim-cap0"]', '1');
  await pg.click('[data-testid="f18-lim-add"]');
  ok(await pg.isVisible('[data-testid="f18-lim-bad"]') && await pg.locator('tr[data-testid^="f18-lim-fund"]').count() === 1, 'a duplicate id is rejected');
  ok((await app(() => window.__wsApp.project.ext.F18.limits.map(l => l.id))).join() === 'fund', 'the limit is saved in the project record (ext F18)');

  // the other leveller controls
  ok(await pg.isEnabled('[data-testid="f18-teams-opt"]') && await pg.isEnabled('[data-testid="f18-min-parallel"]'), 'teams and minimize-parallel checkboxes are enabled on Spider');
  await pg.check('[data-testid="f18-teams-opt"]'); await pg.check('[data-testid="f18-min-parallel"]');
  ok(await pg.isChecked('[data-testid="f18-teams-opt"]') && await pg.isChecked('[data-testid="f18-min-parallel"]'), 'teams and minimize-parallel tick');
  await pg.click('[data-testid="f18"] [data-testid="tab-prio"]');
  await pg.waitForSelector('[data-testid="f18-phase-opt"]');
  await pg.check('[data-testid="f18-phase-opt"]'); await pg.check('[data-testid="f18-eff-opt"]');
  ok(await pg.isChecked('[data-testid="f18-phase-opt"]') && await pg.isChecked('[data-testid="f18-eff-opt"]'), 'phase priority and effective priority tick');
  ok(await pg.isVisible('[data-testid="f18-eff"]') && await pg.isVisible('[data-testid="f18-phase"]'), 'effective-priority and phase tables render');
  await shot('f18-prio');

  console.log('Level with the limit');
  await pg.click('[data-testid="tab-method"]');
  await pg.click('[data-testid="f18-m-advanced"] input');
  await pg.click('[data-testid="f18-level"]');
  await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 15000 });
  const d = await delayB();
  ok(d && d.kind === 'limit' && d.res === 'fund' && d.text === 'limit fund reached: waits 7 d', 'B delay reason: ' + (d && d.text));
  const saved = await app(() => { const o = window.__wsApp.project.ext.F18; return { teams: o.teams, phase: o.phasePriority, eff: o.effectivePriority, par: o.minimizeParallel, lim: o.limits.length }; });
  ok(saved.teams && saved.phase && saved.eff && saved.par && saved.lim === 1, 'Level saved the record with teams, phase, effective priority, minimize-parallel and the limit: ' + JSON.stringify(saved));
  await shot('f18-result');

  console.log('F53 why-trace');
  await winOpen('F53', { id: 'B', field: 'start' });
  await pg.waitForSelector('[data-testid="why-panel"]');
  const reason = await pg.getAttribute('[data-testid="why-panel"]', 'data-reason');
  ok(reason === 'limit', 'the trace reason of B is limit: ' + reason);
  const resLine = await text('[data-testid="why-res-line"]');
  ok(/limit fund reached/.test(resLine) && /→/.test(resLine), 'the resource line names the limit and a period: ' + resLine);
  const formula = await text('[data-testid="why-formula"]');
  ok(/max\( precedence .*, resource free .* \) = /.test(formula), 'formula line reads max(precedence, resource free) = start: ' + formula);
  await shot('f53-why');
  await pg.selectOption('[data-testid="f53-activity"]', 'C');
  ok(await pg.getAttribute('[data-testid="why-panel"]', 'data-reason') !== 'limit', 'C (fills week 1) is not limit-delayed');

  const cnt = async (k) => Number((await text('[data-testid="f53-count-' + k + '"]')).replace(/\D+/g, ''));
  ok(await cnt('limit') === 1 && (await cnt('resource') + await cnt('limit') + await cnt('link') + await cnt('constraint') + await cnt('empty')) === 3, 'the reason-of-delay summary counts the limit delay and adds up to 3 activities');
  await pg.click('[data-testid="f53-tab-reasons"]').catch(() => {});
  ok(/limit · fund/.test(await text('[data-testid="f53-reason-B"]').catch(() => '')), 'the reason-of-delay list names the limit for B');

  console.log('Save version and reload');
  await app(() => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(800);
  await pg.reload();
  await pg.waitForSelector('.gtop');
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 20000 }).catch(() => {});
  const after = await app(() => { const p = window.__wsApp.project; return p && p.ext && p.ext.F18 ? { lim: p.ext.F18.limits.map(l => l.id + ':' + l.periods.length), label: window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.label } : null; });
  ok(after && after.lim.join() === 'fund:2', 'after the reload the limit and both periods are still there: ' + JSON.stringify(after));
  await winOpen('F18');
  await pg.waitForSelector('[data-testid="f18"]');
  await pg.click('[data-testid="f18"] [data-testid="tab-sched"]');
  ok(await pg.isVisible('[data-testid="f18-lim-fund"]'), 'and the window lists it');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 15000 });
  const d2 = await delayB();
  ok(d2 && d2.kind === 'limit', 'a re-run on the reopened version still delays B by the limit');

  console.log('keys');
  await pg.mouse.click(5, 5);
  await app(() => window.__wsApp.wsApi().prefs('F71').set('fav', 'recalc_and_report'));   // S-05: F10 runs the starred script in the console (F71), so it needs a favourite
  await pg.keyboard.press('F10');
  await pg.waitForSelector('[data-testid="f71"]', { timeout: 5000 }).catch(() => {});
  ok(await pg.isVisible('[data-testid="f71"]'), 'F10 opens the script console (F71) with a starred script (S-05)');
  await pg.mouse.click(5, 5);
  await pg.keyboard.press('Alt+r');
  await pg.waitForSelector('[data-testid="f32"]', { timeout: 5000 }).catch(() => {});
  ok(await pg.locator('[data-testid="f32"]').count() > 0, 'Alt+R opens the formulas window (F32)');
  await shot('keys');
} catch (e) { console.log('  ✗ script error: ' + (e && e.message || e).split('\n')[0]); fails++; if (SHOTS) await pg.screenshot({ path: SHOTS + '/error.png' }).catch(() => {}); }

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
