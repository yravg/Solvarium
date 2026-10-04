// UI smoke of the F47 Audience tab (RPT-001, 002, 003, 006) and the F66 QSRA chart (QSR-004, QSR-008) through the workspace dev harness, and the QSRA report of the chat (QSR-013) on the app. No client data.
// Usage: UI_URL=http://localhost:33185 node scripts/test-pl2-reports-ui.mjs      (npx vite --port 33185 first)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33185';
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
const openWin = async (fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 30000 });
  await pg.waitForSelector(T(fid.toLowerCase()), { timeout: 30000 });
};

try {
  console.log('F47 Audience tab');
  await openWin('F47', { tab: 'audience' });
  await pg.waitForSelector(T('f47a-report'), { timeout: 20000 });
  ok(await pg.isVisible(T('f47a-sec-decision')) && await pg.isVisible(T('f47a-sec-moved')) && await pg.isVisible(T('f47a-sec-caused')), 'the PMO report shows decision, what moved and what caused it');
  ok(/forecast finish/i.test(await text('f47a-line-moved-0')) && / · /.test(await text('f47a-line-moved-0')), 'a statement shows its text and its basis', await text('f47a-line-moved-0'));
  ok(await pg.locator(T('f47a-sec-gantt') + ' svg').count() === 1 && await pg.locator(T('f47a-sec-kpi') + ' table').count() === 1, 'the Gantt snapshot and the KPI table are embedded');
  await pg.selectOption(T('f47a-tpl'), 'starter:board');
  ok(!(await pg.isVisible(T('f47a-sec-gantt'))) && await pg.locator(T('f47a-sec-moved') + ' [data-testid^="f47a-line-"]').count() <= 2, 'the board template: no Gantt, at most two statements per section');
  await pg.fill(T('f47a-name'), 'Steering group');
  await pg.selectOption(T('f47a-aud'), 'custom');
  await pg.click(T('f47a-pick-kpi'));
  await pg.click(T('f47a-save'));
  ok(/Steering group/.test(await text('f47a-msg-good')) && (await pg.inputValue(T('f47a-tpl'))) === 'aud:steering group', 'the team saves a custom template and the report switches to it');
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F47A.templates.length) === 1, 'the template is kept on the project');
  await pg.fill(T('f47a-name'), '');
  await pg.click(T('f47a-save'));
  ok(await pg.isVisible(T('f47a-msg-bad')), 'a template without a name is refused with a message');
  await pg.fill(T('f47a-dec-title'), 'Crane type');
  await pg.fill(T('f47a-dec-first'), '2026-01-05');
  await pg.fill(T('f47a-dec-rate'), '1500');
  await pg.click(T('f47a-dec-add'));
  ok(/pending/.test(await text('f47a-dec-D1')) && /≈/.test(await text('f47a-dec-D1')) && /^1 pending/i.test(await text('f47a-dec-sum')), 'a decision is tracked: pending, with its age and the estimated cost of waiting', await text('f47a-dec-D1'));
  await pg.fill(T('f47a-dec-approved-D1'), '2026-01-15');
  ok(/approved/.test(await text('f47a-dec-D1')) && /10 d/.test(await text('f47a-dec-D1')) && /15,000/.test(await text('f47a-dec-D1')) && /^0 pending/i.test(await text('f47a-dec-sum')), 'the approved date closes it: 10 d, 15,000', await text('f47a-dec-D1'));
  await pg.click(T('f47a-src-moved-0'));
  ok(await pg.evaluate(() => window.__wsApp.state.tab) === 'gantt', 'Source opens the basis of the statement (the Gantt)');

  console.log('F66 QSRA chart and removal grouping');
  await openWin('F66', { tab: 'risks' });
  const acts = await pg.evaluate(() => { const c = window.__wsApi.cpm(); return window.__wsApp.project.activities.filter(a => a.dur > 0 && c.TF[a.id] === 0).map(a => a.id); });
  const set = async (id, v) => { await pg.fill(T(id), String(v)); await pg.press(T(id), 'Enter'); };
  for (const [id, type, act, post] of [['R1', 'Supply', acts[0], 5], ['R2', 'Ground', acts[1], null], ['R3', '', acts[acts.length - 1], null]]) {
    await set('f66-ev-id', id); await set('f66-ev-type', type); await set('f66-ev-acts', act); await set('f66-ev-prob', 60);
    if (post != null) await set('f66-ev-post', post);
    await pg.click(T('f66-ev-add'));
    await pg.waitForSelector(T('f66-ev-' + id));
  }
  ok(/Supply/.test(await text('f66-ev-R1')) && (await pg.evaluate(() => window.__wsApp.project.ext.F66.events.map(e => [e.type, e.postProb]))).join() === 'Supply,5,Ground,,,', 'a risk is stored with its type and its probability after mitigation', await text('f66-ev-R1'));
  await pg.click(T('f66-run'));
  await pg.waitForSelector(T('f66-cdf'), { timeout: 60000 });
  const wdOf = async (k) => +(/(-?\d+) wd/.exec(await text('f66-cdf-m-' + k)) || [])[1];
  const det = await wdOf('det'), pre90 = await wdOf('pre90'), post90 = await wdOf('post90');
  ok(/Deterministic/.test(await text('f66-cdf-m-det')) && /Pre P90/.test(await text('f66-cdf-m-pre90')) && /Post P90/.test(await text('f66-cdf-m-post90')) && det <= post90 && post90 < pre90, 'the chart shows Deterministic, Pre P90 and Post P90; mitigation brings P90 forward', [det, pre90, post90].join());
  ok(await pg.locator(T('f66-cdf-pre')).count() === 1 && await pg.locator(T('f66-cdf-post')).count() === 1 && await pg.locator('[data-testid^="f66-cdf-line-"]').count() === 3, 'two curves and three marker lines are drawn');
  await pg.check(T('f66-cdf-density'), { force: true });
  ok(await pg.locator(T('f66-cdf-bars') + ' rect').count() > 2, 'Density draws the bars of both runs');
  await pg.check(T('f66-cdf-zoom-tail'), { force: true });
  ok(/outside the zoom/.test(await text('f66-cdf-m-det')) && await pg.locator(T('f66-cdf-line-det')).count() === 0 && await pg.locator(T('f66-cdf-line-pre90')).count() === 1, 'zoom to the tail: the deterministic marker is outside and says so');
  await pg.check(T('f66-cdf-view-grid'), { force: true });
  ok(await pg.locator(T('f66-cdf-grid') + ' tbody tr').count() === 9 && new RegExp('^P90 ' + pre90 + ' wd ' + post90 + ' wd').test(await text('f66-cdf-row-90')) && !(await pg.isVisible(T('f66-cdf'))), 'Grid shows the percentiles of both runs instead of the chart', await text('f66-cdf-row-90'));
  await pg.click(T('f66-removal-run'));
  await pg.waitForSelector(T('f66-rm-ALL'), { timeout: 60000 });
  ok(await pg.locator('[data-testid^="f66-grp-"]').count() === 0, 'no grouping: a plain list');
  await pg.check(T('f66-group-type'), { force: true });
  const order = await pg.locator(T('f66-removal') + ' tbody tr').evaluateAll(rs => rs.map(r => r.dataset.testid.replace(/^f66-(grp|rm)-/, '')));
  ok(order.join() === 'Ground,R2,Supply,R1,none,R3,ALL' && /No type/i.test(await text('f66-grp-none')), 'by type: a header per type, the risks without a type after them, all risks removed last', order.join());

  console.log('QSRA agent report in the chat (QSR-013)');
  await pg.goto(BASE);
  // the App class instance, through the React fiber of the root (as scripts/test-pl2-agent-ui.mjs)
  await pg.waitForFunction(() => {
    const root = document.getElementById('root'), k = root && Object.keys(root).find(x => x.startsWith('__reactContainer$'));
    let f = k && root[k]; const seen = [];
    while (f) { if (f.stateNode && f.stateNode.agentAnalysis) { window.__app = f.stateNode; return f.stateNode.state.ready; } f = f.child || (seen.push(f), f.sibling) || null; }
    return false;
  }, null, { timeout: 60000 });
  await pg.evaluate(() => window.__app.initDataset('j30', false));
  await pg.waitForFunction(() => window.__app.state.ready && window.__app.state.datasetKey === 'j30' && window.__app.project, null, { timeout: 60000 });
  await pg.evaluate(() => { const p = window.__app.project, inputs = {}; for (const a of p.activities) if (a.dur > 0) inputs[a.id] = { o: a.dur, ml: a.dur, p: a.dur + 3, dist: 'tri' }; return new Promise(res => window.__app.setState(s => ({ an: { ...s.an, risk: { ...(s.an.risk || {}), inputs, iterations: 1000 } } }), res)); });
  const rep = await pg.evaluate(async () => { const r = await window.__app.agentAnalysis('Give me the QSRA report with the P80 finish', null); return r ? r.text : ''; });
  ok(['**What changed**', '**Impact on the decision**', '**Assumptions to check**', '**Follow-up actions**'].every(h => rep.includes(h)) && /P80 finish \d\d\/\d\d\/\d{4}, \d+ d later than the deterministic finish/.test(rep) && /critical in \d+ % of iterations/.test(rep), 'the chat answers a QSRA report request with the four parts, from a run made in the turn', rep.slice(0, 400));

  console.log('Agent tab: constraint by prompt, Accept into the current draft, thread tags (ADM-002, AST-005, AST-012)');
  await pg.evaluate(() => { localStorage.setItem('airl.rail.agent-right', '0'); window.__app.setState({ tab: 'agent' }); });
  const sendAnd = async (q, btn) => {
    await pg.evaluate((t) => { window.__app.agentSend(t); }, q);
    await pg.waitForFunction(() => !window.__app.state.agent.busy && window.__app.state.agent.msgs.some(x => x.proposal && x.proposal.status === 'pending'), null, { timeout: 30000 });
    await pg.locator('[data-testid="' + btn + '"]').last().click();
    await pg.waitForFunction(() => { const m = window.__app.state.agent.msgs; return m.every(x => !x.proposal || x.proposal.status !== 'pending'); }, null, { timeout: 30000 });
    return pg.evaluate(() => ({ n: (window.__app.scenarios || []).length, active: window.__app.activeScenarioId, names: (window.__app.scenarios || []).map(s => s.name),
      j5: window.__app.project.activities.find(a => a.id === 'J5'), es5: window.__app.baseline.ES.J5, last: window.__app.state.agent.msgs.at(-1).scenarioLine,
      scJ5: ((window.__app.scenarios || []).find(s => s.id === window.__app.activeScenarioId) || { project: { activities: [] } }).project.activities.find(a => a.id === 'J5') || null }));
  };
  const d0 = await pg.evaluate(() => window.__app.project.activities.find(a => a.id === 'J5').dur);
  const a1 = await sendAnd('Set #J5 to start no earlier than day 30', 'agent-accept-draft');
  ok(a1.n === 0 && a1.j5.cstr && a1.j5.cstr.type === 'SNET' && a1.j5.cstr.day === 30 && a1.es5 >= 30 && a1.last === 'Current draft', 'constraint by prompt, accepted into the current draft: J5 holds SNET day 30, no scenario was made', JSON.stringify([a1.n, a1.j5.cstr, a1.es5, a1.last]));
  const a2 = await sendAnd('Add 2 days to the duration of #J5', 'agent-accept');
  ok(a2.n === 1 && a2.active && a2.j5.dur === d0 + 2 && a2.last === a2.names[0], 'Accept: a new scenario named from the request is open', JSON.stringify([a2.n, a2.names, a2.j5.dur]));
  const a3 = await sendAnd('Add 3 days to the duration of #J5', 'agent-accept-draft');
  ok(a3.n === 1 && a3.active === a2.active && a3.names[0] === a2.names[0] && a3.j5.dur === d0 + 5 && a3.scJ5 && a3.scJ5.dur === d0 + 5 && a3.last === a2.names[0], 'Into current draft: the open scenario takes the edit, same name, still one scenario', JSON.stringify([a3.n, a3.names, a3.j5.dur, a3.scJ5 && a3.scJ5.dur, a3.last]));
  const tagIn = pg.locator('[data-testid="agent-history"] input.hist-tags');
  await tagIn.fill('Claim, Recovery plan, claim');
  await tagIn.blur();
  await pg.waitForFunction(() => { const a = window.__app; const s = a.sessions.get(a.state.agent.sessionId); return s && (s.tags || []).length === 2; }, null, { timeout: 10000 });
  ok(await tagIn.inputValue() === 'claim, recovery plan', 'tags typed on the open thread are stored and shown normalised', await tagIn.inputValue());
  await pg.evaluate(() => window.__app.agentSessionNew());
  await pg.waitForFunction(() => /#claim #recovery plan/.test(document.querySelector('[data-testid="agent-history"]').textContent), null, { timeout: 10000 });
  await pg.locator('[data-testid="agent-history"] input.rail-filter').fill('#recovery');
  ok(await pg.locator('[data-testid="agent-history"] .hist-row').count() === 1, 'the history search finds the thread by its tag');
  await pg.locator('[data-testid="agent-history"] input.rail-filter').fill('no such tag');
  ok(await pg.locator('[data-testid="agent-history"] .hist-row').count() === 0, 'and nothing for an unknown tag');
  ok(errors.length === 0, 'no page error', errors.join(' | '));
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
