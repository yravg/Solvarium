// CODE-18: one module (src/ids.js) holds the header tab ids with their label keys and the localStorage keys that more
// than one file reads. No second hard-coded English tab map; a registered storage key is written out only in ids.js
// (state/*.js still carries a few literals, listed in LEGACY until the state worker's refactor lands).
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative, sep } from 'path';
import { fileURLToPath } from 'url';

const app = fileURLToPath(new URL('..', import.meta.url));
let fail = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fail++; };
const src = (f) => readFileSync(join(app, 'src', f), 'utf8');

const ids = await import('../src/ids.js');
const HN = await import('../src/workspace/logic/headerNav.js');
const en = (await import('../src/i18n/en.js')).default;
const id = (await import('../src/i18n/id.js')).default;

console.log('tabs');
const all = [...HN.MAIN_TABS, ...HN.LAB_TABS];
ok(all.every(t => ids.TABS.includes(t)) && ids.TABS.every(t => all.includes(t)), 'TABS lists exactly the header tabs (MAIN_TABS + LAB_TABS)');
ok(ids.TABS.every(t => ids.TAB[t] === t), 'TAB.<id> is the id itself (values not renamed)');
const missEn = ids.TABS.filter(t => !en[ids.tabLabelKey(t)]), missId = ids.TABS.filter(t => !id[ids.tabLabelKey(t)]);
ok(!missEn.length && !missId.length, 'every tab label has an EN and an ID string' + (missEn.length + missId.length ? ': ' + [...missEn, ...missId].join(', ') : ''));
ok(en[ids.tabLabelKey('timecost')] === 'SolvaCost' && en[ids.tabLabelKey('how')] === 'How it works', 'English labels unchanged');
ok(!/TAB_LABEL\s*=\s*\{/.test(src('App.jsx')) && /tabLabelKey\(k\)/.test(src('App.jsx')), 'App.jsx: no hard-coded TAB_LABEL, labels go through tr(tabLabelKey)');
ok(!/TAB_NAME\s*=\s*\{/.test(src('workspace/shell/HeaderNav.jsx')) && /tabLabelKey\(k\)/.test(src('workspace/shell/HeaderNav.jsx')), 'HeaderNav.jsx: no hard-coded TAB_NAME');

console.log('storage keys');
const vals = Object.values(ids.STORAGE_KEYS);
ok(new Set(vals).size === vals.length && vals.every(v => /^airl\./.test(v)), 'STORAGE_KEYS values are distinct airl.* keys');
ok(ids.STORAGE_KEYS.projects === 'airl.projects.v1' && ids.STORAGE_KEYS.sessions === 'airl.agent.sessions.v1' && ids.STORAGE_KEYS.scenariosPrefix === 'airl.scenarios.v1:', 'values not renamed');
const LEGACY = new Set(['src/state/shared.js', 'src/state/scenarios.js', 'src/state/agentChat.js', 'src/state/agentChatTurns.js']);
const walk = (d) => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const offenders = [];
for (const f of walk(join(app, 'src')).filter(f => /\.(js|jsx)$/.test(f))) {
  const r = relative(app, f).split(sep).join('/');
  if (r === 'src/ids.js' || LEGACY.has(r)) continue;
  const s = readFileSync(f, 'utf8').split(/\r?\n/).filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n'); // comments may name a key
  for (const v of vals) for (const q of ["'", '"', '`']) if (s.includes(q + v + q)) offenders.push(r + ' ' + v);
}
ok(offenders.length === 0, 'a registered key is spelled out only in src/ids.js' + (offenders.length ? ': ' + offenders.join(', ') : ''));

console.log(fail ? '✗ ' + fail + ' check(s) failed' : 'all passed');
process.exit(fail ? 1 : 0);
