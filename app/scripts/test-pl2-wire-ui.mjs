// UI smoke of the pl2-wire rows on the real app: SCN-003 (chat -> scenarios + table), CMP-001 (F80 compare two), OPT-005 (F80 levers), OPT-002 (progress
// overlay + Cancel), TLC-004 / TLC-010 ("make TL chart" in chat, report with the chart).
// Usage: npx vite --port 33187 & UI_URL=http://localhost:33187 node scripts/test-pl2-wire-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33187';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
await pg.addInitScript(() => localStorage.setItem("solv.plannerOnboarding.v1", JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (f, sel) => { await pg.goto(BASE + '/ws-harness.html?f=' + f); await pg.waitForSelector(sel, { timeout: 30000 }); await pg.waitForTimeout(500); };
const click = (sel) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) throw new Error('no ' + q); e.click(); }, sel);
const text = (sel) => pg.evaluate((q) => { const e = document.querySelector(q); return e ? e.textContent : null; }, sel);
const send = async (msg) => {
  const before = await pg.evaluate(() => window.__wsApp.state.agent.msgs.length);
  await pg.evaluate((m) => { window.__wsApp.agentSend(m); }, msg);
  await pg.waitForFunction((n) => { const a = window.__wsApp.state.agent; return !a.busy && a.msgs.length >= n + 2; }, before, { timeout: 30000 });
  return pg.evaluate(() => { const m = window.__wsApp.state.agent.msgs.slice(-1)[0]; return { text: m.text, warn: !!m.warn, skillRun: m.skillRun || null, scenarios: m.scenarios || null }; });
};

console.log('SCN-003 chat builds several scenarios');
await open('F80', '[data-testid=f80]');
const r = await send('Compare: add 10% to the duration of all #concrete activities vs add 40% to the duration of all #concrete activities');
const sc = await pg.evaluate(() => window.__wsApp.scenarios.map(s => ({ id: s.id, name: s.name, creator: s.creator })));
ok(sc.length === 2 && sc.every(s => s.creator === 'agent') && r.scenarios && r.scenarios.length === 2, 'SCN-003: one chat prompt made two scenarios');
ok(/\| Scenario \| Finish \| Change \(days\) \| Cost \|/.test(r.text) && r.text.split('\n').filter(l => l.startsWith('|')).length === 5, 'and the reply carries the comparison table');
await pg.waitForSelector('[data-testid=f80-list] tbody tr:nth-child(2)', { timeout: 10000 });
ok((await pg.$$('[data-testid=f80-list] tbody tr')).length === 2, 'the scenarios are listed in F80');

console.log('CMP-001 compare any two schedules in F80');
await click('[data-testid=f80-cmp-' + sc[0].id + ']'); await click('[data-testid=f80-cmp-' + sc[1].id + ']');
await pg.waitForSelector('[data-testid=f80-two-kpi]', { timeout: 10000 });
const overlay=pg.getByTestId('pair-timeline');await overlay.locator('summary').click();
const visibleRows=await overlay.locator('tbody tr').count();
ok(visibleRows===30 && await overlay.locator('[data-kind=milestone]').count()>=4,'two scenario paths with milestone diamonds');
const geometry=await overlay.locator('tbody tr').evaluateAll(rows=>rows.map(row=>Array.from(row.querySelectorAll('[data-kind=task]'),b=>b.style.left+'/'+b.style.width)));
ok(geometry.some(([a,b])=>a&&b&&a!==b),'scenario geometry differs on the same axis');
await overlay.getByRole('checkbox').check();ok(await overlay.locator('tbody tr').count()>0 && await overlay.locator('tbody tr').count()<visibleRows,'changed-only overlay');
if(process.env.SHOTS_DIR) await overlay.screenshot({path:process.env.SHOTS_DIR+'/scenario-pair.png'});
await overlay.locator('summary').click();
const kpi = await pg.evaluate(() => [...document.querySelectorAll('[data-testid=f80-two-kpi] tbody tr')].map(tr => [...tr.children].map(td => td.textContent)));
ok(kpi.length === 3 && /Finish/.test(kpi[0][0]) && /Cost/.test(kpi[1][0]) && /Effort/.test(kpi[2][0]), 'CMP-001: KPI diff shows finish, cost and effort');
ok(/^\+\d/.test(kpi[0][3]) && /^\+\d/.test(kpi[2][3]) && Number(kpi[2][2]) > Number(kpi[2][1]), 'the 40% scenario is later and takes more effort than the 10% one (' + kpi[0][3] + ' days, ' + kpi[2][3] + ' resource-days)');
ok(/Critical path: joined .*; left .*; \d+ activities critical in both/.test(await text('[data-testid=f80-two-crit]')), 'critical path diff on screen: ' + (await text('[data-testid=f80-two-crit]')));
ok((await pg.$$('[data-testid=f80-two-shifts] tbody tr')).length > 0, 'activity table of date shifts on screen');
await click('[data-testid=f80-cmp-' + sc[1].id + ']');
await click('[data-testid=f80-row-' + sc[0].id + '] button'); await pg.waitForTimeout(300);
ok(/Compare Open schedule with /.test(await text('[data-testid=f80]')), 'a selected scenario is compared with its parent');

console.log('OPT-005 levers screen');
await click('[data-testid=tab-lev]'); await pg.waitForSelector('[data-testid=f80-lev-softLinks]');
await pg.fill('[data-testid=f80-lev-softLinks]', 'A1 > A2, ZZ>A9'); await pg.fill('[data-testid=f80-lev-scaleResources]', 'LAB, NOPE');
const pair = await pg.evaluate(() => { const a = window.__wsApp, c = a.baseline, w = a.project.activities.filter(x => x.dur > 0); for (const x of w) for (const y of w) if (x.id < y.id && c.S[x.id] < c.F[y.id] && c.S[y.id] < c.F[x.id]) return [x.id, y.id]; });
await pg.fill('[data-testid=f80-lev-exclusion]', pair.join(', ') + ', NOPE; ' + pair[0]);
await click('[data-testid=f80-lev-save]'); await pg.waitForTimeout(400);
ok(JSON.stringify(await pg.evaluate(() => window.__wsApp.project.ext.OPT.exclusion.map(g => g.ids))) === JSON.stringify([pair]) && (await text('[data-testid=f80-lev-n-exclusion]')) === '1', 'OPT-006: an exclusion group is saved on the schedule (' + pair.join(' / ') + ')');
const lev = await pg.evaluate(() => window.__wsApp.project.ext.OPT.levers);
ok(JSON.stringify(lev) === JSON.stringify({ modeChange: [], softLinks: ['A1>A2'], scaleResources: ['LAB'] }), 'OPT-005: levers saved on the schedule, unknown ids dropped: ' + JSON.stringify(lev));
ok((await text('[data-testid=f80-lev-n-softLinks]')) === '1' && (await text('[data-testid=f80-lev-n-modeChange]')) === 'any' && (await pg.inputValue('[data-testid=f80-lev-softLinks]')) === 'A1>A2', 'the screen shows what was kept');
await click('[data-testid=tab-scn]'); await click('[data-testid=f80-optimise]');
await pg.waitForFunction(() => window.__wsApp.scenarios.length === 3, null, { timeout: 30000 });
const gone = await pg.evaluate(() => { const a = window.__wsApp, hard = (p) => p.activities.flatMap(x => x.preds.filter(l => !l.soft).map(l => l.id + '>' + x.id)), now = hard(a.scenarios[2].project); return hard(a.project).filter(k => !now.includes(k)); });
ok(gone.every(k => k === 'A1>A2'), 'Optimize as scenario relaxes no link outside the levers (relaxed: ' + (gone.join(', ') || 'none') + ')');
const apart = await pg.evaluate(([x, y]) => { const a = window.__wsApp, p = a.scenarios[2].project, c = a.E.solveCPM(p.calendars ? p : { ...p, calendars: a.project.calendars }); return c.ok && !(c.S[x] < c.F[y] && c.S[y] < c.F[x]); }, pair);
ok(apart, 'and the optimised scenario never works the two at the same time');

console.log('OPT-002 progress overlay and Cancel');
await pg.evaluate(() => { const a = window.__wsApp; a.setState(s => ({ tweaks: { ...(s.tweaks || {}), saIterations: 200000 } }), () => a.runOptimize()); });
await pg.waitForSelector('[data-testid=opt-overlay]', { timeout: 15000 });
await pg.waitForFunction(() => /[1-9]/.test(document.querySelector('[data-testid=opt-overlay-tried]').textContent), null, { timeout: 15000 });
const ov = { tried: await text('[data-testid=opt-overlay-tried]'), imp: await text('[data-testid=opt-overlay-improved]'), best: await text('[data-testid=opt-overlay-best]') };
ok(/Solutions tried: [\d,]+ of 200,000/.test(ov.tried) && /Improvements found: \d+/.test(ov.imp) && /Best so far: \d+/.test(ov.best) && !!(await pg.$('[data-testid=opt-overlay-spark] polyline')), 'OPT-002: overlay shows ' + ov.tried + ' · ' + ov.imp + ' · ' + ov.best + ' and the sparkline');
await click('[data-testid=opt-overlay-cancel]');
await pg.waitForFunction(() => !document.querySelector('[data-testid=opt-overlay]'), null, { timeout: 10000 });
const kept = await pg.evaluate(() => { const a = window.__wsApp; return { phase: a.state.anim.phase, iter: a._opt ? a._opt.iter : -1, ok: !!(a.leveled && a.leveled.ok), same: a.E.airl(a.project, a.order).makespan === a.leveled.makespan }; });
ok(kept.phase !== 'searching' && kept.iter < 200000 && kept.ok && kept.same, 'Cancel stops the search after ' + kept.iter + ' candidates and keeps the best plan (replays through airl)');
await pg.evaluate(() => window.__wsApp.setState(s => ({ tweaks: { ...(s.tweaks || {}), saIterations: undefined } })));

console.log('TLC-004 / TLC-010 make TL chart from the chat');
const no = await send('make TL chart');
ok(no.warn && /records no position/.test(no.text), 'TLC-004: no position data: the agent asks, draws nothing');
await pg.evaluate(() => { const a = window.__wsApp, p = a.project; window.__wsApi.commit({ ...p, activities: p.activities.map((x, i) => (i > 3 && i < 16 ? { ...x, name: x.name + ' Span ' + ((i % 4) + 1) } : x)) }, 'Span names'); });
await pg.waitForTimeout(400);
const tl = await send('make a TL chart from chainage 0 to 400 in 4 spans');
const charts = await pg.evaluate(() => ((window.__wsApp.project.ext || {}).TLC || { charts: [] }).charts.map(c => ({ id: c.id, name: c.name, n: c.activities.length })));
ok(charts.length === 1 && charts[0].n === 12 && /saved as a new chart/.test(tl.text) && /\| Activity \| Position from \|/.test(tl.text) && /Left off \(\d+\)/.test(tl.text), 'TLC-004: the chat saves a new chart and shows the mapping and the exclusions (' + (charts[0] || {}).name + ')');
await send('make a TL chart from chainage 0 to 400 in 4 spans');
const two = await pg.evaluate(() => window.__wsApp.project.ext.TLC.charts.map(c => c.name));
ok(two.length === 2 && two[0] === charts[0].name && two[1] !== two[0], 'a second request saves another chart; the first is not overwritten');
const svg = tl.skillRun ? await pg.evaluate((md) => { const m = /\(data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)\)/.exec(md); return m ? decodeURIComponent(escape(atob(m[1]))) : ''; }, tl.skillRun.markdown) : '';
ok(svg.startsWith('<svg') && svg.includes(charts[0].name), 'TLC-010: the report of the reply embeds the chart as SVG');

console.log('SCN-002 scenario switcher in the breadcrumb');
await pg.evaluate(()=>window.__wsApp.setState({tab:"gantt"}));
await pg.waitForSelector('[data-testid=wq-bc-scenario]', { timeout: 10000 });
await click('[data-testid=wq-bc-scenario]'); await pg.waitForSelector('[data-testid=wq-cm]');
ok((await pg.$$('[data-testid=wq-cm] [role=menuitem]')).length === 3 && (await text('[data-testid=wq-cm-title]')) === 'Schedule', 'SCN-002: the breadcrumb lists the scenarios in the schedule menu');
await click('[data-testid="wq-cm-s' + sc[1].id + '"]');
await pg.waitForFunction((id) => window.__wsApp.activeScenarioId === id, sc[1].id, { timeout: 10000 });
const sw = await pg.evaluate((id) => { const a = window.__wsApp, s = a.scenarios.find(x => x.id === id); return { same: JSON.stringify(a.project.activities.map(x => x.dur)) === JSON.stringify(s.project.activities.map(x => x.dur)), name: s.name }; }, sc[1].id);
await pg.waitForFunction((n) => document.querySelector('[data-testid=wq-bc-scenario]').textContent.includes(n), sw.name, { timeout: 10000 });
ok(sw.same, 'picking one makes it the schedule on screen and the breadcrumb names it (' + sw.name + ')');

console.log('BLK-006 a large Accept streams in live');
const big = () => pg.evaluate(() => new Promise((res) => {
  const a = window.__wsApp, ids = a.project.activities.slice(1, 11).map(x => x.id), edits = [];
  for (let i = 0; i < 600; i++) edits.push({ activityId: ids[i % 10], field: 'duration', after: 3 + (i % 7) });
  a.agentPush({ role: 'agent', text: '600 edits', chips: [], mode: 'rules', proposal: { status: 'pending', summary: '600 edits', scenarioName: 'Six hundred', edits, rows: [] } });
  setTimeout(() => { const t = a.state.agent.msgs.slice(-1)[0].t; window.__durs = a.project.activities.map(x => x.dur).join(); window.__seen = new Set(); a.agentDecide(t, true); res(t); }, 100);
}));
const nSc = await pg.evaluate(() => window.__wsApp.scenarios.length);
await big();
await pg.waitForSelector('[data-testid=edit-stream]', { timeout: 10000 });
await pg.waitForFunction(() => /Applying edits: \d+ of 600/.test(document.querySelector('[data-testid=edit-stream]').textContent), null, { timeout: 10000 });
await click('[data-testid=edit-stream-cancel]');
await pg.waitForFunction(() => !document.querySelector('[data-testid=edit-stream]'), null, { timeout: 10000 });
const can = await pg.evaluate(() => { const a = window.__wsApp; return { same: a.project.activities.map(x => x.dur).join() === window.__durs, status: a.state.agent.msgs.slice(-1)[0].proposal.status, n: a.scenarios.length }; });
ok(can.same && can.status === 'pending' && can.n === nSc, 'BLK-006: progress bar while the edits arrive; Cancel puts the schedule back and leaves the proposal pending');
const t2 = await big();
await pg.waitForFunction((t) => { const a = window.__wsApp, d = document.querySelector('[data-testid=edit-stream]'); if (d) window.__seen.add(d.firstChild.textContent + '|' + a.project.activities.map(x => x.dur).join()); return a.state.agent.msgs.find(m => m.t === t).proposal.status === 'accepted'; }, t2, { timeout: 20000, polling: 'raf' });
const acc = await pg.evaluate(() => { const a = window.__wsApp; return { seen: [...window.__seen].length, n: a.scenarios.length, name: a.scenarios.slice(-1)[0].name, changed: a.project.activities.map(x => x.dur).join() !== window.__durs, bar: !!document.querySelector('[data-testid=edit-stream]') }; });
ok(acc.seen >= 3 && acc.n === nSc + 1 && acc.name === 'Six hundred' && acc.changed && !acc.bar, 'the schedule on screen changes step by step (' + acc.seen + ' states seen), then the set is accepted as one scenario');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
