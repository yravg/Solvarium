// Home tab step 6 (docs/roadmap/home-tab.md; PRD HOM-022, 023, 060, 061, 063, 080; boards HM03, HM04, HM07): the pure core
// workspace/logic/homeImport.js (error panel, copy text, the check in the composer, which section shows when), one synthetic file per
// guard case through the real guard and readers (HOM-061), the strings in every language and the wiring.
// Usage: node scripts/test-home-import.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as I from '../src/workspace/logic/homeImport.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { sizeProblem } from '../src/io/uploadGuard.js';
import { tr } from '../src/i18n/index.js';
import home from '../src/i18n/ws/home.json' with { type: 'json' };

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');
const enc = new TextEncoder();

// ---- HOM-060: the error panel model. importFileCore returns "<name>: <message>"; the panel shows the message unchanged, without the name
const damaged = 'This file is named .xer but its content is not a .xer schedule (it may be renamed or damaged). It was not opened.';
eq(I.failPanel({ name: 'broken.xer', message: 'broken.xer: ' + damaged }),
  { title: { key: 'ws.home.imp_fail_title', vals: { name: 'broken.xer' } }, message: damaged, note: 'ws.home.imp_fail_kept' }, 'panel: title names the file, the message is the reader text, the note says the project was kept');
eq(I.failPanel({ name: 'a.pdf', message: 'Solvarium cannot open .pdf files.' }).message, 'Solvarium cannot open .pdf files.', 'a message without the name prefix (a Dropzone refusal) stays as it is');
eq(I.failPanel({ name: 'x.xer', message: 'y.xer: text' }).message, 'y.xer: text', 'only the file\'s own name is stripped');
eq(I.failPanel({ name: '', message: '' }), { title: { key: 'ws.home.imp_fail_title', vals: { name: '' } }, message: '', note: 'ws.home.imp_fail_kept' }, 'blank input gives a blank panel, no throw');
eq(I.failPanel(null).message, '', 'null input: no throw');
eq(home.en['ws.home.imp_fail_title'].replace('{name}', 'broken.xer'), 'broken.xer was not opened', 'HM04 title, as the board writes it');
eq(home.en['ws.home.imp_fail_kept'], 'Your open project was not changed.', 'HM04 note, as the board writes it');
eq([home.en['ws.home.imp_try'], home.en['ws.home.imp_retry'], home.en['ws.home.imp_copy']], ['Try another file', 'Retry', 'Copy details'], 'HM04 buttons');
eq(I.copyDetails({ name: 'broken.xer', message: 'broken.xer: ' + damaged }), 'broken.xer\n' + damaged, 'Copy details: file name, new line, the message');

// ---- HOM-061: one synthetic file per guard case, through the real guard and readers; each panel shows its own text unchanged
const readErr = (name, bytes) => { try { readSchedule(bytes.buffer, name); return null; } catch (e) { return name + ': ' + e.message; } };
const cases = [
  ['too large', 'big.xer', sizeProblem(60 * 1048576), tr('import.guard_too_big', { mb: '60.0', max: 50 })], // 60 MB, refused before the bytes are read
  ['.mpp', 'plan.mpp', readErr('plan.mpp', new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 1, 2, 3, 4])), tr('import.mpp_xml')],
  ['empty', 'empty.xer', readErr('empty.xer', new Uint8Array()), tr('parity.import_empty')],
  ['unsupported', 'notes.pdf', readErr('notes.pdf', enc.encode('%PDF-1.4 x')), tr('import.doc_context', { ext: '.pdf' })],
  ['damaged XML', 'cut.xml', readErr('cut.xml', enc.encode('<Project><Tasks><Task>')), tr('parity.import_xml_malformed', { detail: tr('parity.import_xml_not_closed', { root: 'Project' }) })],
  ['no activities', 'none.xml', readErr('none.xml', enc.encode('<Project xmlns="http://schemas.microsoft.com/project"><Tasks></Tasks></Project>')), tr('parity.import_no_activities')],
  ['renamed (HOM-060 example)', 'broken.xer', readErr('broken.xer', enc.encode('hello, this is not a schedule')), damaged],
];
for (const [label, name, msg, want] of cases) eq(I.failPanel({ name, message: msg }).message, want, 'HOM-061 ' + label + ': the panel shows the guard text unchanged');
eq(new Set(cases.map(c => c[3])).size, cases.length, 'HOM-061: every case has its own message');

// ---- HOM-022 / 023: the check inside the composer, from state.importPreview
const proj = { activities: [{ id: 'A', preds: [] }, { id: 'B', preds: [{ id: 'A' }] }, { id: 'C', preds: [{ id: 'A' }, { id: 'B' }] }] }; // links: 0 + 1 + 2 = 3
const prev = { kind: 'XER', name: 'demo.xer', project: proj, file: { size: 125440 }, meta: { dataDate: '2024-07-15', warnings: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'] } };
eq(I.checkModel(prev), {
  kind: 'XER', badge: 'import.fmt_XER', name: 'demo.xer', size: { key: 'ws.home.imp_kb', vals: { n: 123 } }, // 125 440 / 1024 = 122.5 -> 123 KB
  activities: 3, links: 3, dataDate: '2024-07-15', warnings: 7, lines: ['w1', 'w2', 'w3', 'w4', 'w5'], more: 2, projects: [], projId: null,
}, 'check: badge, name, size, activities, links (0+1+2), data date, 7 warnings shown 5 and +2');
eq(I.checkModel({ kind: 'SM', name: 'j.sm', project: { activities: [] }, meta: { day0: '2024-07-15' } }).dataDate, '2024-07-15', 'data date falls back to day 0, as the dialog does');
eq(I.checkModel({ kind: 'SM', name: 'j.sm', project: { activities: [] }, meta: {} }).dataDate, '—', 'no data date: a dash');
eq(I.checkModel({ kind: 'XER', name: 'd.xer', project: { activities: [] }, meta: { dataDate: '2025-01-27T08:00', day0: '2025-01-06' } }).dataDate, '2025-01-27', 'WF-T07: an XER data date shows as its day (no time), never the project start');
eq(I.checkModel({ kind: 'SM', name: 'j.sm', project: { activities: [] } }).warnings, 0, 'no meta: no warnings, no throw');
eq(I.checkModel(null), null, 'no preview: no check');
eq(I.sizeText(0), { key: 'ws.home.imp_kb', vals: { n: 1 } }, 'size: under 1 KB reads 1 KB');
eq(I.sizeText(1048575), { key: 'ws.home.imp_kb', vals: { n: 1024 } }, 'size: 1 048 575 B = 1023.999 KB -> 1024 KB');
eq(I.sizeText(11.2 * 1048576), { key: 'ws.home.imp_mb', vals: { n: '11.2' } }, 'size: 11.2 MB, one decimal');
const meta = { projId: 2, projects: [{ id: 1, tasks: 5, shortName: 'P1' }, { id: 2, tasks: 9, shortName: 'P2' }, { id: 3, tasks: 0, shortName: 'P3' }, { id: 4, tasks: 4, shortName: 'S' }], stubProjects: [{ id: 4 }] };
eq(I.previewProjects(meta).map(p => p.id), [1, 2], 'XER project picker (HOM-024): the subject and other real projects; no empty project, no stub');
eq(I.previewProjects({ ...meta, otherSubjects: [{ id: 1 }] }).map(p => p.id), [1, 2], 'with otherSubjects, only those and the subject');
eq(I.checkModel({ kind: 'XER', name: 'm.xer', project: proj, meta }).projId, '2', 'the check carries the picked project id as text');

// ---- HOM-022, 060, 080: which section shows in which state (HM03 Reading / Checked, HM04, HM07 Drop)
const view = (o) => I.homeView(o);
eq(view({}), { slot: null, drop: true, recent: true }, 'idle: composer plain, Dropzone and Recent show');
eq(view({ phase: 'reading' }), { slot: null, drop: true, recent: false }, 'HM03 Reading, wide: progress in the Dropzone row, Recent folds away');
eq(view({ phase: 'reading', narrow: true }), { slot: 'reading', drop: true, recent: false }, 'reading at 1024 px: no Dropzone, so the progress line sits in the composer');
eq(view({ preview: true }), { slot: 'check', drop: true, recent: true }, 'HM03 Checked: the check in the composer, Recent back');
eq(view({ phase: 'failed' }), { slot: 'fail', drop: false, recent: true }, 'HM04: the error panel in the composer, the Dropzone folds away');
eq(view({ phase: 'failed', preview: true }), { slot: 'fail', drop: false, recent: true }, 'a failure shows over an older check');
eq(view({ over: true }), { slot: null, drop: true, recent: true }, 'HM02 wide: the Dropzone takes the drop');
eq(view({ over: true, narrow: true }), { slot: 'drop', drop: true, recent: true }, 'HM07 Drop: at 1024 px the composer takes the drop highlight');
eq(view({ over: true, phase: 'failed' }), { slot: 'drop', drop: false, recent: true }, 'a drag while the Dropzone is folded: the composer takes it');
eq(view({ over: true, narrow: true, phase: 'reading' }), { slot: 'drop', drop: true, recent: false }, 'a drag wins the slot while reading');
eq(I.FORMATS, ['.xer', '.xml', '.p6xml', '.json', '.sprj', '.xlsx', '.xlsm', '.csv', '.sm'], 'HM07 Drop: the format list as the board shows it');

// ---- HOM-063: a connected model that cannot be reached
const chat = { value: 'anthropic', model: 'claude-x' };
eq(I.modelDown(chat, [{ role: 'user', text: 'q' }, { role: 'agent', mode: 'rules', warn: true, down: true }]), true, 'the last reply says the provider failed: down');
eq(I.modelDown(chat, [{ role: 'agent', down: true }, { role: 'user', text: 'q' }, { role: 'agent', mode: 'llm:anthropic/claude-x' }]), false, 'a later reply from the model: not down');
eq(I.modelDown({ value: 'rules' }, [{ role: 'agent', down: true }]), false, 'rules chosen: nothing to reach');
eq(I.modelDown(chat, []), false, 'no reply yet: not down');
eq(I.modelDown(null, null), false, 'no input: no throw');
ok(/down: true/.test((read('src/state/agentChat.js') + read('src/state/agentChatTurns.js'))), 'HOM-063: the provider-failure reply is marked down');

// ---- strings: every new key in en and id
const keys = Object.keys(home.en).filter(k => k.startsWith('ws.home.imp_') || k === 'ws.home.cmp_model_down');
ok(keys.length >= 18, 'the step 6 strings exist (' + keys.length + ')');
eq(keys.filter(k => !home.id[k]), [], 'every step 6 string has an Indonesian text');

// ---- wiring
const io = read('src/state/io.js'), app = read('src/App.jsx'), tab = read('src/views/HomeTab.jsx'), cmp = read('src/views/HomeComposer.jsx'), hi = read('src/views/HomeImport.jsx');
ok(/tab === 'home'/.test(io) && /homeImport:/.test(io), 'HOM-060: importFile keeps a Home failure in state.homeImport');
ok(/if \(home\)[\s\S]{0,200}else if \(err && typeof err === 'string' && this\.toastError\)/.test(io), 'HOM-060: no toast for a Home failure; other tabs keep it');
ok(/v\.importPreview && this\.state\.tab !== 'home'/.test(app), 'HOM-023: no ImportPreview modal on Home; other tabs keep it');
ok(/sheetPick/.test(app) && /sprjLogin/.test(app), 'HOM-024: the sheet picker and Spider login dialogs stay mounted for every tab');
ok(/onPreviewConfirm/.test(hi) && /onPreviewCancel/.test(hi) && /onPreviewPick/.test(hi), 'HOM-023: the check reuses previewConfirm, the cancel and the project pick');
ok(/role="alert"/.test(hi), 'HOM-060: the panel has role="alert"');
ok(/<HomeComposer app=\{app\} v=\{.*\} top=\{<HomeImport /.test(tab), 'HomeTab passes the slot to the composer');
ok(read('src/state/io.js').includes("importPanel: s.tab !== 'home'"), 'WF-T07: a Home import does not pin the import summary panel over the chat (the check card showed it)');
ok(/\{top\}/.test(cmp), 'the composer renders the slot above the textarea');
ok(!/#[0-9a-fA-F]{3,8}\b/.test(read('src/views/home-page.css')), 'home-page.css holds no hex colour');
ok(/"test:home-import"/.test(read('package.json')), 'wired in package.json');

console.log(fails ? `test-home-import: ${fails} FAILED` : 'test-home-import: all passed');
process.exit(fails ? 1 : 0);
