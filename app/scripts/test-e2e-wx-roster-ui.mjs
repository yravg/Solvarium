// Recorded browser QA of the weather-risk Monte Carlo what-if (T-04-08) and the agent roster / @ mentions (T-04-06).
// UI_URL=http://localhost:33150 SHOT_DIR=<dir> node [--import ./scripts/qa-record-preload.mjs] scripts/test-e2e-wx-roster-ui.mjs
import { runFlow, tab } from './e2e-lib.mjs';
const shots = process.env.SHOT_DIR || '.';
const composer = '[data-testid="agent-composer"] [contenteditable="true"]';
const OWNER = "What if there's weather risk and can be down time around 10% for the overall schedule";
await runFlow('wx-roster', async (pg, ok) => {
  const shot = (n) => pg.screenshot({ path: shots + '/' + n + '.png' });
  const send = async (text) => { const b = pg.locator(composer).first(); await b.waitFor({ timeout: 15000 }); await b.fill(text); await b.press('Enter'); };
  const body = () => pg.evaluate(() => document.body.innerText);

  // 1. owner sentence -> Monte Carlo what-if reply
  await tab(pg, 'Agent');
  await shot('01-agent-tab');
  await send(OWNER);
  await pg.waitForFunction(() => /SolvaRisk, Monte Carlo/.test(document.body.innerText), null, { timeout: 60000 });
  const t = await body();
  ok(/P50/.test(t) && /P80/.test(t) && /P90/.test(t), 'reply has the P50 / P80 / P90 table');
  ok(/Baseline \(deterministic CPM\)/.test(t), 'reply states the deterministic baseline');
  ok(/nothing to Accept/.test(t), 'reply says the schedule on screen is unchanged (nothing to Accept)');
  ok(/triangular/i.test(t) && /seed 42/.test(t), 'assumptions stated: triangular, seed 42');
  ok(!(await pg.locator('[data-testid="agent-accept"]').count()), 'no Accept button: a risk run proposes no edit');
  await shot('02-mc-whatif-reply');

  // 2. Show criticality chip -> Gantt colouring on
  await pg.getByRole('button', { name: 'Show criticality', exact: true }).first().click();
  await tab(pg, 'Gantt');
  const toggle = pg.locator('[data-testid="gantt-crit-toggle"]');
  await toggle.waitFor({ timeout: 15000 });
  ok((await toggle.getAttribute('aria-pressed')) === 'true', 'Show criticality turned the Gantt Risk criticality (MC) toggle on');
  await shot('03-gantt-risk-criticality');

  // 3. old deterministic path must not regress
  await tab(pg, 'Agent');
  await send('30% monsoon downtime on the HLV');
  await pg.waitForTimeout(2500);
  const t2 = await body();
  ok(!/P50 \/ P80 \/ P90[\s\S]*30%/.test(t2.split('30% monsoon downtime on the HLV').pop() || ''), 'plain monsoon downtime without risk cues is not a Monte Carlo run');
  await shot('04-deterministic-weather-unchanged');

  // 4. Models tab: Agents card with memory
  await tab(pg, 'Models');
  await pg.getByTestId('models-tab-conn').click();
  const card = pg.locator('[data-testid="models-agents"]');
  await card.waitFor({ timeout: 15000 });
  const handles = await card.getByTestId(/^agent-row-/).evaluateAll(rows => rows.map(row => row.dataset.testid.slice('agent-row-'.length)).sort());
  const approved = ['assurance-agent', 'claims-analyst', 'cost-evm-analyst', 'deltek-acumen-bot', 'editor', 'optimiser', 'report-writer', 'risk-analyst', 'schedule-analyst', 'spider-project-bot'];
  ok(JSON.stringify(handles) === JSON.stringify(approved), 'the roster contains the ten approved AHR02 specialists');
  const specialist = 'deltek-acumen-bot';
  await card.getByTestId('agent-memory-' + specialist).click();
  const mem = await card.getByTestId('agent-memory-body-' + specialist).innerText();
  ok(/bundled knowledge pack/i.test(mem) && /does not keep private host memory/i.test(mem), 'memory explains the bundled knowledge pack and host-memory boundary');
  await card.scrollIntoViewIfNeeded();
  await shot('05-models-agents-card');

  // 5. @ picker and routed reply
  await card.getByTestId('agent-mention-' + specialist).click();
  await pg.waitForFunction(id => (window.__wsApp.state.agent.draft || '').trim() === '@' + id, specialist);
  await pg.getByTestId('settings-back').click();
  if (!(await pg.locator('.ag-main').isVisible())) await tab(pg, 'Agent');
  const box = pg.locator('.ag-main').locator(composer);
  await box.waitFor({ timeout: 10000 });
  await box.fill('@');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle]').nth(2).waitFor({ timeout: 8000 });
  await shot('06-at-picker');
  await box.fill('@deltek');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle="deltek-acumen-bot"]').click();
  await box.pressSequentially(' how do you model weather downtime risk?');
  await box.press('Enter');
  await pg.waitForFunction(() => /Schedule Diagnostics Specialist · memory: knowledge pack v1/.test(document.body.innerText), null, { timeout: 30000 });
  ok(true, '@deltek-acumen-bot reply is labelled with its knowledge pack version');
  await shot('07-agent-reply');
});
