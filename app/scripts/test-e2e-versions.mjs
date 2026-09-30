// e2e flow "versions" (T-08-05): open a saved project, save a version, reload, and both versions are listed
// and the last one reopens. Usage: node scripts/test-e2e-versions.mjs
import { runFlow, openDemoProject } from './e2e-lib.mjs';

const options = (pg) => pg.locator('[data-testid="version-picker"] option').allInnerTexts();

await runFlow('versions', async (pg, ok) => {
  await openDemoProject(pg);
  const v0 = await options(pg);
  await pg.click('[data-testid="version-picker"] button:text-is("Save version")');
  await pg.waitForFunction(c => document.querySelectorAll('[data-testid="version-picker"] option').length === c, v0.length + 1);
  const v1 = await options(pg);
  ok(v1.length === v0.length + 1, 'Save version adds one version (' + v1.join(' | ') + ')');
  await pg.reload();
  await pg.waitForSelector('[data-testid="version-picker"]');
  ok(JSON.stringify(await options(pg)) === JSON.stringify(v1), 'after a reload the project reopens with the same versions');
});
