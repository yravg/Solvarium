// DSH step 7 (PRD 7.6, DSH-040..043): add-ins on the Dashboard. A template-only add-in (assets.dashboards) installs into the Board gallery with
// its source badge and leaves nothing behind on uninstall; a bad template file refuses the whole package; a code tile (dashboard.tile / kpi.card
// window) runs on the existing scope guard and host, cannot call a sol.* scope it did not declare, becomes a placeholder naming the add-in when it
// is uninstalled and stops with the reason when the add-in is killed; a page shared to the Showcase carries a stripped template that installs
// into the gallery from the post. Node, no browser.
//   node scripts/test-dashboard-addins.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { validateManifest, ASSET_KINDS } from '../src/plugins/manifest.js';
import { readAssets } from '../src/plugins/assets.js';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.js';
import { installPackage, uninstallPackage, consentModel } from '../src/workspace/logic/extInstall.js';
import { bootExtensions } from '../src/plugins/boot.js';
import { recordOf } from '../src/plugins/runtime.js';
import { createHost } from '../src/plugins/host.js';
import { guardHost } from '../src/plugins/guard.js';
import { stubApp } from '../src/plugins/testKit.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { TEMPLATES, saveAsTemplate, exportTemplateFile, applyTemplate } from '../src/dashboard/templates.js';
import { galleryTemplates, tileWindows, codeTileDescription, tileState, sharePost, TEMPLATES_KEY } from '../src/dashboard/addins.js';
import { readAttachment, attachmentSummary, installAttachment } from '../src/community/install.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const enc = (s) => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, dump: () => JSON.stringify(Object.keys(m).sort().map(k => [k, m[k]])) }; };
const record = (manifest, files) => ({ manifest, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, enc(v)])) });
const tplFile = (id, name) => ({ ...JSON.parse(exportTemplateFile({ ...saveAsTemplate({ widgets: TEMPLATES[0].widgets }, { name }), id })) });

// ---------------------------------------------------------------- DSH-040: a template-only add-in
const PACK = { key: 'community.weekly-pack', name: 'Weekly report pack', version: '1.0.0', apps: ['solvarium'], author: { name: 'Community author' }, assets: { dashboards: ['d/weekly.json', 'd/two.json'] } };
const PACK_FILES = { 'd/weekly.json': tplFile('weekly', 'Weekly client report'), 'd/two.json': [tplFile('lookahead', 'Look-ahead board'), tplFile('kpis', 'KPI board')] };
{
  ok(ASSET_KINDS.includes('dashboards'), 'the manifest has a dashboards asset kind');
  const r = record(PACK, PACK_FILES);
  ok(validateManifest(PACK, { files: r.files }).ok, 'a template-only add-in validates (no code, no scope)');
  const a = readAssets(r);
  ok(!a.errors.length && a.items.dashboards.length === 3, 'every template file reads, a file holds one template or a list: ' + a.errors.join('; '));
  ok(a.items.dashboards.every(t => t.id.startsWith('x:community.weekly-pack:') && t.widgets.length === TEMPLATES[0].widgets.length), 'template ids carry the add-in key');
  ok(consentModel(PACK, { files: r.files }).adds.some(x => x.kind === 'dashboards' && x.n === 3), 'the consent dialog lists 3 dashboard templates');

  const storage = memStore(), registry = openRegistry({ backend: memoryBackend() }), before = storage.dump();
  const ctx = { registry, storage, api: null, user: 'u1', project: 'P1', now: 1 };
  const inst = await installPackage(ctx, r);
  ok(inst.ok, 'the add-in installs: ' + (inst.errors || []).join('; '));
  const g = galleryTemplates(storage);
  ok(g.length === 3 && g.every(t => t.source === 'By Community'), 'its templates are in the gallery with the By Community badge: ' + JSON.stringify(g.map(t => [t.name, t.source])));
  ok(g.some(t => t.name === 'Weekly client report'), 'the gallery shows the template by its name');
  ok(g.every(t => t.widgets.every(w => normalizeDescription(w).ok)), 'every gallery widget is a valid description');
  const applied = applyTemplate(g[0], E.buildConstruction(), E.solveCPM(E.buildConstruction()), {});
  ok(applied.page.widgets.length === TEMPLATES[0].widgets.length, 'an installed template applies to a project like a built-in one');
  const un = await uninstallPackage(ctx, PACK.key);
  ok(un.ok && galleryTemplates(storage).length === 0, 'uninstall removes its templates from the gallery');
  ok(storage.dump() === before, 'the browser stores are byte for byte as before the install');

  // an organisation's own store install is By your company
  const s2 = memStore(), reg2 = openRegistry({ backend: memoryBackend() });
  ok((await installPackage({ registry: reg2, storage: s2, api: null }, { ...r, origin: { org: 'o1', company: true, verified: false } })).ok, 'a company install');
  ok(galleryTemplates(s2).every(t => t.source === 'By your company'), 'a company add-in shows the By your company badge');
  // a template the user already has (same id) is kept
  ok(galleryTemplates({ getItem: () => '[{"id":"x","name":"bad","widgets":[{"form":"rocket"}]}, 7, null]' }).length === 0, 'a tampered gallery store gives nothing that does not validate');
}

// ---------------------------------------------------------------- DSH-040: a bad template file is refused at install
{
  const badWidget = { ...tplFile('bad', 'Bad one'), widgets: [{ v: 1, id: 'w1', form: 'rocket', query: { source: 'cost' } }] };
  const cases = [
    ['a widget with an unknown form', { 'd/weekly.json': badWidget }],
    ['a file of another kind', { 'd/weekly.json': { kind: 'something.else', v: 1, name: 'x', widgets: [] } }],
    ['more than 60 widgets', { 'd/weekly.json': { ...tplFile('big', 'Big'), widgets: Array.from({ length: 61 }, (_, i) => ({ ...TEMPLATES[0].widgets[0], id: 'w' + i })) } }],
    ['a file over 256 KB', { 'd/weekly.json': { ...tplFile('huge', 'Huge'), description: 'x'.repeat(300 * 1024) } }],
    ['a template without an id', { 'd/weekly.json': { ...tplFile('noid', 'No id'), id: undefined } }],
  ];
  for (const [what, files] of cases) {
    const m = { ...PACK, assets: { dashboards: ['d/weekly.json'] } }, r = record(m, files);
    const storage = memStore(), registry = openRegistry({ backend: memoryBackend() }), before = storage.dump();
    const res = await installPackage({ registry, storage, api: null }, r);
    ok(!res.ok && /d\/weekly\.json/.test(res.errors.join(' ')), what + ': the install is refused and names the file: ' + (res.errors || []).join('; '));
    ok(!(await registry.get(PACK.key)) && storage.dump() === before, what + ': nothing was written');
  }
}

// ---------------------------------------------------------------- DSH-041: a code tile on the existing sandbox, scopes and guard
const TILE = { key: 'community.cranelift', name: 'Crane lift chart', version: '0.3.0', apps: ['solvarium'], scopes: ['schedule:read'],
  windows: [{ id: 'lifts', name: 'Crane lift chart', entry: 'tile.html', placements: [{ at: 'dashboard.tile' }] }, { id: 'count', name: 'Lifts left', entry: 'kpi.html', placements: [{ at: 'kpi.card' }] },
    { id: 'big', name: 'Settings', entry: 'tile.html', placements: [{ at: 'main.tab' }] }],
  assets: { dashboards: ['d/lifts.json'] } };
const TILE_FILES = { 'tile.html': '<p>lifts</p><script>sol.activities.list().then(()=>{})</script>', 'kpi.html': '<b>3</b>', 'd/lifts.json': tplFile('lifts', 'Lift plan') };
const desc = codeTileDescription(TILE, 'lifts');
{
  const tw = tileWindows(TILE);
  ok(tw.length === 2 && tw[0].window === 'lifts' && tw[0].at === 'dashboard.tile' && tw[1].at === 'kpi.card', 'only windows placed on dashboard.tile / kpi.card are tiles: ' + JSON.stringify(tw));
  const v = normalizeDescription(desc);
  ok(v.ok && v.value.form === 'addin' && v.value.query.source === 'addin' && v.value.query.raw.addin === TILE.key && v.value.query.raw.window === 'lifts', 'a code tile is a widget description of form addin');
  ok(normalizeDescription(codeTileDescription(TILE, 'count')).value.layout.h === 2, 'a kpi.card tile starts KPI-sized');
  ok(!normalizeDescription({ ...desc, query: { source: 'addin', raw: { addin: 'Not A Key!', window: 'lifts', placement: 'dashboard.tile' } } }).ok, 'an add-in key that is not a key is refused');
  ok(!normalizeDescription({ ...desc, query: { source: 'addin', raw: { addin: TILE.key, window: 'lifts', placement: 'main.tab' } } }).ok, 'a placement other than dashboard.tile / kpi.card is refused');
  ok(!normalizeDescription({ ...desc, form: 'line' }).ok && !normalizeDescription({ ...desc, query: { source: 'cost' } }).ok, 'form addin and source addin only come together');
  ok(JSON.stringify(normalizeDescription({ ...desc, query: { ...desc.query, raw: { ...desc.query.raw, script: 'evil()' } } }).value.query.raw) === JSON.stringify({ addin: TILE.key, window: 'lifts', placement: 'dashboard.tile' }), 'raw keeps only addin, window, placement');

  const P = E.buildConstruction(), app = stubApp(P, E), reg = openRegistry({ backend: memoryBackend() });
  app.wsFeatures = () => [];
  await reg.install(record(TILE, TILE_FILES));
  const boot = await bootExtensions(app, { registry: reg, policy: null, killList: [] });
  const st = tileState(desc, { recordOf, refused: app._xRefused });
  ok(st.state === 'run' && st.ext.key === TILE.key && st.ext.window === 'lifts' && st.ext.entry === 'tile.html' && st.rec.manifest.scopes.join() === 'schedule:read', 'an installed tile runs its window entry: ' + st.state);
  ok(tileState(desc, { recordOf, refused: undefined }).state === 'loading', 'before the add-ins started the tile waits');

  // the frame's calls go through the same guard + host as an add-in window (ExtFrame): a scope it did not declare is refused
  const g = guardHost(createHost(app, st.rec), st.rec, { app });
  const call = (method, args = []) => g.call({ v: 1, id: method, method, args });
  ok((await call('activities.list')).ok, 'the tile reads the schedule (schedule:read declared)');
  for (const m of [['project.properties'], ['reports.list'], ['changes.propose', [{ label: 'x', ops: [] }]], ['storage.project.get', ['k']]]) {
    const a = await call(m[0], m[1] || []);
    ok(!a.ok && a.error.code === 'SCOPE_DENIED', m[0] + ': refused, the tile did not declare its scope (' + JSON.stringify(a.error) + ')');
  }
  const ctxNoProject = (await call('context.get')).data;
  ok(ctxNoProject && !ctxNoProject.project, 'context.get without project:read names no project');

  // uninstall -> a placeholder that names the add-in
  await reg.uninstall(TILE.key); await new Promise(r => setTimeout(r, 20));
  const gone = tileState(desc, { recordOf, refused: app._xRefused });
  ok(gone.state === 'missing' && gone.key === TILE.key, 'after uninstall the tile is a placeholder naming ' + TILE.key + ': ' + JSON.stringify(gone));
  ok(tileState(codeTileDescription({ ...TILE, windows: [] }, 'lifts'), { recordOf, refused: new Map() }).state === 'missing', 'a tile whose window is no longer a tile is missing too');
  boot.off();
}

// ---------------------------------------------------------------- DSH-043: the kill list stops the tile with the reason
{
  const P = E.buildConstruction(), app = stubApp(P, E), reg = openRegistry({ backend: memoryBackend() });
  app.wsFeatures = () => [];
  await reg.install(record(TILE, TILE_FILES));
  const boot = await bootExtensions(app, { registry: reg, policy: null, killList: [{ key: TILE.key, reason: 'reads more than it shows' }] });
  const st = tileState(desc, { recordOf, refused: app._xRefused });
  ok(st.state === 'stopped' && st.code === 'killed' && /kill list/.test(st.reason) && /reads more than it shows/.test(st.reason), 'a killed add-in\'s tile stops and says why: ' + JSON.stringify(st));
  ok(!recordOf(TILE.key), 'the killed add-in is not started at all');
  boot.off();
  const app2 = stubApp(P, E); app2.wsFeatures = () => [];
  const b2 = await bootExtensions(app2, { registry: reg, policy: { disabled: [TILE.key] }, killList: [] });
  const off = tileState(desc, { recordOf, refused: app2._xRefused });
  ok(off.state === 'stopped' && off.code === 'disabled', 'an add-in the organisation switched off stops its tile too');
  b2.off();
}

// ---------------------------------------------------------------- DSH-042: share a page to the Showcase, install from the post
{
  const page = { id: 'B1', title: 'Client tower weekly', filters: { wbs: 'Tower A', phase: 'All', responsible: 'All', period: 'month' },
    widgets: [...TEMPLATES[0].widgets.map(w => (w.form === 'notes' ? { ...w, title: 'Client tower notes', query: { ...w.query, raw: { dash: { type: 'text', text: 'Client tower {{activities}} secret' } } } } : { ...w, title: 'Tower ' + w.title, query: { ...w.query, ids: ['A12'] } })),
      { ...desc, layout: { x: 0, y: 30, w: 6, h: 4 } }] };
  ok(!sharePost(page, { name: 'Exec page', consent: false }).ok, 'no post without the no-client-data tick');
  const s = sharePost(page, { name: 'Exec page', consent: true });
  ok(s.ok && s.post.channel === 'showcase' && s.post.attachment.kind === 'dashboard' && s.post.title && s.post.body, 'the post goes to the Showcase with a dashboard attachment');
  const text = s.post.attachment.data;
  ok(!/Client|Tower|secret|A12/.test(text), 'the template file carries no page title, widget title, notes text or activity id');
  ok(/\{\{activities\}\}/.test(text), 'live tokens of a notes box stay');
  const f = JSON.parse(text);
  ok(f.source === 'By Community' && f.filters.wbs === 'All' && f.filters.period === 'month', 'filters keep only the period');
  ok(f.widgets.some(w => w.form === 'addin' && w.query.raw.addin === TILE.key), 'a code tile is shared as a reference to its add-in, never its code');

  const pkg = readAttachment(s.post.attachment);
  ok(pkg.ok && pkg.template.widgets.length === page.widgets.length, 'the attachment reads back through importTemplateFile');
  const sum = attachmentSummary(s.post.attachment, pkg);
  ok(sum.kind === 'dashboard' && sum.name === 'Exec page' && sum.scopes.length === 0 && sum.included.some(x => x.kind === 'dashboard'), 'the install card lists the template and asks for no scope');
  ok(!readAttachment({ kind: 'dashboard', name: 'x', data: '{"kind":"solvarium.dashboard-template","v":1,"name":"x","widgets":[{"id":"a","form":"rocket"}]}' }).ok, 'a bad dashboard attachment is refused');
  const storage = memStore();
  const r = await installAttachment(null, s.post.attachment, { storage });
  ok(r.ok && r.kind === 'dashboard', 'installing from the post works');
  const g = galleryTemplates(storage);
  ok(g.length === 1 && g[0].name === 'Exec page' && g[0].source === 'By Community' && g[0].widgets.length === page.widgets.length, 'the post\'s template is in the gallery with the By Community badge');
  ok((await installAttachment(null, s.post.attachment, { storage })).ok && galleryTemplates(storage).length === 1, 'installing the same post twice keeps one copy');
  ok(JSON.parse(storage.getItem(TEMPLATES_KEY)).length === 1, 'one store row');
}

console.log('test-dashboard-addins: ' + n + ' passed');
