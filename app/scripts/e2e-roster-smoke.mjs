// Browser smoke for the Agents card and @ mentions. UI_URL=http://localhost:33142 SHOT_DIR=... node scripts/e2e-roster-smoke.mjs
import { runFlow, tab } from './e2e-lib.mjs';
const shots = process.env.SHOT_DIR || '.';
await runFlow('roster', async (pg, ok) => {
  await tab(pg, 'Models');
  await pg.click('[data-testid="models-tab-agents"]'); // the Agents table is a tab of the Models page
  const card = pg.locator('[data-testid="models-agents"]');
  await card.waitFor({ timeout: 15000 });
  ok((await card.locator('[data-testid^="agent-row-"]').count()) === 13, 'Agents card lists the roster');
  await card.locator('[data-testid="agent-memory-plan-schedule-bot"]').click();
  const body = await card.locator('[data-testid="agent-memory-body-plan-schedule-bot"]').innerText();
  ok(/Knowledge pack/.test(body) && /v1/.test(body) && /Does not remember/.test(body), 'memory expands: pack, version, what it does not remember');
  await card.scrollIntoViewIfNeeded();
  await pg.screenshot({ path: shots + '/models-agents-card.png' });
  await card.locator('[data-testid="agent-mention-spider-project-bot"]').click();
  const box = pg.locator('[data-testid="agent-composer"] [contenteditable="true"]').first();
  await box.waitFor({ timeout: 10000 });
  await pg.waitForFunction(() => /@spider-project-bot/.test(document.querySelector('[data-testid="agent-composer"] [contenteditable="true"]')?.innerText || ''), null, { timeout: 8000 });
  ok(true, 'Mention in chat opens the drawer with @spider-project-bot in the composer');
  await box.fill('@pla');
  await pg.locator('[data-testid="agent-at-picker"]').waitFor({ timeout: 8000 });
  ok((await pg.locator('[data-testid="agent-at-picker"] [data-handle]').count()) === 1, '@pla filters the picker to one agent');
  await box.fill('@');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle]').nth(2).waitFor();
  await pg.screenshot({ path: shots + '/at-picker-open.png' });
  await box.fill('@plan');
  await pg.locator('[data-testid="agent-at-picker"] [data-handle="plan-schedule-bot"]').click();
  await pg.waitForSelector('[data-testid="agent-composer"] .agent-pill');
  ok(true, 'picking inserts an @handle pill');
  await box.pressSequentially(' what is the tri-constraint model?');
  await box.press('Enter');
  await pg.waitForFunction(() => /no model is connected|Plan & Schedule Bot/.test(document.body.innerText) && /memory: knowledge pack v1/.test(document.body.innerText), null, { timeout: 20000 });
  ok(true, 'reply labelled with the agent name and memory: knowledge pack v1 (pack fallback, no model)');
  await pg.screenshot({ path: shots + '/agent-reply.png' });
  await box.fill('hello for the # picker #Pil');
  ok((await pg.locator('[data-testid="agent-at-picker"]').count()) === 0, "the '#' text does not open the @ picker");
});
