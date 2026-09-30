// Plan & limits screen with mock data (T-14-04 read-only after a downgrade, T-14-02 import refusal).
// Renders Limits.jsx to static HTML, no browser. Usage: npm run test:plan-ui
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { createRequire } from 'module';
import en from '../src/i18n/en.js';
import id from '../src/i18n/id.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const count = (h, s) => h.split(s).length - 1;

const tmp = mkdtempSync(fileURLToPath(new URL('../node_modules/.planui-', import.meta.url))); // inside the app so the bundle resolves react
try {
  const entry = fileURLToPath(new URL('../src/views/analysis/projects/Limits.jsx', import.meta.url));
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'l.mjs'), jsx: 'automatic', external: ['react', 'react-dom'], logLevel: 'silent', loader: { '.md': 'text' } });
  const req = createRequire(import.meta.url);
  const React = req('react'), { renderToStaticMarkup } = req('react-dom/server');
  globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  const { default: Limits } = await import(pathToFileURL(join(tmp, 'l.mjs')).href);
  const render = (ctx) => renderToStaticMarkup(React.createElement(Limits, { ctx: { isDemo: true, toast() {}, go() {}, ...ctx } }));

  console.log('read-only after a downgrade (T-14-04)');
  {
    const plain = render({});
    ok(!plain.includes('readonly-banner') && !plain.includes('data-readonly="y"'), 'demo account on its plan: no banner, no read-only slot');
    const h = render({ planDemo: 'downgraded' });
    ok(h.includes('data-testid="readonly-banner"') && h.includes(en['projects.readonly_banner'].replace('{limit}', 2).replace('{n}', 1)), 'banner: the plan allows 2 active projects, 1 more is read-only');
    ok(count(h, 'data-readonly="y"') === 1 && h.includes('data-testid="slot-2" data-readonly="y"'), 'only the project beyond the limit (Quay Wall · 40) is read-only');
    ok(h.includes('>' + en['projects.read_only'] + '<'), 'the read-only card carries the read-only badge');
    ok(/data-testid="ro-import_revision"[^>]*disabled=""/.test(h) || /disabled=""[^>]*data-testid="ro-import_revision"/.test(h), 'import revision is disabled on the read-only project');
    ok(/disabled=""[^>]*data-testid="ro-edit_schedule"/.test(h) || /data-testid="ro-edit_schedule"[^>]*disabled=""/.test(h), 'edit is disabled on the read-only project');
    ok(count(h, 'data-testid="ro-') === 2 && h.includes(en['projects.readonly_why']), 'active projects keep their controls; the disabled ones say why');
    ok(h.includes(en['projects.readonly_banner_sub']), 'the banner says nothing was deleted and how to edit again');
  }
  delete globalThis.window;
} finally { rmSync(tmp, { recursive: true, force: true }); }

console.log('strings');
{
  const keys = ['projects.downgraded_caption', 'projects.readonly_banner', 'projects.readonly_banner_sub', 'projects.readonly_why', 'projects.readonly_note', 'projects.import_revision', 'projects.edit_schedule'];
  ok(keys.every(k => en[k] && id[k] && id[k] !== en[k]), 'every new string exists in English and Indonesian (' + keys.length + ')');
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ plan UI suite passed');
process.exit(fails ? 1 : 0);
