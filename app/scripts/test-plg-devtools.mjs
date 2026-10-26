// PLG-023: Dev Tools (F170) without a browser. Working copies (new, save, history ring, remove), the extension tree, Add window / JS command /
// Spider-script command / engine rule / asset, placements, the manifest check and static scan as Create version sees them, Create version
// (semver bump, a .solx that reads back, a refused scan finding), the line diff, Copy AI context, the editor modes (highlight spans join back
// into the line, sol.* / tx.* completion from the schema, lint), multi-file inlining of the frame, and the test kit on a working copy.
//   node scripts/test-plg-devtools.mjs
import * as D from '../src/plugins/devtools.js';
import { modeOf, highlight, completeAt, lint } from '../src/plugins/devEditor.js';
import { inlineFiles, frameDoc } from '../src/plugins/runtime.js';
import { readSolx } from '../src/plugins/solx.js';
import { METHODS } from '../src/plugins/schema.js';
import { fixtureProjects, testExtension } from './solvarium-ext.mjs';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const mem = () => { const m = new Map(); return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

// ---------- working copies ----------
const st = mem();
let c = D.newExtension({ key: 'acme.lookahead', name: 'Acme look-ahead', author: 'Acme Planning' });
ok(D.checkCopy(c).ok && D.checkCopy(c).scan.ok, 'a new extension passes the manifest check and the scan | ' + JSON.stringify(D.checkCopy(c).errors));
let threw = false; try { D.newExtension({ key: 'Bad Key' }); } catch { threw = true; }
ok(threw, 'a key that is not reverse-domain is refused');
D.saveCopy(st, c, 'created', Date.UTC(2026, 9, 24));
ok(D.listCopies(st).length === 1 && D.getCopy(st, 'acme.lookahead').manifest.name === 'Acme look-ahead', 'save then list / get');
for (let i = 0; i < 25; i++) D.saveCopy(st, { ...c, files: { ...c.files, 'board/app.js': c.files['board/app.js'] + '// ' + i + '\n' } }, 'save ' + i);
const h = D.historyOf(st, 'acme.lookahead');
ok(h.length === D.HISTORY_MAX && h[0].label === 'save 24' && h.at(-1).label === 'save 5', 'History keeps the newest 20, newest first');
{ // a full storage: the oldest snapshots go first, then a clear error; the save never throws a bare QuotaExceededError
  const q = mem(), cap = 6000, real = q.setItem;
  q.setItem = (k, v) => { if (String(v).length > cap) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } real(k, v); };
  let s;
  for (let i = 0; i < 8; i++) s = D.saveCopy(q, { ...c, files: { ...c.files, 'board/app.js': c.files['board/app.js'] + '// ' + i + '\n' } }, 'q ' + i);
  ok(s.trimmed > 0 && D.historyOf(q, 'acme.lookahead')[0].label === 'q 7' && !JSON.stringify(D.getCopy(q, 'acme.lookahead')).includes('trimmed'), 'on quota the oldest snapshots are dropped and the save kept');
  let err = null;
  try { D.saveCopy(q, { ...c, files: { ...c.files, big: 'x'.repeat(cap) } }, 'big'); } catch (e) { err = e; }
  ok(err && err.code === 'TOO_LARGE' && /too large/.test(err.message) && D.historyOf(q, 'acme.lookahead')[0].label === 'q 7', 'a copy that never fits: a clear error, the stored copy unchanged');
}
ok(D.getCopy(st, 'acme.lookahead').files['board/app.js'].endsWith('// 24\n'), 'the copy is the last save');
D.removeCopy(st, 'acme.lookahead');
ok(D.listCopies(st).length === 0 && D.historyOf(st, 'acme.lookahead').length === 0, 'remove drops the copy and its history');
const bad = mem(); bad.setItem(D.DEV_KEY, '{not json');
ok(D.listCopies(bad).length === 0, 'a broken store reads as empty');

// ---------- the tree and Add ----------
c = D.addItem(c, 'js', 'count');
c = D.addItem(c, 'spider-script', 'recalc');
c = D.addItem(c, 'engine', 'lst');
c = D.addItem(c, 'asset', 'fields');
c = D.addItem(c, 'window', 'board'); // id taken: board2
const tree = D.treeOf(c);
ok(tree.map(g => g.group).join() === 'windows,commands,engine,assets', 'the tree has windows, commands, engine rules and assets');
ok(tree[0].items.map(i => i.id).join() === 'board,board2', 'Add window picks a free id');
ok(tree[1].items.length === 2 && tree[2].items[0].file === 'rules/lst.js' && tree[3].items[0].file === 'assets/fields.json', 'commands, rule and asset are in the tree');
ok(D.checkCopy(c).ok && D.checkCopy(c).scan.ok, 'every added item keeps the copy valid | ' + JSON.stringify(D.checkCopy(c).errors) + JSON.stringify(D.checkCopy(c).scan.findings));
threw = false; try { D.addItem(c, 'nope'); } catch { threw = true; }
ok(threw, 'an unknown item kind throws');

// ---------- placements ----------
c = D.setPlacements(c, 'command', 'count', [{ at: 'palette', hotkey: 'Ctrl+Alt+K' }, { at: 'ribbon.group', tab: 'acme', label: '' }]);
const pl = c.manifest.commands.find(x => x.id === 'count').placements;
ok(pl.length === 2 && pl[0].hotkey === 'Ctrl+Alt+K' && !('label' in pl[1]), 'placements are replaced, empty values dropped');
threw = false; try { D.setPlacements(c, 'window', 'missing', []); } catch { threw = true; }
ok(threw, 'placements of a missing item throw');

// ---------- Create version ----------
ok(D.bumpVersion('1.2.3') === '1.3.0' && D.bumpVersion('1.2.3', 'patch') === '1.2.4' && D.bumpVersion('1.2.3', 'major') === '2.0.0', 'semver bump');
const v = D.createVersion(c, { part: 'minor', notes: 'first look-ahead' });
ok(v.ok && v.manifest.version === '0.2.0' && v.manifest.notes === 'first look-ahead' && v.bytes instanceof Uint8Array, 'Create version bumps and writes a .solx | ' + v.errors.join('; '));
const back = readSolx(v.bytes);
ok(back.ok && back.manifest.version === '0.2.0' && Object.keys(back.files).length === Object.keys(c.files).length, 'the .solx reads back with every file');
ok(c.manifest.version === '0.1.0', 'Create version leaves the working copy as it was');
const evil = { ...c, files: { ...c.files, 'board/app.js': 'eval("1")\n' } };
const ve = D.createVersion(evil);
ok(!ve.ok && ve.errors.some(e => /board\/app\.js line 1: eval/.test(e)), 'a scan finding refuses Create version | ' + ve.errors.join('; '));
ok(!D.createVersion(c, { version: 'one' }).ok, 'a version that is not semver is refused');

// ---------- diff ----------
const d1 = D.diffText('a\nb\nc', 'a\nB\nc\nd');
ok(d1.map(l => l.t + l.x).join('|') === ' a|-b|+B| c|+d', 'line diff | ' + JSON.stringify(d1));
const after = { manifest: { ...c.manifest, name: 'Renamed' }, files: { ...c.files, 'new.css': 'x {}\n' } };
delete after.files['assets/fields.json'];
const dc = D.diffCopies(c, after);
ok(dc.map(x => x.path + ':' + x.status).join() === 'assets/fields.json:removed,new.css:added,solvarium-extension.json:changed', 'copy diff: added, removed, manifest changed | ' + dc.map(x => x.path + ':' + x.status));

// ---------- Copy AI context ----------
const g = D.aiContext(c, 'guide'), f1 = D.aiContext(c, 'file', 'board/app.js'), all = D.aiContext(c, 'all');
ok(g.includes('sol.activities.list') && !g.includes('board/app.js'), 'guide: the API, no files');
ok(f1.includes('## File board/app.js') && !f1.includes('## File board/style.css') && f1.includes('"key": "acme.lookahead"'), 'file: guide + manifest + that file');
ok(Object.keys(c.files).every(p => all.includes('## File ' + p)), 'all: every file');

// ---------- editor modes ----------
ok(modeOf('a/b.HTML') === 'html' && modeOf('x.js') === 'js' && modeOf('s.css') === 'css' && modeOf('r.spd') === 'spd' && modeOf('m.json') === 'json' && modeOf('README') === 'text', 'mode from the file name');
for (const [p, text] of Object.entries(c.files)) {
  const lines = highlight(text, modeOf(p)), src = text.split('\n');
  ok(lines.length === src.length && lines.every((l, i) => l.map(s => s.x).join('') === src[i]), 'highlight spans join back into the lines of ' + p);
}
const js = highlight("const n = await sol.activities.list(); // rows\nlet s = 'x';", 'js');
ok(js[0].some(s => s.c === 'k' && s.x === 'const') && js[0].some(s => s.c === 'm' && s.x === 'sol') && js[0].some(s => s.c === 'c' && s.x === '// rows') && js[1].some(s => s.c === 's' && s.x === "'x'"), 'JS spans: keyword, sol, comment, string');
const html = highlight('<p class="a">hi</p>\n<script>\nconst x = 1;\n</script>', 'html');
ok(html[0].some(s => s.c === 's' && s.x === '"a"') && html[2].some(s => s.c === 'k' && s.x === 'const'), 'HTML spans: attribute string, JS inside <script>');
ok(highlight('h1 {\n  color: red;\n}', 'css')[1].some(s => s.c === 'm' && s.x === 'color'), 'CSS spans: property');
const top = completeAt('await sol.', 10, 'js', 50).map(x => x.label);
ok(top.includes('activities') && top.includes('on') && top.includes('context'), 'sol. completes namespaces and on | ' + top);
const acts = completeAt('sol.activities.li', 17, 'js');
ok(acts.length === 1 && acts[0].label === 'list' && acts[0].insert === 'st(' && /schedule:read/.test(acts[0].desc), 'sol.activities.li completes list with its scope | ' + JSON.stringify(acts));
const every = Object.keys(METHODS).filter(k => k.startsWith('activities.')).map(k => k.split('.').pop()).sort();
ok(completeAt('sol.activities.', 15, 'js', 50).map(x => x.label).join() === every.join(), 'the completion is the schema rows');
ok(completeAt('tx.links.', 9, 'js').map(x => x.label).join() === 'add,remove', 'tx.links. completes add, remove');
ok(completeAt('sol.', 4, 'css').length === 0 && completeAt('PROJCALCS', 9, 'spd').some(x => x.label === 'PROJCALCSCHED'), 'no sol completion in CSS; Spider-script completion in .spd');
ok(lint('const a = (1;\n', 'js').some(e => e.severity === 'error'), 'lint: an unclosed bracket');
ok(lint('const a = "(";\n', 'js').length === 0, 'lint: a bracket inside a string is not counted');
ok(lint('<script>eval("x")</script>', 'html', 'board/index.html').some(e => /eval: Create version refuses/.test(e.message)), 'lint: a scan finding shows while typing');
ok(lint('{"a": }', 'json').length === 1 && lint('{"a": 1}', 'json').length === 0, 'lint: JSON');
ok(Array.isArray(lint('NOPE()', 'spd')) && lint('NOPE()', 'spd').some(e => e.severity === 'error'), 'lint: Spider script through the F71 diagnose');

// ---------- multi-file frame ----------
const files = D.bytesOf(c.files);
const inl = inlineFiles(c.files['board/index.html'], 'board/index.html', files);
ok(!/src="app\.js"/.test(inl) && inl.includes('sol.activities.list()') && inl.includes('<style>body { font'), 'the entry inlines app.js and style.css');
ok(inlineFiles('<script src="https://x.test/a.js"></script>', 'i.html', files).includes('https://x.test/a.js'), 'a remote src stays (the CSP refuses it)');
ok(inlineFiles('<script src="../board/app.js"></script>', 'w/index.html', files).includes('sol.activities.list'), '../ paths resolve inside the package');
ok(inlineFiles('<script src="a.js"></script>', 'i.html', { 'a.js': 'x="</script>"' }).includes('<\\/script'), 'a </script inside an inlined file is escaped');
const doc = frameDoc(D.recordOfCopy(c), 'board/index.html');
ok(doc.startsWith('<!doctype html><html><head><meta http-equiv="Content-Security-Policy"') && doc.includes('sol.activities.list'), 'frameDoc: CSP first, files inlined');

// ---------- the test kit on a working copy ----------
const projects = fixtureProjects().slice(0, 1);
const kit = await testExtension({ manifest: c.manifest, files: D.bytesOf(c.files) }, { projects });
ok(kit.ok && kit.rows.some(r => r.id === 'count' && r.status === 'pass') && kit.rows.some(r => r.id === 'recalc' && r.status === 'pass'), 'the kit passes the JS and Spider-script commands of a new copy | ' + JSON.stringify(kit.rows));
ok(kit.rows.some(r => r.kind === 'window' && r.status === 'not run') && kit.rows.some(r => r.kind.startsWith('engine rule') && r.status === 'not run'), 'windows and engine rules are listed');

// ---------- PRD 6.9 / 6.11: sandbox sources, tree badges, bridge calls ----------
const E0 = { datasets: { construction: () => ({ name: 'demo-c' }), j30: () => ({ name: 'demo-j' }) } };
const open0 = { name: 'open', activities: [{ id: 'A' }] };
const sb = D.sandboxProject('open', { project: open0, E: E0 });
ok(sb.name === 'open' && sb !== open0 && sb.activities[0] !== open0.activities[0], 'sandbox open: a deep clone of the open version');
ok(D.sandboxProject('construction', { project: open0, E: E0 }).name === 'demo-c' && D.sandboxProject('j30', { project: open0, E: E0 }).name === 'demo-j', 'sandbox demo sources come from the engine datasets');
ok(D.SANDBOX_SOURCES.join() === 'open,construction,j30,live', 'four sandbox sources');
const cp = { manifest: { key: 'acme.board' }, base: '1.0.0' };
ok(D.badgesOf(cp).map(b => b.kind).join() === 'development', 'a fresh copy is Development only');
const bd = D.badgesOf(cp, { company: [{ key: 'acme.board', live: '1.2.0' }], installed: [{ key: 'acme.board', version: '1.0.0' }] });
ok(bd.some(b => b.kind === 'deployed' && b.version === '1.2.0') && bd.some(b => b.kind === 'upstream' && b.version === '1.2.0'), 'deployed 1.2.0 newer than the base 1.0.0: Deployed and upstream badges');
ok(!D.badgesOf(cp, { installed: [{ key: 'acme.board', version: '1.0.0' }] }).some(b => b.kind === 'upstream'), 'the same version installed is not an update');
ok(!D.badgesOf(cp, { company: [{ key: 'acme.board', live: '2.0.0', removedAt: 'x' }] }).some(b => b.kind === 'deployed'), 'a removed company package is not deployed');
ok(D.badgesOf({ ...cp, base: '1.9.0' }, { installed: [{ key: 'acme.board', version: '1.10.0' }] }).some(b => b.version === '1.10.0'), 'versions compare as numbers (1.10 > 1.9)');
const bs = D.bridgeStats([{ kind: 'call', method: 'activities.list', ok: true, ms: 4 }, { kind: 'call', method: 'activities.list', ok: false, code: 'scope', ms: 10 },
  { kind: 'call', method: 'project.info', ok: true }, { kind: 'log', text: 'x' }]);
ok(bs.length === 2 && bs[0].method === 'activities.list' && bs[0].n === 2 && bs[0].fails === 1 && bs[0].avgMs === 7 && bs[0].maxMs === 10, 'bridgeStats counts, fails, avg and max per method | ' + JSON.stringify(bs));
ok(bs[1].avgMs === null && D.bridgeStats(null).length === 0, 'an untimed call has no average; no log, no rows');

console.log(pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
