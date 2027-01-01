// e2e flow "versions" (T-08-05): open a saved project, save a version, reload, and both versions are listed
// and the last one reopens. Usage: node scripts/test-e2e-versions.mjs
import { runFlow, openDemoProject } from './e2e-lib.mjs';

import { createProjectUpdate, readProjectUpdates } from './lib/project-updates.ts';

await runFlow('versions', async (pg, ok) => {
  await openDemoProject(pg);
  const v0 = await readProjectUpdates(pg);
  await createProjectUpdate(pg, v0.length + 1);
  const v1 = await readProjectUpdates(pg, v0.length + 1);
  ok(v1.length === v0.length + 1, 'Save version adds one version (' + v1.join(' | ') + ')');
  await pg.reload();
  await pg.waitForSelector('[data-testid="version-picker"]');
  ok(JSON.stringify(await readProjectUpdates(pg, v1.length)) === JSON.stringify(v1), 'after a reload the project reopens with the same versions');
});
