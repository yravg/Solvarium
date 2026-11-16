// Puts the generated score into both frames' index.html (between the om-score script tags).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const abc = execFileSync('node', [join(here, 'make-score.mjs')], { encoding: 'utf8' });
for (const f of ['4x5', '9x16']) {
  const p = join(here, '..', f, 'index.html');
  try {
    const html = readFileSync(p, 'utf8');
    const next = html.replace(/(<script type="text\/vnd.abc" id="om-score">\n)[\s\S]*?(<\/script>)/, `$1${abc}$2`);
    writeFileSync(p, next); console.log('score ->', f);
  } catch (e) { console.log('skip', f, e.code || e.message); }
}
