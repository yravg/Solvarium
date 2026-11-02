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
  await pg.click('[data-testid="models-tab-agents"]'); // the Agents table is a tab of the Models page
  const card = pg.locator('[data-testid="models-agents"]');
  await card.waitFor({ timeout: 15000 });
  ok((await card.locator('[data-testid^="agent-row-"]').count()) === 13, 'Agents card lists 13 agents');
  await card.locator('[data-testid="agent-memory-plan-schedule-bot"]').click();
  const mem = await card.locator('[data-testid="agent-memory-body-plan-schedule-bot"]').innerText();
  ok(/Knowledge pack/.test(mem) && /Does not remember/.test(mem), 'memory explained: pack, version, what it does not remember');
  await card.scrollIntoViewIfNeeded();
  await shot('05-models-agents-card');

  // 5. @ picker and routed reply
  await card.locator('[data-testid="agent-mention-plan-schedule-bot"]').click();
  const box = pg.locator(composer).first();
  await box.waitFor({ timeout: 10000 });
  await box.fill('@');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle]').nth(2).waitFor({ timeout: 8000 });
  await shot('06-at-picker');
  await box.fill('@plan');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle="plan-schedule-bot"]').click();
  await box.pressSequentially(' how do you model weather downtime risk?');
  await box.press('Enter');
  await pg.waitForFunction(() => /memory: knowledge pack v1/.test(document.body.innerText), null, { timeout: 30000 });
  ok(true, '@plan-schedule-bot reply is labelled with its knowledge pack version');
  await shot('07-agent-reply');
});
