// Solvarium Field, canvas rows 10-11 (XLG-100..139): runs every pure-core suite test-xlg-field-<area>.mjs in turn (the -ui smoke is
// separate). Each suite sets process.exitCode on a failure. Usage: node scripts/test-xlg-field.mjs
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const dir = dirname(fileURLToPath(import.meta.url));
for (const f of readdirSync(dir).filter(f => /^test-xlg-field-[a-z0-9]+\.mjs$/.test(f) && !f.endsWith('-ui.mjs')).sort()) {
  console.log('\n== ' + f);
  await import(pathToFileURL(join(dir, f)).href);
}
