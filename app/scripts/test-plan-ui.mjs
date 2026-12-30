// Plan & limits screen with mock data (T-14-04 read-only after a downgrade, T-14-02 import refusal).
// Renders Limits.jsx to static HTML, no browser. Usage: npm run test:plan-ui
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { createRequire } from 'module';
import en from '../src/i18n/en.ts';
import id from '../src/i18n/id.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const count = (h, s) => h.split(s).length - 1;

const tmp = mkdtempSync(fileURLToPath(new URL('../node_modules/.planui-', import.meta.url))); // inside the app so the bundle resolves react
try {
  const entry = fileURLToPath(new URL('../src/views/analysis/projects/Limits.tsx', import.meta.url));
  await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'l.mjs'), jsx: 'automatic', external: ['react', 'react-dom'], logLevel: 'silent', loader: { '.md': 'text' } });
  const req = createRequire(import.meta.url);
  const React = req('react'), { renderToStaticMarkup } = req('react-dom/server');
  globalThis.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  const { default: Limits } = await import(pathToFileURL(join(tmp, 'l.mjs')).href);
  const render = (ctx) => renderToStaticMarkup(React.createElement(Limits, { ctx: { isDemo: true, toast() {}, go() {}, ...ctx } }));

  for (const [limit,archives] of [[20,2],[8,5],[Infinity,Infinity]]) {
    const store={api:{audit:()=>[],planStatus:()=>({active:[],archived:[],limit,used:0,free:limit,archivesUsed:0,
      plan:{tier:'free',activeLimit:limit,archivesPerWeek:archives},tz:'UTC',weekOf:Date.now(),resetsAt:Date.now()})}};
    const screen=render({isDemo:false,store});
    const quota=n=>Number.isFinite(n)?String(n):en['projects.admin_unlimited'];
    ok(screen.includes('data-testid="plan-project-limit">'+quota(limit)+'</b>') &&
      screen.includes('data-testid="plan-archive-limit">'+quota(archives)+'</b>'), 'Rendered project and archive limits agree with account settings');
  }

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
  console.log('import refusal dialog (T-14-02)');
  {
    const { Refusal, canRetry } = await import(pathToFileURL(join(tmp, 'l.mjs')).href);
    const h = render({});
    const btn = (html, id) => (html.match(new RegExp('<button[^>]*data-testid="' + id + '"[^>]*>')) || [''])[0];
    ok(h.includes('data-testid="refusal"') && count(h, 'data-testid="refusal-pick-') === 2, 'the refused import lists both active projects to pick from');
    ok(btn(h, 'refusal-retry').includes('disabled') && btn(h, 'refusal-upgrade') && !btn(h, 'refusal-upgrade').includes('disabled'), 'archive and retry waits for a pick; upgrade is always offered');
    const slots = [{ name: 'Alpha', current: 'rev 01' }, { name: 'Beta', current: 'rev 02', readOnly: true }];
    ok(!canRetry(null, slots, 1) && canRetry(1, slots, 1) && !canRetry(1, slots, 0) && !canRetry(5, slots, 1), 'retry needs a picked project and an archive left this week');
    const m = { refused: { title: 'Import refused', sub: 'Quay Wall · 40', when: '15/10 10:20', message: 'Free plan: 2 active projects.', detail: 'Nothing was imported.' }, slots, resetsAt: 'Mon 21/10/2024 00:00' };
    const el = (props) => renderToStaticMarkup(React.createElement(Refusal, { m, ctx: { go() {}, toast() {} }, real: false, ...props }));
    const picked = el({ left: 1, initial: { pick: 1 } });
    ok(!btn(picked, 'refusal-retry').includes('disabled') && /refusal-pick-1"[^>]*>\s*<input[^>]*checked=""/.test(picked), 'a picked project enables archive and retry');
    ok(picked.includes('>' + en['projects.read_only'] + '<'), 'a read-only project can be picked and shows its badge');
    const none = el({ left: 0, initial: { pick: 0 } });
    ok(btn(none, 'refusal-retry').includes('disabled') && none.includes(en['projects.refusal_no_archives'].replace('{v0}', m.resetsAt)), 'no archive left: retry off, the reset time is shown, upgrade stays');
    const done = el({ left: 1, initial: { done: 'Alpha' } });
    ok(done.includes('data-testid="refusal-done"') && done.includes(en['projects.refusal_retried_demo'].replace('{name}', 'Alpha')) && !done.includes('refusal-retry'), 'demo retry: the project is archived and the schedule imported');
  }
  delete globalThis.window;
} finally { rmSync(tmp, { recursive: true, force: true }); }

console.log('strings');
{
  const keys = ['projects.downgraded_caption', 'projects.readonly_banner', 'projects.readonly_banner_sub', 'projects.readonly_why', 'projects.readonly_note', 'projects.import_revision', 'projects.edit_schedule',
    'projects.refusal_pick', 'projects.refusal_archive_retry', 'projects.refusal_no_archives', 'projects.refusal_imported', 'projects.refusal_retried_demo', 'projects.refusal_archived_import_again'];
  ok(keys.every(k => en[k] && id[k] && id[k] !== en[k]), 'every new string exists in English and Indonesian (' + keys.length + ')');
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ plan UI suite passed');
process.exit(fails ? 1 : 0);
