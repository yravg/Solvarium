// e2e flow "agent" (T-08-05): on the construction demo the agent proposes a duration edit, nothing moves until
// Accept, and Accept changes the schedule. Usage: node scripts/test-e2e-agent.mjs
import { runFlow, tab, exportAs } from './e2e-lib.mjs';

const durOf = (csv, id) => { const row = csv.split(/\r?\n/).find(l => new RegExp('^"?' + id + '"?,').test(l)); return row || ''; };

await runFlow('agent', async (pg, ok) => {
  await tab(pg, 'Gantt');
  const csv0 = (await exportAs(pg, 'csv')).text;
  await tab(pg, 'Agent');
  const box = pg.locator('[data-testid="agent-composer"] textarea, [data-testid="agent-composer"] [contenteditable="true"]').first();
  await box.fill('Add 50% to the duration of all #Piling activities');
  await box.press('Enter');
  const P = pg.locator('[data-testid="agent-proposal"]').last();
  await P.waitFor({ timeout: 20000 });
  ok(true, 'the agent answers with a proposal card');
  ok((await exportAs(pg, 'csv')).text === csv0, 'nothing in the schedule changes before Accept');
  const acc = P.locator('[data-testid="agent-accept"]');
  if (!(await acc.count())) await P.locator('button[aria-expanded]').first().click();
  await acc.click();
  await pg.waitForFunction(() => /accepted|applied/i.test(document.body.innerText), null, { timeout: 15000 });
  const csv1 = (await exportAs(pg, 'csv')).text;
  ok(csv1 !== csv0, 'Accept changes the schedule export');
  ok(durOf(csv1, 'A7') !== durOf(csv0, 'A7'), 'the piling activity A7 row changed: ' + durOf(csv1, 'A7').slice(0, 70));
});
