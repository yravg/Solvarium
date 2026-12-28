// Home tab step 5 (docs/roadmap/home-tab.md; PRD HOM-020 to 027, HOM-073, HOM-080; boards HM02, HM03): the pure core
// workspace/logic/homeDrop.js, the vendored B1 Dropzone (app/vendor/yravg-b1/components/dropzone.t1.jsx), its strings in every language,
// and the wiring (HomeDrop imports through importFile, the global drop overlay stays off on Home only).
// Usage: node scripts/test-home-drop.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as D from '../src/workspace/logic/homeDrop.js';
import { guardUpload, MAX_UPLOAD_BYTES, CONTEXT_EXTS, PHOTO_EXTS } from '../src/io/uploadGuard.js';
import home from '../src/i18n/ws/home.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

// ---- HOM-021: every extension the importer reads, .sprj included; nothing it refuses
eq(D.ACCEPT, ['.slv', '.yrm', '.ifc', '.xer', '.xlsx', '.xlsm', '.json', '.xml', '.p6xml', '.sprj', '.mpp', '.sm', '.txt', '.csv', '.pdf', '.docx', '.eml', '.jpg', '.jpeg', '.png'], 'accept list = the guard signature table, in its order, then the documents read as context (WF-T02), then site photos (WF-T13)');
ok(D.ACCEPT.includes('.sprj'), 'HOM-021: .sprj is accepted (the accept lists of today leave it out)');
ok(D.ACCEPT.includes('.mpp') && !/cannot open/.test(guardUpload(new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 1]), 'x.mpp') || '') && D.ACCEPT.includes('.pdf') && !D.ACCEPT.includes('.spp'), '.mpp is offered (IMP-004: io/mpp.js reads it); .pdf is, as a chat reference; .spp (no reader) is not');
eq(D.ACCEPT.filter(e => !CONTEXT_EXTS.includes(e.slice(1)) && !PHOTO_EXTS.includes(e.slice(1)) && /cannot open/.test(guardUpload(new Uint8Array([0x41]), 'x' + e) || '')), [], 'the guard has a reader for every accepted schedule extension (none answers "cannot open"); documents go to agent/contextRead.js');
ok(/cannot open/.test(guardUpload(new Uint8Array([0x41]), 'x.pdf') || ''), 'control: the guard does say "cannot open" for .pdf');
eq(D.MAX_BYTES, MAX_UPLOAD_BYTES, 'maxSize is the guard limit');
eq(D.MAX_BYTES, 52428800, '50 MB = 50 x 1024 x 1024 = 52 428 800 bytes');

// ---- HOM-025: several files, the first is imported and the page says how many were left out
eq(D.dropNote(0), null, 'no file: no note');
eq(D.dropNote(1), null, 'one file: no note');
eq(D.dropNote(2), { key: 'ws.home.dz_left_1', vals: { n: 1 } }, 'two files: one left out (singular)');
eq(D.dropNote(3), { key: 'ws.home.dz_left_n', vals: { n: 2 } }, 'three files: two left out');
eq(D.dropNote('x'), null, 'a bad count gives no note');
eq(home.en['ws.home.dz_left_n'].replace('{n}', '2'), '2 other files were not imported. Drop one file at a time.', 'HOM-025 sentence, as the PRD writes it');
eq([0, 1, 2, 3].map(D.takes), [true, false, false, false], 'first-of-many: only the first upload (index 0) of a batch imports');

// ---- the Dropzone's own text goes through tr: the guard messages on a refused row, ws.home.dz_* for the rest
eq(D.dzText('too_large', { size: 60 * 1048576 }), { key: 'import.guard_too_big', vals: { mb: '60.0', max: 50 } }, 'an oversize row shows the guard message (60 MB file)');
eq(D.dzText('unsupported', { ext: 'pdf' }), { key: 'parity.import_unsupported', vals: { ext: '.pdf' } }, 'a wrong type row shows the guard message');
eq(D.dzText('release', { n: 1 }), { key: 'ws.home.dz_release_1', vals: { n: 1 } }, 'release, one file');
eq(D.dzText('release', { n: 4 }), { key: 'ws.home.dz_release_n', vals: { n: 4 } }, 'release, four files');
eq(D.dzText('uploaded', { n: 1 }).key, 'ws.home.dz_uploaded_1', 'one file read');
eq(D.dzText('drop').key, 'ws.home.dz_drop', 'a plain key maps to ws.home.dz_<key>');
eq(D.dzText('nonsense'), null, 'an unknown key falls back to the vendored English');
const missing = D.DZ_KEYS.flatMap(k => ['en', 'id'].filter(l => !home[l]['ws.home.dz_' + k]).map(l => l + ':' + k));
eq(missing, [], 'every Dropzone key has a string in every language');
eq(['hint', 'left_1', 'left_n', 'one_at_a_time', 'region', 'release_1', 'release_n', 'uploaded_1', 'uploaded_n'].flatMap(k => ['en', 'id'].filter(l => !home[l]['ws.home.dz_' + k]).map(l => l + ':' + k)), [], 'the Home-only Dropzone strings exist in every language');

// ---- the vendored piece: copied, converted for React 18, names its source
const dz = read('vendor/yravg-b1/components/dropzone.t1.jsx');
ok(/src\/own\/components\/dropzone\.t1\.tsx/.test(dz) && /a86681b5de28c47e14abcb3d55d4caaa3d671593/.test(dz), 'the vendored file names its source path and commit');
ok(/export function Dropzone\(/.test(dz) && /ui-dzc__area/.test(dz) && /ui-dzc__bar/.test(dz), 'it is the B1 Dropzone (same component, same classes)');
ok(!/precedence="|<style href="/.test(dz), 'React 19 <style href precedence> is replaced (React 18 does not hoist it)');
ok(!/\buse\(|: React\.|type DragEvent|: string\b/.test(dz), 'no TypeScript and no React 19-only API left');
ok(/import \{ useCss \} from "\.\.\/_shared\.tsx"/.test(dz), 'the CSS is injected once with the shared useCss');
ok(/prefers-reduced-motion: reduce/.test(dz), 'HOM-073: the vendored CSS turns off animation under reduced motion');
ok(/`components\/dropzone\.t1\.jsx`/.test(read('vendor/yravg-b1/README.md')), 'the vendor README lists the file');

// ---- the view: one import path, the overlay rule, the mount
const view = read('src/views/HomeDrop.jsx');
ok(/app\.importFile\(file, \{ preview: true \}\)/.test(view), 'HOM-021: HomeDrop imports through importFile(file, { preview: true })');
ok(!/readSchedule|arrayBuffer|FileReader/.test(view), 'no new reader in the view');
ok(/accept=\{D\.ACCEPT\}/.test(view) && /maxSize=\{D\.MAX_BYTES\}/.test(view), 'HOM-027: accept and maxSize come from the guard');
ok(/<HomeDrop app=\{app\} v=\{v\} \/>/.test(read('src/views/HomeTab.jsx')), 'HomeTab mounts HomeDrop');
ok(/v\.dropOver && st\.tab !== 'home'|v\.dropOver && this\.state\.tab !== 'home'/.test(read('src/App.jsx')), 'HOM-020: the global drop overlay does not show on Home');
const css = read('src/views/home-page.css');
ok(/max-width: 1099px\)[^}]*\.home-drop \.ui-dzc/.test(css.replace(/\n/g, ' ')), 'HOM-080: no Dropzone below 1100 px');
ok(/prefers-reduced-motion: reduce/.test(css), 'HOM-073: the Home highlight does not animate under reduced motion');
ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), 'home-page.css holds no hex colour (tokens only)');
ok(/\.sprj/.test(read('src/views/Header.jsx')) && /\.sprj/.test(read('src/projects/ProjectsTab.jsx')), 'HOM-021: the Open file pickers accept .sprj too');

// ---- drop + ask: several files in one drop or pick (planBatch) — the schedule imports, table files become chat references
eq(D.planBatch([]), { schedule: null, refs: [], compare: null, left: [] }, 'no file: nothing to do');
eq(D.planBatch(['a.xer']), { schedule: 0, refs: [], compare: null, left: [] }, 'one schedule: it imports');
eq(D.planBatch(['a.xer', 'b.xlsx']), { schedule: 0, refs: [1], compare: null, left: [] }, 'XER + workbook: the XER imports, the workbook is a reference');
eq(D.planBatch(['b.xlsx', 'a.XER']), { schedule: 1, refs: [0], compare: null, left: [] }, 'workbook first: the XER (any case) still imports, the workbook is a reference');
eq(D.planBatch(['b.xlsx', 'c.csv']), { schedule: 0, refs: [1], compare: null, left: [] }, 'only tables: the first is tried as a schedule (a reference if it has no task table)');
eq(D.planBatch(['a.xer', 'b.xml', 'c.xlsx']), { schedule: 0, refs: [2], compare: 1, left: [] }, 'WF-T01: a second schedule file is offered as a compare, not left out');
eq(D.planBatch(['a.xer', 'b.xer', 'c.xer', 'd.pdf']), { schedule: 0, refs: [3], compare: 1, left: [2] }, 'a third schedule file is left out (one compare at a time)');
eq(D.planBatch(null), { schedule: null, refs: [], compare: null, left: [] }, 'bad input: nothing');

// ---- chat references (workspace/logic/chatRefs.js): a reconciliation-style workbook, synthetic values
{
  const R = await import('../src/workspace/logic/chatRefs.js');
  const day = (iso) => Date.parse(iso + 'T00:00:00Z') / 60000; // readDsvBook: a date cell = integer minutes since 1970
  const book = { sheets: [
    { name: 'Summary', rows: [['Demo reconciliation summary'], [], ['Line items assessed', 46], ['Compliant', 9], ['Late', { v: 37, f: '=COUNTIF(X:X,">0")' }], ['Largest slip (days)', 28, null, null]] },
    { name: 'Reconciliation', rows: [['No.', 'Item', 'Need date', 'Ready date'], ['DEMO-001', 'Spool', day('2027-03-08'), day('2027-03-06')]] },
    { name: 'Empty', rows: [[], [null, '']] },
  ] };
  const ref = R.refFromBook('demo.xlsx', 1234, book);
  eq(ref.sheets.map(s => [s.name, s.rows.length]), [['Summary', 5], ['Reconciliation', 2]], 'empty rows and the empty sheet are dropped');
  eq(ref.sheets[0].rows[3], ['Late', '37'], 'a formula cell gives its cached value');
  eq(ref.sheets[0].rows[4], ['Largest slip (days)', '28'], 'trailing empty cells are dropped');
  eq(ref.sheets[1].rows[1], ['DEMO-001', 'Spool', '2027-03-08', '2027-03-06'], 'date cells (whole days in minutes) read as YYYY-MM-DD');
  eq(R.refFromBook('x', 0, { sheets: [{ name: 'S', rows: [[46, 1440, 2.5]] }] }).sheets[0].rows[0], ['46', '1440', '2.5'], 'small numbers stay numbers (1440 min = 1970-01-02 is not read as a date)');
  const txt = R.refFromText('list.csv', 10, '﻿a,b\r\n\r\n"x",2\n');
  eq(txt.sheets[0].rows, [['a', 'b'], ['x', '2']], 'CSV: BOM, blank lines and quotes handled');
  const blk = R.refsBlock([ref]);
  ok(blk.startsWith('The planner attached these files as references') && blk.includes('### demo.xlsx · sheet Reconciliation (2 rows)') && blk.includes('DEMO-001 | Spool | 2027-03-08 | 2027-03-06'), 'refsBlock: titled sheets, one line per row');
  eq(R.refsBlock([]), '', 'refsBlock: no refs, no text');
  const cut = R.refsBlock([ref], 200);
  ok(cut.length < 320 && /\[\d+ more rows not sent: the references are cut at 200 characters\]/.test(cut), 'refsBlock: cut at max on a row boundary, the cut said');
  const ro = R.refReadout([ref]);
  ok(ro.includes('**Reference: demo.xlsx** · Summary (5 rows), Reconciliation (2 rows)') && ro.includes('- Line items assessed: 46') && /does not read free tables/.test(ro), 'refReadout: sheets, first rows as label: value, and that a model is needed');
  eq(R.refKey(ref), 'demo.xlsx:1234', 'refKey = name + size');
}
// ---- wiring: Send imports a waiting file first; Home imports are saved as a new schedule; no task table on Home = a reference
{
  const cmp = read('src/views/HomeComposer.jsx'), io = read('src/state/io.js'), dz = read('src/views/HomeDrop.jsx'), ag = (read('src/state/agentChat.js') + read('src/state/agentChatTurns.js'));
  ok(/if \(v\.importPreview && v\.onPreviewConfirm\) \{ v\.onPreviewConfirm\(\); app\.setState\(s => s, \(\) => \(app\.projAfterFiling \? app\.projAfterFiling\(\(\) => ask\(typed\)\) : ask\(typed\)\)\); return; \}/.test(cmp), 'Send with an import check open: import first, then ask once it is filed (WF-T01: after the parent prompt when one opens)');
ok(/if \(this\.state\.projUi\.parentFor\) this\._afterParent = fn; else fn\(\);/.test(read('src/state/projects.js')) && /if \(after\) after\(\);/.test(read('src/state/projects.js')), 'the held question runs after the parent prompt is answered, whatever the choice');
  ok(cmp.includes("v.onAgentSend(t, 'planner', { refs, ") && !cmp.includes('refsBlock(refs)'), 'the references go with the question (rules / local model); a server turn gets them once, in its context (chat/digest.js)');
  ok(/type="file" hidden multiple accept/.test(cmp), 'the attach button picks several files');
  ok(io.includes('if (home) opts = { toProject: true, asRef: true, ...opts };') && io.includes('if (opts && opts.asRef) return this.chatRefAdd(file);'), 'Home: a new schedule in Projects; no task table becomes a reference');
  ok(dz.includes('D.planBatch(b.map(x => x.file.name))') && dz.includes('app.chatRefAdd(x.file)'), 'the Dropzone batch follows planBatch');
  ok(ag.includes('this.importPicked(fs)') && io.includes('const b = planBatch(fs.map(f => f.name));'), 'the composer attach follows planBatch (state/io.js importPicked)');
  ok(io.includes('homeCompare: compareEntry(fs[b.compare])') && dz.includes('i === plan.compare ?') && dz.includes('D.compareEntry(x.file)'), 'WF-T01: attach and drop both keep a second schedule as the compare chip');
  ok(cmp.includes('data-testid="home-cmp-att-schedule"') && cmp.includes('data-testid="home-cmp-att-compare"') && cmp.includes('onClick={sched.remove}'), 'WF-T01: the schedule file and the second schedule show as chips; the schedule chip removes (cancels the check) before Send');
  for (const k of ['ws.home.att_ready', 'ws.home.att_reading', 'ws.home.att_compare', 'ws.home.att_comparing', 'ws.home.att_cmp_failed']) ok(home.en[k] && home.id[k], 'string ' + k + ' in en and id');
  for (const k of ['ws.home.refs', 'ws.home.ref_tip', 'ws.home.ref_sheets_1', 'ws.home.ref_sheets_n', 'ws.home.ref_remove']) ok(home.en[k] && home.id[k], 'string ' + k + ' in en and id');
}

// ---- Home suggestions (workspace/logic/homeSuggest.js): what to do with the dropped or open schedule, by file type and content
{
  const S = await import('../src/workspace/logic/homeSuggest.js');
  const proj = { activities: [{ id: 'A', preds: [] }, { id: 'B', preds: [{ id: 'A' }] }], resources: [] };
  const fx = S.facts(proj, 'xer');
  eq(fx, { kind: 'XER', activities: 2, links: 1, resources: 0, costed: false, p6: true }, 'facts: counts, kind upper-cased, an XER is a P6 file');
  const s = S.suggest(fx);
  eq(s.ask.map(x => x.id), ['overview', 'critical', 'drag'], 'ask: overview, critical, drag (no resources: no over-capacity question)');
  eq(s.open.map(x => x.id), ['dcma', 'scorecard', 'fuse', 'parity', 'acumen', 'compare'], 'open: Assure (DCMA, scorecard, Fuse, parity), Acumen Risk, Compare; no cost: no Crash');
  eq(s.ask[0].act, { ask: 'Analyze this schedule' }, 'the overview asks the wording the rules answer with the insights');
  eq(s.open.find(x => x.id === 'acumen').act, { tab: 'risk', sub: 'acumen' }, 'Acumen Risk opens Risk · Acumen Risk');
  eq(s.open[0].act, { tab: 'assurance', sub: 'quality' }, 'DCMA opens Assure · Quality');
  const xl = S.suggest(S.facts({ ...proj, resources: [{ id: 'R', rate: 50 }] }, 'XLSX'));
  ok(!xl.open.some(x => x.id === 'parity' || x.id === 'compare') && xl.open.some(x => x.id === 'crash') && xl.ask.some(x => x.id === 'overload'), 'a workbook: no P6 parity / compare; a resource rate brings Crash and the over-capacity question');
  eq(S.suggest(S.facts({ activities: [] }, 'XER')), { ask: [], open: [] }, 'no activities: nothing to suggest');
  eq(S.suggest(null), { ask: [], open: [] }, 'bad input: nothing');
  for (const it of [...s.ask, ...s.open, ...xl.ask, ...xl.open]) ok(home.en[it.label] && home.en[it.why] && home.id[it.label] && home.id[it.why], 'strings for ' + it.id + ' in en and id');
  const tab = read('src/views/HomeTab.jsx');
  ok(/if \(shownWin\(c\) && app\.wsClose\) \{ app\.wsClose\(c\.featureId\); return; \}/.test(tab), 'a Home menu item whose window shows closes it on the next click');
  ok(read('src/views/HomeImport.jsx').includes("data-testid=\"home-imp-fold\"") && home.en['ws.home.imp_sum'], 'the import check folds to one line');
}

// ---- WF-T01: a second schedule in the drop is compared (agent/compareDrop.js): a later update of the open project becomes Update N, else apart
{
  const C = await import('../src/agent/compareDrop.ts');
  eq(D.compareEntry({ name: 'b.xer', size: 9 }), { file: { name: 'b.xer', size: 9 }, name: 'b.xer', size: 9, phase: 'waiting', message: '' }, 'compareEntry: the chip state of a file');
  const act = { project: { id: 7, code: 'DEP' }, cutoff: { id: 'c1' } };
  eq(C.compareRoute({ active: act, match: { projectId: 7 } }), 'update', 'route: the match is the open project -> Update N');
  eq(C.compareRoute({ active: act, match: { projectId: 8 } }), 'apart', 'route: another library project -> apart');
  eq(C.compareRoute({ active: act, match: { projectId: 7, blocked: true } }), 'apart', 'route: a read-only match -> apart');
  eq(C.compareRoute({ active: null, match: { projectId: 7 } }), 'apart', 'route: nothing filed -> apart');
  const o = { dataDate: '2025-02-24' }, n = { dataDate: '2025-01-27T08:00' };
  eq(C.byDataDate(o, n), [n, o], 'byDataDate: older data date first');
  eq(C.byDataDate(n, o), [n, o], 'byDataDate: already in order');
  eq(C.byDataDate({ dataDate: '' }, o).map(x => x.dataDate), ['', '2025-02-24'], 'byDataDate: no date keeps the order');
  // a stub App: the open project DEP v1; the dropped file shares its IDs -> saved as Update 2, opened, the question asked of it
  const T = '\t', xer = ['ERMHDR' + T + '19.12', '%T' + T + 'PROJECT', ['%F', 'proj_id', 'proj_short_name', 'clndr_id', 'plan_start_date', 'last_recalc_date'].join(T), ['%R', 1, 'SYN', 1, '2025-01-06 08:00', '2025-02-24 08:00'].join(T),
    '%T' + T + 'CALENDAR', ['%F', 'clndr_id', 'default_flag', 'clndr_name', 'day_hr_cnt'].join(T), ['%R', 1, 'Y', 'Std', 8].join(T),
    '%T' + T + 'TASK', ['%F', 'task_id', 'proj_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt'].join(T),
    ['%R', 11, 1, 1, 'A1', 'Dig', 'TT_Task', 'TK_NotStart', 16, 16].join(T), ['%R', 12, 1, 1, 'A2', 'Pour', 'TT_Task', 'TK_NotStart', 8, 8].join(T),
    '%T' + T + 'TASKPRED', ['%F', 'task_pred_id', 'task_id', 'pred_task_id', 'pred_type', 'lag_hr_cnt'].join(T), ['%R', 21, 12, 11, 'PR_FS', 0].join(T), '%E'].join('\r\n');
  const file = { name: 'dep-02.xer', size: xer.length, arrayBuffer: async () => new TextEncoder().encode(xer).buffer };
  const stub = (match) => {
    const log = [], app = { state: { homeCompare: D.compareEntry(file), projRows: [{ id: 7, code: 'DEP', cutoffs: [{ id: 'c1' }, { id: 'c2' }] }], startDate: '2025-01-06' }, project: { name: 'DEP', activities: [{ id: 'A1' }, { id: 'A2' }] },
      setState(x, cb) { this.state = { ...this.state, ...(typeof x === 'function' ? x(this.state) : x) }; if (cb) cb(); },
      projActive: () => act, projUpdateMatch: async (p) => { log.push('match ' + p.activities.map(a => a.id).join(',')); return match; },
      projAddAsUpdate: async (id, src) => { log.push('add ' + id + ' ' + src.meta.dataDate); return { id: 'c2', label: 'Update 2' }; },
      projOpen: async (row, cid) => { log.push('open ' + row.code + ' ' + cid); return true; },
      agentPush: (m) => log.push('push ' + m.role + ': ' + m.text.slice(0, 60)), agentSend: async (q, by, o) => log.push('ask ' + q + ' refs ' + o.refs.length),
      importFile: async (f, o) => log.push('import ' + f.name + ' ' + JSON.stringify(o)) };
    return { app, log };
  };
  const u = stub({ projectId: 7, code: 'DEP', shared: 2, total: 2 });
  const r = await C.compareDropped(u.app, u.app.state.homeCompare, '', [{ name: 'letter.pdf' }]);
  eq(r, { ok: true, route: 'update' }, 'update: ok');
  eq(u.log.slice(0, 3), ['match A1,A2', 'add 7 2025-02-24T08:00', 'open DEP c2'], 'update: matched on its IDs, saved as Update 2 with the file data date, opened');
  ok(/^push agent: \*\*dep-02\.xer\*\* is a later update of DEP: saved as \*\*Update 2/.test(u.log[3]) && u.log[4] === 'ask What changed since last update? refs 1', 'update: says what it did, then asks "what changed since last update" with the attached files');
  eq(u.app.state.homeCompare, null, 'update: the chip is gone');
  const w = stub(null), r2 = await C.compareDropped(w.app, w.app.state.homeCompare, 'Which finishes later?');
  const iImp = w.log.indexOf('import dep-02.xer {"toProject":true}'), iQ = w.log.indexOf('push user: Which finishes later?');
  ok(r2.ok && r2.route === 'apart' && iImp >= 0 && iQ > iImp && /^push agent: \*\*dep-02\.xer\*\* (compared with|could not be compared)/.test(w.log[iQ + 1]), 'apart: the file opens as its own project, then the question and the comparison answer land in its thread');
  const bad = stub(null); bad.app.state.homeCompare = D.compareEntry({ name: 'x.xer', size: 1, arrayBuffer: async () => new TextEncoder().encode('nope').buffer });
  const r3 = await C.compareDropped(bad.app, bad.app.state.homeCompare);
  ok(!r3.ok && bad.app.state.homeCompare.phase === 'failed' && bad.app.state.homeCompare.message && !bad.log.length, 'an unreadable file: the chip says why, nothing is saved or asked  → ' + (bad.app.state.homeCompare.message || ''));
}

console.log(fails ? `test-home-drop: ${fails} FAILED` : 'test-home-drop: all passed');
process.exit(fails ? 1 : 0);
