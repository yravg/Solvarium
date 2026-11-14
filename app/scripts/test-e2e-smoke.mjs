// One path a person takes: the shell is up, and the built-in J30 demo opens.
import { openDemoProject, runFlow } from './e2e-lib.mjs';

await runFlow('smoke', async (pg, ok) => {
  ok(await pg.locator('.gtop').isVisible(), 'the shell is on screen');
  await openDemoProject(pg);
  const opened = await pg.locator('[data-testid="version-picker"], [data-testid="gantt-scroll"]').count();
  ok(opened > 0, 'the J30 demo opened');
});
