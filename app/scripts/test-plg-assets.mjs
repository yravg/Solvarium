// PLG-010: data-pack installers (plugins/assets.js). A pack with every asset kind of PRD 6.2 installs into the stores Solvarium has, each row
// tagged with the extension key; uninstall leaves every browser store and the project byte-identical (stores that held data before, and stores
// the install created). A row the user already has is kept, an update re-installs cleanly, a calendar an activity uses is kept and reported.
//   node scripts/test-plg-assets.mjs
import * as E from '../src/engine/engine.js';
import { readAssets, assetCounts, installLocal, uninstallLocal, installProject, uninstallProject, projectReceipt, receiptKey, LOCAL_KINDS, PROJECT_KINDS } from '../src/plugins/assets.js';
import { ASSET_KINDS, validateManifest } from '../src/plugins/manifest.js';
import { serializeProject } from '../src/projects/store.js';
import { listLayouts } from '../src/analysis/gantt/layouts.js';
import { loadSchemes, activeScheme } from '../src/analysis/quality/schemeStore.js';
import { listTemplates } from '../src/workspace/logic/templateLib.js';
import { loadWiki } from '../src/workspace/logic/wiki.js';
import { wbsPaths } from '../src/workspace/logic/wbsCodes.js';
import { presetScheme } from '../src/analysis/quality/metrics.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const enc = (s) => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const memStore = (init = {}) => { const m = { ...init }; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, dump: () => JSON.stringify(Object.keys(m).sort().map(k => [k, m[k]])), raw: m }; };

const strict = { ...presetScheme('DCMA14'), preset: null, from: 'DCMA14' };
const FILES = {
  'a/templates.json': [{ name: 'Pack template', params: [], activities: [{ id: 'T1', name: 'One', dur: 3 }, { id: 'T2', name: 'Two', dur: 2, preds: ['T1'] }] }],
  'a/layout.json': { id: 'lookahead', name: 'Three-week look-ahead', settings: { zoom: 'day', labelFields: ['name', 'sd', 'fd'] } },
  'a/checks.json': { id: 'strict', name: 'DCMA strict', attach: true, ...strict, metrics: strict.metrics.map(m => (m.code === 'FL1' ? { ...m, filter: 'normal AND incomplete AND tf_wd > 22' } : m)) },
  'a/wiki.json': [{ id: 'howto', title: 'How the pack works', body: 'Read me.' }],
  'a/calendars.json': [{ id: 'off7', name: 'Offshore 7-day', week: [1, 1, 1, 1, 1, 1, 1], holidays: ['2024-08-17'] }, { id: 'rot14', name: '14/14 rotation', week: [1, 1, 1, 1, 1, 1, 1], rotation: { on: 14, off: 14, from: '2024-07-15' } }],
  'a/fields.json': [{ code: 'TRADE', name: 'Trade', type: 'text' }, { code: 'LOOK', name: 'Look-ahead week', type: 'number' }],
  'a/codes.json': { code: 'ZONE', name: 'Zone', values: [{ value: 'N', label: 'North' }, { value: 'S', label: 'South' }] },
  'a/wbs.json': { paths: ['Offshore / Mobilisation', 'Offshore / Installation'] },
  'a/reports.json': { id: 'lookahead', name: 'Look-ahead sheet', columns: ['id', 'name', 'start', 'finish'] },
  'a/print.spd': '// print\nSM_SETDUR(A4, 6)\n',
  'a/jobs.json': [{ id: 'j1', title: 'Look three weeks ahead', text: 'What starts in the next 15 working days?' }],
  'a/risks.json': [{ id: 'weather', title: 'Weather downtime', prob: 30 }],
  'a/rates.json': [{ id: 'crane', name: 'Crane barge', rate: 1200 }],
  'a/workbooks.json': [{ id: 'cost', name: 'Cost sheet standard' }],
  'a/tour.json': [{ id: 'step1', title: 'Open the look-ahead layout' }],
  'a/dash.json': { kind: 'solvarium.dashboard-template', v: 1, id: 'weekly', name: 'Weekly board', widgets: [] },
};
const KIND_FILE = { templates: 'a/templates.json', layouts: 'a/layout.json', checks: 'a/checks.json', wiki: 'a/wiki.json', calendars: 'a/calendars.json', fields: 'a/fields.json', codes: 'a/codes.json',
  wbs: 'a/wbs.json', reports: 'a/reports.json', scripts: 'a/print.spd', jobs: 'a/jobs.json', risks: 'a/risks.json', rates: 'a/rates.json', workbooks: 'a/workbooks.json', tour: 'a/tour.json', dashboards: 'a/dash.json' };
const manifest = (version = '1.0.0', assets = Object.fromEntries(Object.entries(KIND_FILE).map(([k, p]) => [k, [p]]))) => ({ key: 'acme.pack', name: 'Acme pack', version, apps: ['solvarium'], author: { name: 'Acme Planning' }, assets });
const record = (m = manifest(), files = FILES) => ({ key: m.key, version: m.version, manifest: m, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc(v)])) });
const ctx = { user: 'u1', project: 'P1', now: Date.UTC(2026, 9, 24) };
const pctx = (p) => ({ E, startDate: '2024-07-15', now: ctx.now });

// ---------- the pack covers every kind and validates ----------
{
  const r = record();
  ok(validateManifest(r.manifest, { files: r.files }).ok, 'the test manifest is valid');
  ok(ASSET_KINDS.every(k => KIND_FILE[k]), 'the pack has a file for every asset kind of the manifest (' + ASSET_KINDS.length + ')');
  ok(JSON.stringify([...LOCAL_KINDS, ...PROJECT_KINDS].sort()) === JSON.stringify([...ASSET_KINDS].sort()), 'every kind has one installer, browser or project');
  const { items, errors } = readAssets(r);
  ok(!errors.length, 'every file reads: ' + errors.join('; '));
  const n = assetCounts(r);
  ok(n.calendars === 2 && n.fields === 2 && n.codes === 1 && n.wbs === 2 && n.scripts === 1 && n.templates === 1, 'counts per kind: ' + JSON.stringify(n));
  ok(items.scripts[0].name === 'print' && /SM_SETDUR/.test(items.scripts[0].text), 'a .spd file is one script named after the file');
  ok(items.codes[0].type === 'enum' && items.codes[0].options.length === 2, 'a code structure is an enum user field with its values');
}
// ---------- bad items are refused with the file named ----------
{
  const bad = { ...FILES, 'a/calendars.json': [{ id: 'x', name: 'Bad', week: [1, 1] }], 'a/fields.json': [{ code: 'Duration', name: 'D', type: 'text' }], 'a/layout.json': 'not json{' };
  const r = record(manifest(), { ...bad, 'a/layout.json': 'x' });
  r.files['a/layout.json'] = new TextEncoder().encode('not json{');
  const { errors } = readAssets(r);
  ok(errors.some(e => /a\/calendars\.json.*week/.test(e)), 'a calendar with a bad week is refused: ' + errors.join(' | '));
  ok(errors.some(e => /a\/fields\.json.*standard field/.test(e)), 'a field named like a standard field is refused');
  ok(errors.some(e => /a\/layout\.json: not valid JSON/.test(e)), 'a file that is not JSON is named');
  const dup = readAssets(record(manifest(), { ...FILES, 'a/fields.json': [{ code: 'T', name: 'T', type: 'text' }, { code: 'T', name: 'T2', type: 'text' }] }));
  ok(dup.errors.some(e => /listed twice/.test(e)), 'the same id twice in a pack is refused');
}

// ---------- browser stores: install, tagged, visible to the app; uninstall = byte-identical ----------
const seeded = () => memStore({
  'airl.templates.v1': JSON.stringify([{ name: 'Mine', params: [], activities: [{ id: 'M', name: 'M', dur: 1, preds: [], req: {} }] }]),
  'schedmate.gantt.layouts.v1': '[ {"id":"L1","name":"My layout","owner":"u1","scope":"user","project":"P1","settings":{},"savedAt":1} ]', // spaced on purpose: the bytes come back as they were
  'schedmate.schemes': JSON.stringify({ format: 'schedmate.schemes', version: 1, sets: [{ id: 's1', name: 'Mine', preset: 'DCMA14', metrics: [], custom: [], updated: 1 }], attach: { P1: 's1' } }),
  'other.key': 'untouched',
});
for (const [label, mk] of [['stores with the user\'s data', seeded], ['empty stores', () => memStore({ 'other.key': 'untouched' })]]) {
  const st = mk(), before = st.dump(), r = record();
  const res = installLocal(st, r, ctx);
  ok(['templates', 'layouts', 'checks', 'wiki'].every(k => (res.added[k] || []).length), label + ': every browser kind added rows: ' + JSON.stringify(res.added));
  const lay = listLayouts(st, { user: 'u1', project: 'P1' }).find(l => l.id === 'x:acme.pack:lookahead');
  ok(lay && lay.ext === 'acme.pack' && lay.settings.zoom === 'day', label + ': the layout is in the Gantt layout list of the user, tagged');
  ok(listLayouts(st, { user: 'u1', project: 'P2' }).some(l => l.id === 'x:acme.pack:lookahead'), label + ': an extension layout shows in every project of its user');
  ok(!listLayouts(st, { user: 'u2', project: 'P1' }).some(l => l.id === 'x:acme.pack:lookahead'), label + ': another user does not see it');
  ok(listTemplates(st).some(t => t.name === 'Pack template' && t.ext === 'acme.pack'), label + ': the template is in the template picker');
  const lib = loadSchemes(st);
  ok(lib.sets.some(s => s.id === 'x:acme.pack:strict' && s.ext === 'acme.pack') && lib.attach.P1 === 'x:acme.pack:strict', label + ': the check set is in the library and attached to the open project');
  ok(activeScheme({ an: {}, isDemo: false, project: { activities: [] }, store: { openId: 'P1' }, meta: {} }, st).name === 'DCMA strict', label + ': the Validation tab now runs the strict set');
  ok(loadWiki(st).pages.some(p => p.id === 'x:acme.pack:howto' && p.ext === 'acme.pack'), label + ': the wiki page is in the wiki');
  ok(st.getItem(receiptKey('acme.pack')), label + ': a receipt is kept under airl.x.<key>.assets');
  ok(st.getItem('other.key') === 'untouched', label + ': other keys untouched');
  ok(uninstallLocal(st, 'acme.pack') === true, label + ': uninstall finds the receipt');
  ok(st.dump() === before, label + ': uninstall leaves every browser store byte-identical');
  ok(uninstallLocal(st, 'acme.pack') === false, label + ': a second uninstall has nothing to do');
}
// ---------- the user's row with the same id is kept; an update re-installs ----------
{
  const st = memStore({ 'airl.templates.v1': JSON.stringify([{ name: 'Pack template', params: [], activities: [{ id: 'X', name: 'X', dur: 1 }] }]) }), before = st.dump();
  const res = installLocal(st, record(), ctx);
  ok(res.skipped.some(s => /Pack template.*kept yours/.test(s)) && !(res.added.templates || []).length, 'a template with the user\'s name is kept, not replaced');
  ok(JSON.parse(st.getItem('airl.templates.v1'))[0].activities[0].id === 'X', 'the user\'s template is unchanged');
  uninstallLocal(st, 'acme.pack');
  ok(st.dump() === before, 'uninstall after a skipped row is still byte-identical');
}
{
  const st = seeded(), before = st.dump();
  installLocal(st, record(), ctx);
  uninstallLocal(st, 'acme.pack'); installLocal(st, record(manifest('1.1.0')), ctx); // the install path of an update: old rows out, new rows in
  ok(listLayouts(st, { user: 'u1', project: 'P1' }).filter(l => l.id === 'x:acme.pack:lookahead').length === 1, 'an update leaves one copy of each row');
  uninstallLocal(st, 'acme.pack');
  ok(st.dump() === before, 'uninstall after an update is byte-identical');
}
{
  const st = seeded(), before = st.dump();
  installLocal(st, record(), ctx);
  const l = JSON.parse(st.getItem('schedmate.gantt.layouts.v1')); l.push({ id: 'L2', name: 'Made later', owner: 'u1', scope: 'user', project: 'P1', settings: {}, savedAt: 2 });
  st.setItem('schedmate.gantt.layouts.v1', JSON.stringify(l));
  uninstallLocal(st, 'acme.pack');
  const after = JSON.parse(st.getItem('schedmate.gantt.layouts.v1'));
  ok(after.length === 2 && after.some(x => x.id === 'L2') && !after.some(x => x.ext), 'a layout the user made while it was installed survives the uninstall; only the pack\'s row goes');
  ok(st.dump() !== before, '(and the store is then not the old bytes, as it should not be)');
}

// ---------- project stores: one copy back, byte-identical after uninstall ----------
{
  const P = E.buildConstruction(), before = serializeProject(P);
  const r = record(), res = installProject(P, r, pctx(P));
  ok(res && res.project !== P, 'install returns a new project (the caller commits it: one undo step)');
  ok(serializeProject(P) === before, 'the open project object is not mutated');
  const Q = res.project;
  ok(Q.calendars.off7 && Q.calendars.rot14 && Q.calendars.off7.isWork, 'the calendars are engine calendars on the project');
  const d = (iso) => Math.round((Date.parse(iso) - Date.parse('2024-07-15')) / 864e5);
  ok(!Q.calendars.off7.isWork[d('2024-08-17')] && Q.calendars.off7.isWork[d('2024-08-18')], 'a holiday is a non-working day, the next day (a Sunday) works on the 7-day calendar');
  ok(Q.calendars.rot14.isWork[0] && Q.calendars.rot14.isWork[13] && !Q.calendars.rot14.isWork[14] && !Q.calendars.rot14.isWork[27] && Q.calendars.rot14.isWork[28], 'the 14/14 rotation works 14 days and rests 14');
  const f49 = Q.ext.F49;
  ok(f49.fields.some(f => f.code === 'TRADE' && f.ext === 'acme.pack') && f49.fields.some(f => f.code === 'ZONE' && f.type === 'enum'), 'user fields and the code structure are F49 fields, tagged');
  ok(wbsPaths(Q).includes('Offshore / Installation') && wbsPaths(Q).includes('Offshore'), 'the WBS template paths show in the WBS structure');
  ok(Q.ext.PLG.reportLayouts.some(l => l.id === 'lookahead' && l.ext === 'acme.pack'), 'the report layout is on the project');
  ok(Q.ext.F71.scripts.some(s => s.id === 'x:print' && s.ext === 'acme.pack'), 'the script is a project script (F71)');
  ok(['jobs', 'risks', 'rates', 'workbooks', 'tour'].every(k => Q.ext.PLG[k] && Q.ext.PLG[k][0].ext === 'acme.pack'), 'the other kinds keep their rows on ext.PLG, tagged');
  ok(projectReceipt(Q, 'acme.pack') && projectReceipt(Q, 'acme.pack').version === '1.0.0', 'the receipt rides on the project (saved with the version)');
  ok(installProject(Q, r, pctx(Q)) === null, 'installing twice into the same project does nothing');
  const back = uninstallProject(Q, 'acme.pack');
  ok(back && !back.kept.length, 'uninstall keeps nothing');
  ok(serializeProject(back.project) === before, 'uninstall leaves the project byte-identical');
  ok(uninstallProject(back.project, 'acme.pack') === null, 'a project without the receipt has nothing to uninstall');
}
{ // a project with data in the same slots (F49 fields and values, F71 scripts, PLG report layouts)
  const P = E.buildConstruction();
  P.ext = { F49: { fields: [{ code: 'MINE', name: 'Mine', type: 'text' }], values: { A4: { MINE: 'x' } }, renames: {} }, F71: { scripts: [{ id: 's', name: 'Mine', text: '' }] }, PLG: { reportLayouts: [{ id: 'r', name: 'R', columns: [] }] } };
  const before = serializeProject(P), Q = installProject(P, record(), pctx(P)).project;
  ok(Q.ext.F49.fields.length === 4 && Q.ext.F49.values.A4.MINE === 'x', 'the pack adds beside the user\'s fields and keeps their values');
  ok(serializeProject(uninstallProject(Q, 'acme.pack').project) === before, 'uninstall over existing data is byte-identical');
}
{ // a calendar an activity was moved onto is kept and reported
  const P = E.buildConstruction(), Q = installProject(P, record(), pctx(P)).project;
  Q.activities = Q.activities.map((a, i) => (i === 3 ? { ...a, cal: 'off7' } : a));
  const back = uninstallProject(Q, 'acme.pack');
  ok(back.project.calendars.off7 && !back.project.calendars.rot14 && back.kept.some(k => /off7.*used by 1 activity/.test(k)), 'a calendar in use is kept with the reason; the unused one goes');
}
{ // the user's calendar with the same id is kept
  const P = E.buildConstruction(); P.calendars = { ...P.calendars, off7: E.makeCalendar('off7', 'Mine', [1, 1, 1, 1, 1, 0, 0], 0, 300) };
  const before = serializeProject(P), res = installProject(P, record(), pctx(P));
  ok(res.project.calendars.off7.name === 'Mine' && res.skipped.some(s => /off7.*kept yours/.test(s)), 'the user\'s calendar off7 is kept');
  ok(serializeProject(uninstallProject(res.project, 'acme.pack').project) === before, 'uninstall then leaves it byte-identical');
}
{ // a pack with only browser kinds touches no project
  const r = record(manifest('1.0.0', { layouts: ['a/layout.json'] }));
  ok(installProject(E.buildConstruction(), r, pctx()) === null, 'a pack with only browser kinds does not change the project');
}

console.log((fail ? 'FAILED ' : 'ok ') + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
