// Shell helpers: predecessor text, P6 date format, next-step picker. Usage: npm run test:shell
import { parsePredText, describeLinks } from '../src/util/preds.ts';
import { fmtDayP6, pickNextAction } from '../src/util/shell.ts';
import { onChunkError, shouldReload, GUARD_MS } from '../src/util/chunkReload.ts';
import { dismissOn } from '../src/util/dismiss.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const ids = new Set(['A1', 'A2', 'A3', 'A4', 'HU1120']);
const p = (t, self = 'A1') => parsePredText(t, self, ids, 'A');

console.log('parsePredText');
ok(eq(p('A4SS+3').links, [{ id: 'A4', type: 'SS', lag: 3 }]), 'A4SS+3 → SS +3');
ok(eq(p('A2').links, [{ id: 'A2', type: 'FS', lag: 0 }]), 'bare id → FS 0');
ok(eq(p('3').links, [{ id: 'A3', type: 'FS', lag: 0 }]), 'bare number takes the prefix');
ok(eq(p('A4 FF - 2').links, [{ id: 'A4', type: 'FF', lag: -2 }]), 'spaces + negative lag');
ok(eq(p('A2, A3sf').links.map(l => l.type), ['FS', 'SF']), 'list + lower-case type');
ok(eq(p('A99').errors, ['unknown predecessor A99']), 'unknown id');
ok(eq(p('A1').errors, ['links to itself']), 'self link');
ok(eq(p('x!y').errors, ['cannot parse "x!y"']), 'garbage token');
ok(eq(p('HU1120FS+1').links, [{ id: 'HU1120', type: 'FS', lag: 1 }]), 'P6-style id');
ok(eq(p('').links, []) && p('').errors.length === 0, 'empty cell');
ok(describeLinks(p('A4SS+3, A2').links) === 'A4 · Start-to-Start · +3 d; A2 · Finish-to-Start', 'describeLinks');

console.log('fmtDayP6');
ok(fmtDayP6(Date.UTC(2024, 6, 15)) === '15-Jul-24', '15-Jul-24');
ok(fmtDayP6(Date.UTC(2025, 0, 3)) === '03-Jan-25', '03-Jan-25');

console.log('pickNextAction');
const base = { kind: 'cpm', overN: 0, penalty: 0, gap: 0, hasDeadline: true };
ok(pickNextAction({ ...base, overN: 29 }) === 'level', 'CPM + overload → level');
ok(pickNextAction({ ...base, overN: 29, penalty: 5000 }) === 'level', 'overload beats deadline');
ok(pickNextAction({ ...base, kind: 'leveled', penalty: 5000, gap: 8 }) === 'accelerate', 'deadline beats optimize');
ok(pickNextAction({ ...base, kind: 'leveled', gap: 8 }) === 'optimize', 'leveled with gap → optimize');
ok(pickNextAction({ ...base, kind: 'optimized', gap: 8 }) === null, 'optimized → nothing');
ok(pickNextAction({ ...base, kind: 'leveled', gap: 0 }) === null, 'leveled without gap → nothing');
ok(pickNextAction({ ...base, kind: 'busy', overN: 9 }) === null, 'busy → nothing');
ok(pickNextAction({ ...base, kind: 'leveled', hasDeadline: false, penalty: 0, gap: 3 }) === 'optimize', 'no deadline → never accelerate');

console.log('uploadGuard (T-12-03)');
{
  const { guardUpload, sizeProblem, MAX_UPLOAD_BYTES } = await import('../src/io/uploadGuard.ts');
  const enc = (t) => new TextEncoder().encode(t);
  const exe = new Uint8Array([0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0]);
  ok(/named \.xer but its content/.test(guardUpload(exe, 'plan.xer') || ''), 'renamed .exe as .xer is refused, naming the reason');
  ok(/named \.sm/.test(guardUpload(exe, 'plan.sm') || ''), 'renamed .exe as .sm is refused (binary)');
  ok(/cannot open \.exe/.test(guardUpload(exe, 'setup.exe') || ''), 'an .exe is refused as unsupported');
  ok(/empty/.test(guardUpload(new Uint8Array(0), 'a.xer') || ''), 'an empty file is refused');
  ok(/up to 50 MB/.test(sizeProblem(MAX_UPLOAD_BYTES + 1) || '') && sizeProblem(12e6) === null, 'over the size limit is refused; the 11.2 MB largest fixture fits');
  ok(guardUpload(enc('ERMHDR\t19.12'), 'p.xer') === null, 'a P6 .xer passes');
  ok(guardUpload(enc('\uFEFFERMHDR\t8.0'), 'p.xer') === null, 'a P6 .xer with a BOM passes');
  ok(guardUpload(new Uint8Array([0x50, 0x4B, 3, 4, 0]), 'g.xlsx') === null && guardUpload(new Uint8Array([0x50, 0x4B, 3, 4]), 'g.xlsm') === null, 'an .xlsx/.xlsm zip passes');
  ok(guardUpload(enc('{"activities":[]}'), 's.json') === null && guardUpload(enc('<?xml version="1.0"?><P/>'), 'p.xml') === null, 'Spider .json and .xml pass');
  ok(guardUpload(enc('jobs (incl. supersource/sink ):  32'), 'j30.sm') === null, 'a PSPLIB .sm passes');
  ok(/named \.xlsx/.test(guardUpload(enc('hello'), 'fake.xlsx') || ''), 'a text file renamed .xlsx is refused');
}

console.log('App shell split (T-08-01)');
{
  const { readFileSync, readdirSync } = await import('fs');
  const dir = new URL('../src/', import.meta.url);
  const app = readFileSync(new URL('App.jsx', dir), 'utf8');
  const mods = readdirSync(new URL('state/', dir)).map(f => [f, readFileSync(new URL('state/' + f, dir), 'utf8')]);
  const lines = (s) => s.split('\n').length;
  ok(lines(app) <= 800 && mods.every(([, s]) => lines(s) <= 800), 'App.jsx and every src/state module stay at or under 800 lines (App ' + lines(app) + ')');
  // Each group's methods are bound onto the instance: a name defined twice would silently replace the other.
  const names = mods.flatMap(([f, s]) => [...s.matchAll(/^  (?:async )?([A-Za-z_$][\w$]*)\(/gm)].map(m => m[1] + ' (' + f + ')'));
  const classNames = [...app.matchAll(/^  (?:async )?([A-Za-z_$][\w$]*)(?:\(| = )/gm)].map(m => m[1]);
  const seen = new Map(), dup = [];
  for (const n of names) { const k = n.split(' ')[0]; if (seen.has(k) || classNames.includes(k)) dup.push(n); seen.set(k, n); }
  ok(names.length > 100 && dup.length === 0, names.length + ' state methods, no name defined twice' + (dup.length ? ' — ' + dup.join(', ') : ''));
  const groups = [...app.matchAll(/import \{ (\w+) \} from '\.\/state\/\w+\.[jt]sx?';/g)].map(m => m[1]).filter(g => g !== 'mixin');
  const mixed = (app.match(/_mixins = mixin\(this, ([^)]*)\)/) || [, ''])[1].split(', ');
  ok(groups.length >= 10 && groups.every(g => mixed.includes(g)), 'every imported state group is mixed into App (' + groups.length + ')');
}

console.log('Cross-package wiring (WP12)');
{
  const { readFileSync } = await import('fs');
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  const has = (f, re, m) => ok(re.test(src(f)), m);
  has('state/dashboard.ts', /exportXer: \(cid(?:: string)?, pid(?:: string)?\) => this\.openXerDialog\(cid, pid\)/, 'analysis ctx.store.exportXer opens the Export-to-P6 dialog (Cleanse button)');
  has('state/dashboard.ts', /p6Dates: \(c && c\.meta && c\.meta\.p6Dates\) \|\| null/, 'analysis ctx.meta carries the import\'s p6Dates (crash driving flags need no re-parse)');
  for (const f of ['views/AgentTab.tsx', 'views/analysis/projects/Portfolio.tsx', 'views/analysis/forensics/Compare.tsx', 'views/Header.tsx', 'projects/ProjectsTab.tsx']) has(f, /\.p6xml/i, f + ' accepts .p6xml');
  has('projects/ProjectsTab.tsx', /OPENABLE = \/[^\n]*p6xml/, 'the library shelf can open .p6xml');
  ok(/<ImportTemplatesMenu project=\{v\.importTplProject/.test(src('views/Header.tsx')) || /<ImportTemplatesMenu project=\{v\.importTplProject/.test(src('views/ProjectSwitcher.jsx')), 'Import menu mounts the Templates menu with the open project');
  has('App.jsx', /importTplProject: this\.project/, 'App passes the open project to the Import menu');
  has('views/ImportPreview.tsx', /stubProjects/, 'import preview filters stub projects out of the project selector');
  has('views/analysis/parity/Parity.tsx', /t\.status === 'Active' \? 3/, 'Parity marks in-progress rows as scored (EF · LF · TF)');
  has('state/scenarios.ts', /logAudit\('dcma', \{[^}]*subject: 'DCMA 14-point'/, 'a DCMA run writes an audit row');
  has('state/projects.js', /recordSpreadDays\(this\.projApi, cid, project, c\.meta, label\)/, 'an XLSX import records its marine spread days on the new version');
  has('state/ganttLayouts.ts', /\['float', T\('cp\.float'\)\]/, "Gantt colour preset picker lists 'float'");
}

console.log('Main Gantt follows the crash step (opt-in)');
{
  const { scheduleActions } = await import('../src/state/schedule.ts');
  const crit0 = new Set(['A']), critC = new Set(['B']);
  const base = { S: { A: 0, B: 0 }, F: { A: 5, B: 3 }, makespan: 5, usage: {}, overloads: [], kind: 'cpm', partial: null, res: { critical: crit0 } };
  const res = { ok: true, S: { A: 0, B: 0 }, F: { A: 2, B: 3 }, makespan: 3, critical: critC };
  const crash = { day0: '2024-07-15', state: { m: { res, p: { activities: [{ id: 'A', dur: 2 }, { id: 'B', dur: 3 }] } }, log: [{}, {}] } };
  const f = (dd, cr, tc) => scheduleActions.crashedDisplay.call({}, dd, cr, tc, '2024-07-15');
  ok(f(base, crash, { showCrashed: false }) === base && f(base, crash, {}) === base && f(base, null, { showCrashed: true }) === base, 'toggle off (default), or no active crash: the display is untouched');
  ok(f({ ...base, kind: 'airl' }, crash, { showCrashed: true }).crashed === undefined, 'only the CPM display is replaced');
  const d = f(base, crash, { showCrashed: true });
  ok(d.crashed && d.F.A === 2 && d.makespan === 3 && d.crashStep === 1 && d.crashDur.A === 2, 'toggle on: bars, makespan and durations come from the crash state');
  const ctx = { baseline: { critical: crit0 }, state: { anim: { phase: 'idle' } }, spiderOn: () => false, spiderRunOf: () => null }; // no Spider source: the day grid decides
  ok(scheduleActions.critSet.call(ctx, base) === crit0 && scheduleActions.critSet.call(ctx, d) === critC, 'critSet: the red path follows the crash only when crashed');
}

console.log('chunkReload (stale chunk after a deploy)');
{
  const store = new Map();
  const mk = (storage) => { const w = { reloads: 0, sessionStorage: storage, location: { reload: () => { w.reloads++; } } }; return w; };
  const okStore = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
  const ev = () => { const e = { prevented: false, preventDefault: () => { e.prevented = true; } }; return e; };
  const w = mk(okStore);
  const e1 = ev();
  ok(onChunkError(e1, w, 1000000) && w.reloads === 1 && e1.prevented, 'first chunk error reloads once and swallows the error');
  const e2 = ev();
  ok(!onChunkError(e2, w, 1000000 + GUARD_MS - 1) && w.reloads === 1 && !e2.prevented, 'a second error within the guard shows the error, no loop');
  ok(onChunkError(ev(), w, 1000000 + GUARD_MS + 1) && w.reloads === 2, 'after the guard a later deploy reloads again');
  const wNo = mk({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
  ok(!onChunkError(ev(), wNo, 5) && wNo.reloads === 0, 'no sessionStorage: no reload (cannot guard a loop)');
  ok(shouldReload(0, 1) && !shouldReload(10, 11), 'shouldReload');
}

console.log('dismissOn (Settings closes on Escape / outside press)');
{
  const ls = {};
  const doc = { addEventListener: (t, f) => { ls[t] = f; }, removeEventListener: (t, f) => { if (ls[t] === f) delete ls[t]; } };
  const why = [];
  const inside = { id: 'in' };
  const off = dismissOn(doc, (t) => t === inside, (w) => why.push(w));
  ls.mousedown({ target: inside }); ls.keydown({ key: 'a' });
  ok(why.length === 0, 'press inside or another key keeps it open');
  ls.keydown({ key: 'Escape' }); ls.mousedown({ target: { id: 'out' } });
  ok(eq(why, ['esc', 'away']), 'Escape and an outside press close it');
  off();
  ok(!ls.mousedown && !ls.keydown, 'cleanup removes both listeners');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
