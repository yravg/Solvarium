// UI smoke for the Agent pane of the right dock: the History button (sessions list inside the dock: open, fork, search, new chat, delete) and the
// Suggestions / sync toggle (agent/insights.ts: insights on a project with no agent history, once; default off). Playwright on a SYNTHETIC Spider JSON
// built here (client schedules never enter the repo; the owner checks the same screens by hand on SP Demo/1km_road_*.json).
//
// Usage: node scripts/test-agent-dock-ui.mjs    (npm run dev first; UI_URL for another port)
import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, act, link } from './spider-synth.mjs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const PANE = T('insp-pane-agent');
const spj = (name) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C')],
}))) });

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 940 } });
await ctx.route('**/api/auth/me', route => route.fulfill({ status: 404, body: '' }));
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false, pillHidden: true })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 160)); });
pg.on('dialog', d => d.accept()); // the delete confirmation
const store = (k) => pg.evaluate((key) => localStorage.getItem(key), k);
const count = (sel) => pg.locator(sel).count();
const importProject = async (name) => {
  await openTab(pg, 'Projects');
  await pg.setInputFiles(T('project-import-input'), spj(name));
  await pg.waitForSelector(T('calc-chip') + ', ' + T('parent-prompt'));
  if (await pg.isVisible(T('parent-prompt'))) { await pg.click(T('parent-new')); await pg.waitForSelector(T('calc-chip')); }
  await pg.waitForTimeout(400);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
};
const openAgent = async () => { await openTab(pg, 'Gantt'); await pg.waitForSelector(T('gantt-scroll')); if (!(await pg.isVisible(PANE))) await pg.keyboard.press('Control+Alt+KeyA'); await pg.waitForSelector(PANE + ' ' + T('agent-composer')); };
const generated = async () => { // the generated insights message, or what the pane shows instead
  try { await pg.waitForSelector(PANE + ' ' + T('agent-generated'), { timeout: 30000 }); } catch { ok(false, 'insights message did not appear; pane says: ' + (await pg.innerText(PANE).catch(() => '')).replace(/\s+/g, ' ').slice(-300)); }
};
const thread = () => pg.locator(PANE + ' .dk-chat .m');

await pg.goto(BASE);
await pg.waitForSelector('.gtop');
await pg.evaluate(() => { localStorage.removeItem('airl.agent.sessions.v1'); localStorage.setItem('airl.agent.insights.v1', '{"on":false}'); }); // the first look is on by default (agent/firstLookOn.ts); this smoke starts it off
await pg.reload(); await pg.waitForSelector('.gtop');
await importProject('dock-a.json');
await openAgent();

// ---- 1. the two header buttons
console.log('header buttons');
const hist = PANE + ' ' + T('agent-dock-history'), sync = PANE + ' ' + T('agent-dock-insights');
ok(await count(hist) === 1 && await count(sync) === 1, 'the Agent pane header has a History button and a Suggestions / sync button');
ok(!!(await pg.getAttribute(hist, 'aria-label')) && !!(await pg.getAttribute(hist, 'title')) && !!(await pg.getAttribute(sync, 'aria-label')) && !!(await pg.getAttribute(sync, 'title')), 'both are labelled (aria-label and tooltip)');
const order = await pg.evaluate(() => [...document.querySelectorAll('[data-testid="insp-pane-agent"] .ws-pan-hd button')].map(b => b.dataset.testid));
ok(order.join() === 'agent-dock-history,agent-dock-insights,insp-pane-close-agent', 'they sit before close: ' + order.join(' '));
ok(await pg.getAttribute(sync, 'aria-pressed') === 'false' && await pg.getAttribute(hist, 'aria-pressed') === 'false', 'both start unpressed (First look switched off for this smoke)');
await pg.waitForTimeout(1200);
ok(await count(PANE + ' ' + T('agent-generated')) === 0 && await store('airl.agent.sessions.v1') === null, 'Suggestions off: nothing is generated, no chat is saved');

// ---- 2. History inside the dock
console.log('history');
await pg.click(PANE + ' ' + T('agent-input'));
await pg.keyboard.type('Show critical path');
await pg.keyboard.press('Enter');
await pg.waitForSelector(PANE + ' >> text=critical activities', { timeout: 20000 });
await pg.waitForSelector(PANE + ' ' + T('agent-send') + ':not([disabled])', { timeout: 20000 });
await pg.click(hist);
await pg.waitForSelector(T('agent-dock-history-list'));
ok(await pg.getAttribute(hist, 'aria-pressed') === 'true', 'History opens the sessions list in the pane (button pressed)');
ok(await count(T('agent-dock-history-list') + ' .hist-row') === 1 && /Show critical path/.test(await pg.innerText(T('agent-dock-history-list') + ' .hist-title')), 'the chat just held is listed under its first question');
ok(await count(PANE + ' ' + T('agent-composer')) === 0, 'while the list is open the composer waits (the same button closes the list)');
await pg.click(T('agent-dock-history-list') + ' .hist-title');
await pg.waitForSelector(PANE + ' ' + T('agent-composer'));
ok(await count(T('agent-dock-history-list')) === 0 && /Show critical path/.test(await pg.innerText(PANE + ' .dk-chat')), 'a row opens that chat in the dock thread and closes the list');
await pg.click(hist);
await pg.getByTestId('agent-dock-history-list').getByRole('button', { name: /^Fork:/ }).click();
await pg.waitForSelector(PANE + ' ' + T('agent-composer'));
await pg.click(hist);
ok(await count(T('agent-dock-history-list') + ' .hist-row') === 2 && /\(fork\)/.test(await pg.innerText(T('agent-dock-history-list'))), 'Fork copies the chat as "(fork)": two chats listed');
await pg.fill(T('agent-dock-history-search'), 'fork');
ok(await count(T('agent-dock-history-list') + ' .hist-row') === 1, 'the search box narrows the list');
await pg.fill(T('agent-dock-history-search'), '');
await pg.click(T('agent-dock-new'));
await pg.waitForSelector(PANE + ' ' + T('agent-composer'));
ok(await count(T('agent-dock-history-list')) === 0 && await thread().count() === 1, 'New starts an empty chat (only the hello bubble) and closes the list');
await pg.click(hist);
await pg.click(T('agent-dock-history-list') + ' .hist-x >> nth=0');
await pg.waitForSelector(T('app-dialog-confirm'));
await pg.click(T('app-dialog-confirm'));
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="agent-dock-history-list"] .hist-row').length === 1);
ok(true, 'the cross deletes a chat (after the confirmation)');
await pg.screenshot({ path: join(process.env.TEMP || tmpdir(), 'agent-dock-history.png') });
await pg.click(hist); // closes the list

// ---- 3. Suggestions on a project that already has history: the click runs the insights once, now
console.log('suggestions');
await pg.click(sync);
await generated();
ok(await pg.getAttribute(sync, 'aria-pressed') === 'true' && (await store('airl.agent.insights.v1')) === '{"on":true}', 'the toggle is pressed and remembered (airl.agent.insights.v1)');
const msg = await pg.innerText(PANE + ' .dk-chat');
ok(/Insights for/.test(msg) && /Critical path|critical/i.test(msg) && /Schedule health/.test(msg) && /Start here/.test(msg), 'the insights message: critical path, health, drag, resources and a start-here line');
ok(await count(PANE + ' ' + T('agent-generated')) === 1 && await count(PANE + ' ' + T('agent-proposal')) === 0, 'one generated message, no proposal: the schedule is not edited');
await pg.click(hist);
ok(/Insights/.test(await pg.innerText(T('agent-dock-history-list'))), 'the generated chat is titled "Insights" in History');
await pg.click(hist);

// ---- 4. a project with no agent history gets the insights by itself, once
console.log('no-history project');
await importProject('dock-b.json');
await openAgent();
await generated();
ok(await count(PANE + ' ' + T('agent-generated')) === 1 && await thread().count() === 2, 'Suggestions on: the new project opens with its insights (hello bubble + one message)');
await openTab(pg, 'Projects'); await openAgent();
await pg.waitForTimeout(1500);
ok(await count(PANE + ' ' + T('agent-generated')) === 1, 'it is not run again once the project has history');

// ---- 5. off does nothing
console.log('suggestions off');
await pg.click(sync);
ok(await pg.getAttribute(sync, 'aria-pressed') === 'false' && (await store('airl.agent.insights.v1')) === '{"on":false}', 'a second click turns it off and remembers it');
await importProject('dock-c.json');
await openAgent();
await pg.waitForTimeout(1800);
ok(await count(PANE + ' ' + T('agent-generated')) === 0 && await thread().count() === 1, 'off: a project with no history stays empty');
await pg.click(PANE + ' ' + T('agent-top-menu') + ' summary'); // the Agent menu card holds the by-hand button
await pg.click(PANE + ' ' + T('agent-insights-run'));
await generated();
ok(await count(PANE + ' ' + T('agent-generated')) === 1, '"Run insights now" in the pane still works by hand');

// ---- 8. S24: who worked on a reply, and the Agent team window from the Agent page
console.log('skedy team');
await openTab(pg, 'Agent');
const COMPOSE = '.ag-main ' + T('agent-input');
await pg.waitForSelector(COMPOSE);
await pg.click(COMPOSE);
await pg.keyboard.type('Show critical path');
await pg.keyboard.press('Enter');
await pg.waitForFunction(() => /steps · .*Schedule Analyst/i.test(document.body.innerText), null, { timeout: 20000 });
ok(/Skedy/.test(await pg.innerText('.ag-msg:last-child .ag-who')), 'the reply is signed Skedy');
ok(await pg.getByRole('button', { name: /^\d+ steps · .*Schedule Analyst/i }).count() >= 1, 'the steps fold names the specialist that worked on it');
await pg.setViewportSize({ width: 1024, height: 768 });
const teamButton = pg.getByTestId('rb-f-F183').filter({ visible: true });
if (!(await teamButton.isVisible())) await pg.getByTestId('rb-overflow').click();
await teamButton.press('Enter');
await pg.waitForSelector(T('f183'));
const team = await pg.getByTestId('f183').getByTestId(/^f183-row-/).evaluateAll(rows => rows.map(row => row.dataset.testid.slice('f183-row-'.length)).sort());
const approved = ['assurance-agent', 'claims-analyst', 'cost-evm-analyst', 'deltek-acumen-bot', 'editor', 'optimiser', 'report-writer', 'risk-analyst', 'schedule-analyst', 'spider-project-bot'];
ok(JSON.stringify(team) === JSON.stringify(approved), 'F183 lists the ten approved AHR02 handles');
ok(/Skedy/.test(await pg.innerText(T('f183-lead'))) && /only skedy answers you/i.test(await pg.innerText(T('f183-rules'))), 'lead and rules are on the window');
ok(await pg.innerText(T('f183-row-schedule-analyst') + ' .c7-chip') === 'T0–T1', 'a tier comes from the tier table');
ok(await pg.evaluate(() => { const w = document.querySelector('[data-testid="f183"]'); return w.scrollWidth <= w.clientWidth + 1; }), 'no sideways scroll at 1024 px');
await pg.focus(T('f183-call-risk-analyst'));
await pg.keyboard.press('Enter');
await pg.waitForFunction(() => /@?risk-analyst|Risk analyst/i.test((document.querySelector('[data-testid="agent-input"]') || {}).innerText || ''), null, { timeout: 5000 });
ok(await count(T('f183')) === 0, 'Call puts the handle in the composer by keyboard and closes the window');
await pg.setViewportSize({ width: 1560, height: 940 });

// ---- 9. S24: agents propose, Skedy merges, you accept. @editor runs the rule engine; the proposal still waits for Accept.
console.log('skedy proposal');
await pg.locator(COMPOSE).fill('@editor Double the duration of #A ');
await pg.waitForTimeout(300); // the # picker closes on the next render; Enter before that picks instead of sending
await pg.keyboard.press('Enter');
const prop = pg.locator('.ag-prop' + T('agent-proposal')).last(); // the Agent page card; the dock shows the same chat with its own card
await prop.waitFor({ timeout: 20000 });
ok(/\d+ Edits proposed/.test(await prop.innerText()) && /Agents propose, Skedy merges, you accept/.test(await pg.locator('.ag-msg').last().innerText()), 'the reply with the proposal shows the rule of the team');
ok(await pg.locator(T('agent-accept')).count() >= 1, 'the edit waits for Accept: the model and the Editor never apply it');
ok(/Editor/.test(await prop.locator('xpath=ancestor::div[contains(@class, "ag-msg")]').locator('.ag-who').innerText()), 'the reply is signed by the agent that was called');
await pg.setViewportSize({ width: 1024, height: 768 });
ok(await prop.evaluate(el => { const h = el.querySelector('.ag-prop-head'); return h.scrollWidth <= h.clientWidth + 1; }), 'the proposal head fits at 1024 px');
await pg.setViewportSize({ width: 1560, height: 940 });

// ---- 10. S23: Ask Skedy to build it, from the empty Time-location chart, runs the real chat request
console.log('skedy chart');
await pg.evaluate(() => window.__wsApp.wsOpen('F72'));
await pg.waitForSelector(T('lob-empty'));
ok(/Nothing is written to the schedule/.test(await pg.innerText(T('lob-empty'))), 'the empty chart says what Skedy will and will not do');
await pg.focus(T('f72-ask-skedy'));
await pg.keyboard.press('Enter');
await pg.waitForFunction(() => /Make a TL chart from this schedule/.test(document.body.innerText) && !document.querySelector('[data-testid="lob-empty"]'), null, { timeout: 15000 });
await pg.waitForFunction(() => /Chart agent/.test(document.body.innerText) || /chart/i.test([...document.querySelectorAll('.ag-msg')].pop().innerText), null, { timeout: 20000 });
ok(await pg.locator('.ag-msg').count() >= 2, 'the request went to Skedy in the chat and the window closed');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'test-agent-dock-ui: all passed');
process.exit(fails ? 1 : 0);
