// CODE-08: failures on user-visible paths reach the user (toast + console) through util/safe.js reportFailure; a failure
// that is fine to ignore says so through bestEffort(why). The count of bare swallows (`catch {}` with no body or only a
// comment, `.catch(() => {})`) may only go down: lower MAX_* when you convert more.
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, sep } from 'path';
import { fileURLToPath } from 'url';

const app = fileURLToPath(new URL('..', import.meta.url));
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };
const src = (f) => readFileSync(join(app, 'src', f), 'utf8');

console.log('helpers');
const S = await import('../src/util/safe.js');
const seen = [], logs = [];
const origWarn = console.warn, origDebug = console.debug;
console.warn = (...a) => logs.push(['warn', ...a]); console.debug = (...a) => logs.push(['debug', ...a]);
try {
  const appA = { toastError: (text, extra) => seen.push({ text, extra }) };
  const r = S.reportFailure(appA, 'Could not load X', new Error('404'));
  ok(r === null && seen.length === 1 && seen[0].text === 'Could not load X' && seen[0].extra.details === '404', 'reportFailure: toastError(title, { details: err.message }), returns null');
  ok(logs.some(l => l[0] === 'warn' && String(l[1]).includes('Could not load X')), 'reportFailure: console.warn with the title');
  const retry = () => 1; S.reportFailure(appA, 'T', 'plain', { retry });
  ok(seen[1].extra.details === 'plain' && seen[1].extra.retry === retry, 'string error and extra (retry) pass through');
  const undo = []; S.reportFailure({ toastUndo: (t) => undo.push(t) }, 'U', new Error('e'));
  ok(undo[0] === 'U', 'falls back to toastUndo when toastError is absent');
  let threw = false; try { S.reportFailure(null, 'N', new Error('e')); S.reportFailure({}, 'N', undefined); } catch { threw = true; }
  ok(!threw, 'no app / no toaster / no error: never throws');
  const h = S.bestEffort('clipboard blocked'); ok(typeof h === 'function' && h(new Error('x')) === undefined, 'bestEffort(why) returns a catch handler that resolves to undefined');
  ok(logs.some(l => l[0] === 'debug' && String(l[1]).includes('clipboard blocked')), 'bestEffort logs at debug with the reason');
} finally { console.warn = origWarn; console.debug = origDebug; }

console.log('user-visible paths report their failure');
const has = (f, s, m) => ok(src(f).includes(s), m);
const appSource = src('App.tsx');
if (appSource.includes("from './projects/bootStorage.ts'")) {
  ok(appSource.includes('bootProjectStorage(this, sample, sampleE, demoSandbox)'), 'App calls the project storage boot path');
  has('projects/bootStorage.ts', "}).catch((e: any) => reportFailure(app, tr('ws.act.failed_reopen'), e)).finally(() => {", 'Boot storage reports failure reopening the last project');
} else {
  has('App.tsx', "}).catch((e: any) => reportFailure(this, tr('ws.act.failed_reopen'), e)).finally(() => {", 'App reports failure reopening the last project');
}
has('state/viewUrl.ts', "reportFailure(this, tr('ws.act.failed_link'), e)", 'viewUrl: restoring a shared link');
has('state/dataTab.ts', "reportFailure(this, tr('ws.act.failed_dataset', { name: key + '.sm' }), e)", 'dataTab: loading a j120 instance');
ok(!/console\.warn\('j120 load failed'/.test(src('state/dataTab.ts')), 'dataTab: the parse failure is reported, not only logged');
has('state/ganttLayouts.ts', "reportFailure(this, tr('ws.act.failed_revisions'), e)", 'ganttLayouts: stored revisions for compare / trend');
has('state/io.js', "bestEffort('bundled j12051_2.sm", 'io: the bundled benchmark is best effort, and says so');
const en = (await import('../src/i18n/en.ts')).default, id = (await import('../src/i18n/id.ts')).default;
const keys = ['ws.act.failed_reopen', 'ws.act.failed_link', 'ws.act.failed_dataset', 'ws.act.failed_revisions'];
ok(keys.every(k => en[k] && id[k] && en[k] !== id[k]), 'EN and ID strings for the new messages');

console.log('bare swallows only go down');
const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
let bare = 0, dotCatch = 0;
const sites = [];
for (const f of walk(join(app, 'src')).filter(f => /\.(js|jsx)$/.test(f))) {
  readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const b = (line.match(/catch\s*(\(\s*\w*\s*\))?\s*\{\s*(\/\*[^*]*\*\/\s*)?\}/g) || []).length;
    const d = (line.match(/\.catch\(\s*\(\s*\w*\s*\)\s*=>\s*\{\s*\}\s*\)/g) || []).length;
    bare += b; dotCatch += d;
    if (b + d) sites.push(relative(app, f).split(sep).join('/') + ':' + (i + 1));
  });
}
if (process.argv.includes('--list')) for (const x of sites) console.log('    ' + x); // node scripts/test-safe.mjs --list: every remaining site
// baseline after the CODE-08 slice (review: 172 + 33); convert a site to reportFailure / bestEffort, then lower the number
const MAX_BARE = 178, MAX_DOT = 24; // 178 after the 2026-11-20 deploy gate fix (accounts actions, quick store, forensic revisions to bestEffort); 180 after the 2026-11-07 P6BP waves fix (16 reasoned catches to bestEffort); 182 after the 2026-10-25 extensions QA (18 wave catches to bestEffort); 183 after the 2026-10-18 gate fix (io.js sheet / sprj readers, Acumen briefing clipboard to bestEffort); 184 after the 2026-10-14 main-fix (origin/main was at 187: three converted to bestEffort or a returned error); 182 after the 2026-10-05 review merge: 8 new best-effort catches, each with its reason comment; 185 after merging origin/main acf0808d (DragPage clipboard, scenarioStore quota, tenantConfig storage: each with its reason)
ok(bare <= MAX_BARE, 'empty catch blocks: ' + bare + ' (max ' + MAX_BARE + ')');
ok(dotCatch <= MAX_DOT, '.catch(() => {}): ' + dotCatch + ' (max ' + MAX_DOT + ')');

console.log(fail ? '✗ ' + fail + ' check(s) failed' : 'all passed');
process.exit(fail ? 1 : 0);
