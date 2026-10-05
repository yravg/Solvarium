// Live-model QA: Claude (login) connected on the Models tab. UI_URL=http://localhost:33033 SHOT_DIR=<dir> node [--import ./scripts/qa-record-preload.mjs] scripts/test-e2e-live-agent-ui.mjs
// Checks that (1) the risk what-if stays a rule-engine run with a model on, (2) @agent answers come from the model through the knowledge pack, not the no-model fallback.
import { runFlow, tab } from './e2e-lib.mjs';
const shots = process.env.SHOT_DIR || '.';
const composer = '[data-testid="agent-composer"] [contenteditable="true"]';
await runFlow('live-agent', async (pg, ok) => {
  const shot = (n) => pg.screenshot({ path: shots + '/' + n + '.png' });
  const body = () => pg.evaluate(() => document.body.innerText);
  const box = () => pg.locator(composer).first();

  await tab(pg, 'Models');
  const def = pg.locator('[data-testid="models-default"]');
  await def.waitFor({ timeout: 15000 });
  ok((await def.inputValue()) === 'claude-login', 'chat default is Claude (login)');
  await shot('11-models-claude-login');

  await tab(pg, 'Agent');
  await box().waitFor({ timeout: 15000 });
  await box().fill("What if there's weather risk and can be down time around 10% for the overall schedule");
  await box().press('Enter');
  await pg.waitForFunction(() => /SolvaRisk, Monte Carlo/.test(document.body.innerText), null, { timeout: 90000 });
  let t = await body();
  ok(/P50/.test(t) && /P80/.test(t) && /P90/.test(t), 'with a model on, the owner sentence still returns the rule-engine P50 / P80 / P90 table');
  ok(!(await pg.locator('[data-testid="agent-accept"]').count()), 'no Accept button on the risk run');
  await shot('12-live-mc-whatif');

  await box().fill('@plan');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle="plan-schedule-bot"]').click();
  await box().pressSequentially(' how would you model 10% weather downtime risk, and why is P80 minus the baseline the contingency?');
  await box().press('Enter');
  await pg.waitForFunction(() => /Plan & Schedule Bot · memory: knowledge pack v1/.test(document.body.innerText), null, { timeout: 180000 });
  await pg.waitForTimeout(1500);
  t = await body();
  const reply = t.split('Plan & Schedule Bot · memory: knowledge pack v1').pop();
  ok(!/no model is connected/.test(reply.slice(0, 600)), '@plan-schedule-bot answered through the model, not the no-model pack quote');
  ok(/P80|contingency|triangular|Monte Carlo/i.test(reply), 'the answer is on topic (P80 / contingency / Monte Carlo)');
  ok(!(await pg.locator('[data-testid="agent-accept"]').count()), 'the agent proposed no edit that needs Accept for a question');
  await shot('13-live-agent-reply');
  console.log('--- reply excerpt ---\n' + reply.trim().slice(0, 900));
});
