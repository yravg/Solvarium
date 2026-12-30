// SolvaMods (docs/requirements/home-hub.prd.md 5.4, MOD-001 to MOD-008): the five UI contribution points of the extension manifest, the view
// tree, the T1 cap of a mod run (the scope guard refuses a commit), consent and Q3, Safe mode, containment of a crash or a loop, slash commands
// and offline install from a .solx file. The mod worker is the node stand-in of the skill sandbox (scripts/lib-skill-worker.mjs).
//   node scripts/test-solvamods.mjs
import { readFileSync, readdirSync } from 'fs';
import { isDeepStrictEqual } from 'node:util';
import * as E from '../src/engine/engine.js';
import { validateManifest, MOD_POINTS, HOME_TABS, BUILTIN_SLASH } from '../src/plugins/manifest.ts';
import { normalizeView, normalizeResult, viewText } from '../src/plugins/viewTree.ts';
import { modPoints, installRefusal, modTier, pointsOf, isMod, slashList, parseSlash, BUILTINS, readSafe, writeSafe, panelId, menuItemsOf, MOD_BUDGET_MS } from '../src/plugins/modsCore.ts';
import { runMod, proposeMod, modErrors, onMods, modEvent } from '../src/plugins/modHost.ts';
import { descriptorsOf } from '../src/plugins/runtime.ts';
import { bootExtensions } from '../src/plugins/boot.ts';
import { RUNTIME_ID_RE } from '../src/workspace/registry.js';
import { refusal } from '../src/plugins/policy.ts';
import { writeSolx } from '../src/plugins/solx.ts';
import { zipSync, strToU8 } from 'fflate';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.ts';
import { inspectPackage, consentModel, installPackage } from '../src/workspace/logic/extInstall.ts';
import { makeApi } from '../src/workspace/api.js';
import { callerMax } from '../src/agent/tiers.ts';
import { MENU } from '../src/workspace/logic/homeMenu.ts';
import { PRESETS } from '../src/agent/presets.ts';
import { nodeSkillWorker } from './lib-skill-worker.mjs';
import mods from '../src/i18n/ws/mods.json' with { type: 'json' };
import { buildPacks } from './build-extensions.mjs';
import { createHost } from '../src/plugins/host.ts';
import { wantsMakeMod, planFromText, planFromModel, coercePlan, draftOf, checkDraft, previewOf, filesOf, READ_SCOPES } from '../src/plugins/makeMod.ts';
import { makeModTurn } from '../src/plugins/makeModChat.ts';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const has = (errs, re, m) => ok(errs.some(e => re.test(e)), m + ' | got: ' + JSON.stringify(errs));
const clone = (o) => JSON.parse(JSON.stringify(o));
const enc = (s) => new TextEncoder().encode(s);
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();

// the HM18 sample: Weekly look-ahead (panel, slash, status item, menu item) and a band
const LOOK = `const crit = new Set(await sol.cpm.critical());
const acts = (await sol.activities.list()).slice(0, 6);
const ctx = await sol.context();
if (ctx.args && ctx.args.point === 'statusItem') return { text: 'Look-ahead: ' + acts.length + ' start this week' };
return { view: [
  { type: 'text', text: 'Activities that start in the next 3 weeks, critical first.' },
  { type: 'table', columns: ['ID', 'Activity', 'Dur', ''], rows: acts.map(a => [a.id, a.name, a.dur + ' wd', crit.has(a.id) ? { type: 'badge', text: 'Critical', tone: 'bad' } : '']) },
  { type: 'button', label: 'Propose: add 2 days to ' + acts[0].id, propose: { label: 'Longer ' + acts[0].id, edits: [{ activityId: acts[0].id, field: 'duration', after: acts[0].dur + 2 }] } },
] };`;
const MANIFEST = () => ({
  key: 'acme.lookahead', name: 'Weekly look-ahead', version: '1.2.0', apps: ['solvarium'], author: { name: 'Acme Planning' },
  scopes: ['schedule:read', 'schedule:propose'],
  commands: [{ id: 'look', kind: 'js', file: 'look.js' }, { id: 'band', kind: 'js', file: 'band.js' }],
  contributes: {
    homePanel: [{ id: 'lookahead', title: 'Weekly look-ahead', command: 'look' }],
    band: [{ id: 'watch', command: 'band', on: ['cpm.solved'] }],
    statusItem: [{ id: 'starts', command: 'look', opens: 'homePanel:lookahead' }],
    slashCommand: [{ name: 'weekly-lookahead', description: 'Next 3 weeks, critical first', command: 'look' }],
    homeMenuItem: [{ tab: 'skedy', label: 'Weekly look-ahead', opens: 'homePanel:lookahead' }],
  },
});
const FILES = () => ({ 'look.js': enc(LOOK), 'band.js': enc(`return { text: (await sol.cpm.critical()).length + ' activities on the critical path' };`) });
const rec = (manifest = MANIFEST(), files = FILES()) => ({ key: manifest.key, version: manifest.version, enabled: true, manifest, files });

// ---------- MOD-001: the five points, validated ----------
{
  const r = validateManifest(MANIFEST(), { files: FILES() });
  ok(r.ok, 'a manifest with each of the five points validates | ' + JSON.stringify(r.errors));
  ok(MOD_POINTS.join() === 'homePanel,band,statusItem,slashCommand,homeMenuItem', 'five contribution points');
  ok(HOME_TABS.join() === MENU.map(t => t.id).join(), 'homeMenuItem tabs = the Home menu tabs');
  const bad = (patch, re, m) => { const x = MANIFEST(); patch(x); has(validateManifest(x).errors, re, m); };
  bad(x => { x.contributes.sidebar = []; }, /unknown contribution point "sidebar"/, 'unknown point refused');
  bad(x => { x.contributes = []; }, /contributes must be an object/, 'contributes not an object');
  bad(x => { x.contributes.band = {}; }, /contributes\.band must be an array/, 'a point that is not a list');
  bad(x => { x.contributes.band[0].command = 'nope'; }, /band\[0\]\.command must name a JS command/, 'a point naming no JS command');
  bad(x => { x.contributes.band[0].colour = 'red'; }, /band\[0\]: unknown key "colour"/, 'unknown key in a point');
  bad(x => { x.contributes.band[0].on = ['saved']; }, /band\[0\]\.on must list events/, 'unknown hook event');
  bad(x => { x.contributes.slashCommand[0].name = 'Bad Name'; }, /slashCommand\[0\]\.name must be/, 'bad slash name');
  bad(x => { x.contributes.slashCommand[0].name = 'health'; }, /"health" is a built-in command/, 'a mod cannot take a built-in name');
  bad(x => { delete x.contributes.slashCommand[0].description; }, /description is required/, 'slash command needs a description');
  bad(x => { x.contributes.homeMenuItem[0].tab = 'ribbon'; }, /homeMenuItem\[0\]\.tab must be one of/, 'unknown Home menu tab');
  bad(x => { x.contributes.homeMenuItem[0].opens = 'homePanel:gone'; }, /opens must name a homePanel/, 'menu item opening nothing');
  bad(x => { x.contributes.statusItem[0].opens = 'slash:weekly-lookahead'; }, /statusItem\[0\]\.opens must name a homePanel/, 'a status item opens a panel only');
  bad(x => { x.contributes.homePanel.push({ id: 'lookahead', title: 'Again', command: 'look' }); }, /duplicate id "lookahead"/, 'duplicate panel id');
  bad(x => { x.windows = [{ id: 'panel-lookahead', entry: 'w.html' }]; }, /"panel-lookahead" is already a window or command id/, 'panel id clash with a window');
  const solx = zipSync({ 'solvarium-extension.json': strToU8(JSON.stringify(Object.assign(MANIFEST(), { contributes: { ...MANIFEST().contributes, toolbar: [] } }))), ...FILES() });
  const ins = inspectPackage(solx);
  ok(!ins.ok && ins.errors.some(e => /unknown contribution point "toolbar"/.test(e)), 'install refuses the package with the clear error | ' + JSON.stringify(ins.errors));
  ok(isMod(MANIFEST()) && !isMod({ key: 'a.b' }) && pointsOf(MANIFEST()).length === 5, 'isMod / pointsOf');
}

// ---------- MOD-002: the view tree ----------
{
  const v = normalizeView([{ type: 'text', text: '<script>alert(1)</script>' }, '<img src=x onerror=alert(1)>', { type: 'badge', text: 'Critical', tone: 'bad' },
    { type: 'list', items: ['a', { type: 'badge', text: 'b' }] }, { type: 'table', columns: ['ID', 'Dur'], rows: [['A1', 3], ['A2', { type: 'badge', text: 'x' }]] }]);
  ok(v.ok && v.view[0].text === '<script>alert(1)</script>' && v.view[1].type === 'text', 'script text stays text (rendered as a React text child)');
  ok(v.view[4].rows[0][1].text === '3', 'numbers become text');
  has(normalizeView({ type: 'html', html: '<b>x</b>' }).errors, /unknown view type "html"/, 'html refused');
  has(normalizeView({ type: 'list', items: [{ type: 'table', columns: [], rows: [] }] }).errors, /unknown view type "table"/, 'a list holds text and badges only');
  has(normalizeView({ type: 'button', label: 'Go', onClick: 'x()' }).errors, /a button can only ask for a proposal/, 'a button without a proposal refused');
  has(normalizeView({ type: 'button', label: 'Go', propose: { label: 'x', edits: [{ activityId: 'A1', field: 'duration', after: 2 }] }, run: 'commit' }).errors, /takes only label and propose/, 'a button with anything else refused');
  has(normalizeView(Array.from({ length: 60 }, () => 'x')).errors, /more than 50 top-level/, 'size cap');
  ok(normalizeResult('hi').kind === 'text' && normalizeResult({ text: 'x' }).kind === 'text' && normalizeResult({ view: [] }).kind === 'error' && normalizeResult(null).kind === 'empty', 'normalizeResult forms');
  ok(normalizeResult({ proposal: { label: 'x', edits: [{}] } }).kind === 'proposal' && normalizeResult({ proposal: {} }).kind === 'error', 'proposal result');
  ok(viewText(v.view).includes('ID | Dur') && viewText(v.view).includes('[Critical]'), 'viewText');
  // source check: no mod HTML on the page
  const files = ['src/plugins/viewTree.ts', 'src/plugins/modsCore.ts', 'src/plugins/modHost.ts', 'src/workspace/windows/ModPanelWindow.tsx', 'src/workspace/windows/F184Window.tsx',
    ...readdirSync(new URL('../src/views/mods/', import.meta.url)).filter(f => f.endsWith('.jsx')).map(f => 'src/views/mods/' + f)];
  for (const f of files) { const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8'); ok(!/innerHTML|dangerouslySetInnerHTML|insertAdjacentHTML|document\.write/.test(s), f + ': no HTML from mods'); }
}

// ---------- MOD-003: a mod never commits; T1 cap ----------
const stubApp = () => {
  const P = E.buildConstruction();
  return { E, project: P, baseline: E.solveCPM(P), commits: [], replies: [], toasts: [], state: { startDate: '2024-07-15', tab: 'home', role: 'planner', selection: null },
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); }, toastUndo(t) { this.toasts.push(t); },
    wsCommit(p, label) { this.project = p; this.baseline = E.solveCPM(p); this.commits.push(label); return { ok: true }; },
    wsSetExt(id, data, label) { this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; this.commits.push(label); return { ok: true }; },
    attachProposalImpact: (p) => p, agentReply(m) { this.replies.push(m); } };
};
const O = { spawn: nodeSkillWorker, audit: () => {} };
const hash = (p) => JSON.stringify(p.activities);
{
  ok(callerMax('mod') === 'T1', "the caller 'mod' stops at T1");
  const app = stubApp(), h0 = hash(app.project);
  const r = await runMod(app, rec(), 'look', { ...O, point: 'homePanel' });
  ok(r.kind === 'view' && r.view.some(n => n.type === 'table') && r.view.some(n => n.type === 'button'), 'the panel command returns a view | ' + JSON.stringify(r).slice(0, 200));
  const st = await runMod(app, rec(), 'look', { ...O, point: 'statusItem' });
  ok(st.kind === 'text' && /^Look-ahead: 6 start/.test(st.text), 'the status item returns text | ' + JSON.stringify(st));
  const btn = r.view.find(n => n.type === 'button');
  const a = await proposeMod(app, rec(), btn.propose, { audit: () => {} });
  ok(a.ok && app.replies.length === 1 && app.replies[0].proposal && app.commits.length === 0 && hash(app.project) === h0, 'a mod button gives a proposal card; nothing written until Accept');
  // a mod that asks for schedule:write and commits is refused by the scope guard
  const w = MANIFEST(); w.scopes = ['schedule:read', 'schedule:write']; w.key = 'acme.writer';
  const wf = { ...FILES(), 'look.js': enc(`await sol.changes.transaction('Shorten', (tx) => tx.activities.update('A4', { dur: 1 })); return 'done';`) };
  const c = await runMod(app, rec(w, wf), 'look', { ...O, point: 'band' });
  ok(c.kind === 'error' && /SCOPE_DENIED/.test(c.error) && app.commits.length === 0 && hash(app.project) === h0, 'a commit without Accept is refused by the scope guard; the schedule hash is unchanged | ' + c.error);
  const p = MANIFEST(); p.key = 'acme.proposer';
  const pf = { ...FILES(), 'look.js': enc(`return { proposal: { label: 'Two more days on A4', edits: [{ activityId: 'A4', field: 'duration', after: 9 }] } };`) };
  const pr = await runMod(app, rec(p, pf), 'look', { ...O, point: 'slashCommand' });
  ok(pr.kind === 'proposal' && app.replies.length === 2 && app.replies[1].proposal && app.commits.length === 0, 'a { proposal } result is the proposal card');
  const np = MANIFEST(); np.key = 'acme.noprop'; np.scopes = ['schedule:read'];
  const nr = await runMod(app, rec(np, pf), 'look', O);
  ok(nr.kind === 'error' && /SCOPE_DENIED/.test(nr.error), 'a proposal without schedule:propose is refused | ' + nr.error);
}

// ---------- MOD-006: a crash or a loop stays in its mod ----------
{
  const app = stubApp();
  let heard = 0; const off = onMods(() => { heard++; });
  const m = MANIFEST(); m.key = 'acme.crash';
  const r = await runMod(app, rec(m, { ...FILES(), 'band.js': enc(`throw new Error('render failed');`) }), 'band', { ...O, point: 'band' });
  ok(r.kind === 'error' && /render failed/.test(r.error) && modErrors().get('acme.crash').point === 'band', 'a throwing mod -> its error, kept for its panel and the Mods screen');
  const t0 = Date.now(), m2 = MANIFEST(); m2.key = 'acme.loop';
  const l = await runMod(app, rec(m2, { ...FILES(), 'band.js': enc(`for (;;) {}`) }), 'band', { ...O, point: 'band', budgetMs: 300 });
  ok(l.kind === 'error' && l.status === 'budget' && Date.now() - t0 < 3000, 'a looping mod is cut at its budget | ' + JSON.stringify(l) + ' ' + (Date.now() - t0) + ' ms');
  ok(MOD_BUDGET_MS === 2000, '2 s budget per run (HM18)');
  const good = await runMod(app, rec(), 'band', { ...O, point: 'band' });
  ok(good.kind === 'text' && /critical path/.test(good.text), 'another mod keeps working');
  modEvent('cpm.solved');
  ok(heard >= 3, 'errors and events reach the listeners');
  off();
}

// ---------- MOD-004: consent shows points and tier; Q3; policy ----------
{
  const cm = consentModel(MANIFEST(), { files: FILES() });
  ok(cm.points.length === 5 && cm.tier === 'T1' && !cm.adminOnly, 'consent lists the points and the T1 tier');
  const w = MANIFEST(); w.scopes.push('schedule:write');
  const cw = consentModel(w, { files: FILES() });
  ok(cw.tier === 'T2' && cw.adminOnly && cw.tiers.some(t => t.tier === 'T2'), 'a schedule:write mod shows the T2 row and needs an admin');
  ok(!installRefusal(MANIFEST(), 'planner') && installRefusal(w, 'planner').code === 'mod_admin' && !installRefusal(w, 'admin'), 'Q3: planner installs T0 / T1, T2 needs an admin');
  ok(!installRefusal({ key: 'a.b', scopes: ['schedule:write'] }, 'planner'), 'Q3 applies to mods only (an extension keeps its rules)');
  ok(refusal(w, { scopeCeiling: 'T1' }).code === 'scope_ceiling', 'policy blocking T2 refuses with the reason');
  ok(modTier({}) === 'T0', 'no scope = T0');
}

// ---------- MOD-008: offline install from a .solx file, then the mod runs ----------
{
  const realFetch = globalThis.fetch; globalThis.fetch = () => { throw new Error('offline'); };
  const app = { E, project: E.buildConstruction(), state: { startDate: '2024-07-15', role: 'planner' }, commits: [], setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); }, wsCommit(p, l) { this.commits.push(l); return { ok: true }; } };
  const api = makeApi(app), registry = openRegistry({ backend: memoryBackend() });
  const ctx = { registry, storage: memStore(), api, E, startDate: '2024-07-15', user: 'u1', project: '', now: 1 };
  const pkg = inspectPackage(writeSolx(MANIFEST(), FILES()));
  const r = await installPackage(ctx, pkg);
  ok(pkg.ok && r.ok && (await registry.get('acme.lookahead')).manifest.contributes.homePanel.length === 1, 'install from a .solx file works offline');
  const w = MANIFEST(); w.key = 'acme.w'; w.scopes.push('schedule:write');
  const rw = await installPackage(ctx, inspectPackage(writeSolx(w, FILES())));
  ok(!rw.ok && /needs an admin/.test(rw.errors[0]) && !(await registry.get('acme.w')), 'a planner cannot install a T2 mod (Q3)');
  ok((await installPackage({ ...ctx, role: 'admin' }, inspectPackage(writeSolx(w, FILES())))).ok, 'an admin can');
  // boot: the started mods, the panel window, Safe mode
  const bapp = { wsFeatures: () => [], wsUser: () => 'u1', state: {}, setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); } };
  const b = await bootExtensions(bapp, { registry, policy: {}, killList: [] });
  ok(bapp._xMods && bapp._xMods.has('acme.lookahead') && bapp._xModsAny && bapp.state.modsRev > 0, 'boot keeps the started mods and tells Home');
  const out = await runMod(stubApp(), bapp._xMods.get('acme.lookahead'), 'band', O);
  ok(out.kind === 'text', 'an installed mod runs offline (no fetch)');
  writeSafe(globalThis.localStorage, 'u1', true);
  await bapp._xResync(); await new Promise(r => setTimeout(r, 5));
  ok(!bapp._xMods.has('acme.lookahead') && bapp._xModsAny, 'Safe mode: no mod started, the Mods item stays');
  writeSafe(globalThis.localStorage, 'u1', false);
  await bapp._xResync(); await new Promise(r => setTimeout(r, 5));
  ok(bapp._xMods.has('acme.lookahead'), 'Safe mode off: they come back');
  b.off();
  globalThis.fetch = realFetch;
}

// ---------- MOD-005: points, Safe mode, panel descriptors ----------
{
  const p = modPoints([rec()]);
  ok(p.panels.length === 1 && p.bands.length === 1 && p.status.length === 1 && p.slash.length === 1 && p.menu.length === 1, 'each point is listed');
  ok(p.panels[0].window === 'x:acme.lookahead:panel-lookahead' && RUNTIME_ID_RE.test(p.panels[0].window), 'the panel window id is a runtime id');
  const safe = modPoints([rec()], { safe: true });
  ok(Object.values(safe).every(a => a.length === 0), 'Safe mode on -> no band, panel, status item, command or menu item');
  ok(modPoints([{ ...rec(), enabled: false }]).bands.length === 0, 'a disabled mod shows nothing');
  const d = descriptorsOf(rec());
  ok(d.some(x => x.id === panelId('acme.lookahead', 'lookahead') && x.ext.command === 'look'), 'the homePanel registers as a window');
  ok(!descriptorsOf(rec(), { mods: false }).some(x => x.ext.panel), 'Safe mode registers no mod panel');
  const st = memStore();
  ok(!readSafe(st, 'u') && writeSafe(st, 'u', true) && readSafe(st, 'u') && !readSafe(st, 'v'), 'Safe mode is remembered per user');
  const boom = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  ok(readSafe(boom, 'u') === false && writeSafe(boom, 'u', true) === false && readSafe(null, 'u') === false, 'blocked storage: no throw');
  ok(menuItemsOf(p.menu, 'skedy').length === 1 && menuItemsOf(p.menu, 'file').length === 0, 'menu items by tab');
}

// ---------- MOD-007: slash commands ----------
{
  const p = modPoints([rec()]);
  const all = slashList('/', p.slash);
  ok(all.map(x => x.name).join() === 'health,critical,summary,weekly-lookahead', 'typing / lists the built-ins then the mod commands | ' + all.map(x => x.name));
  ok(slashList('/we', p.slash).map(x => x.name).join() === 'weekly-lookahead' && slashList('hello', p.slash).length === 0 && slashList('/x y', p.slash).length === 0, 'the list filters by the typed name');
  ok(BUILTINS.map(b => b.name).join() === BUILTIN_SLASH.join() && BUILTINS.every(b => PRESETS.some(x => x.id === b.preset)), 'Q4: built-ins are the presets dcma, critical, summary');
  ok(slashList('/health', modPoints([], { safe: true }).slash).length === 1, 'built-ins stay in Safe mode');
  const s = parseSlash('/weekly-lookahead next week');
  ok(s && s.name === 'weekly-lookahead' && s.rest === 'next week' && parseSlash('hello') === null, 'parseSlash');
  const app = stubApp();
  const r = await runMod(app, rec(), p.slash[0].command, { ...O, point: 'slashCommand' });
  ok(r.kind === 'view' && viewText(r.view).includes('ID | Activity'), '/weekly-lookahead runs in the worker and returns a view the thread shows as text');
}

// ---------- MOD-010: the example mod "Critical path watcher" (a first-party pack, off until installed) ----------
{
  const packs = buildPacks(), w = packs.find(p => p.manifest.key === 'solvarium.cp-watcher');
  ok(w && JSON.parse(readFileSync(new URL('../public/extensions/index.json', import.meta.url), 'utf8')).some(c => c.key === 'solvarium.cp-watcher' && c.tier === 'T0'), 'the watcher ships with the first-party packs (Store catalogue, T0)');
  const pkg = inspectPackage(readFileSync(new URL('../public/extensions/solvarium.cp-watcher.solx', import.meta.url)));
  ok(pkg.ok && pointsOf(pkg.manifest).join() === 'band' && pkg.manifest.contributes.band[0].on.join() === 'cpm.solved' && modTier(pkg.manifest) === 'T0', 'a band on cpm.solved, T0 read only | ' + (pkg.errors || []).join());
  ok(!pkg.manifest.scopes.some(s => /propose|write|engine|files/.test(s)), 'no scope that proposes or writes');
  const registry = openRegistry({ backend: memoryBackend() });
  const bapp = { wsFeatures: () => [], wsUser: () => 'u9', state: {}, setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); } };
  const b = await bootExtensions(bapp, { registry, policy: {}, killList: [] });
  ok(!bapp._xModsAny && modPoints([...((bapp._xMods || new Map()).values())]).bands.length === 0, 'off by default: nothing installed, no band');
  const app = stubApp(), api = makeApi(app);
  const ins = await installPackage({ registry, storage: memStore(), api, E, startDate: '2024-07-15', user: 'u9', project: '', now: 1 }, pkg);
  ok(ins.ok && !ins.committed && app.commits.length === 0, 'it installs like the other packs, with no change to the schedule');
  const r0 = await registry.get('solvarium.cp-watcher'), h0 = hash(app.project);
  const first = await runMod(app, r0, 'watch', { ...O, point: 'band' });
  const nCrit = E.solveCPM(app.project);
  ok(first.kind === 'text' && /^Watching the critical path: \d+ critical activities, no change yet\.$/.test(first.text), 'first run: it starts watching | ' + JSON.stringify(first));
  // a non-critical activity made 30 days longer joins the critical path; the others that it overtakes leave
  const nc = app.project.activities.find(a => a.dur > 0 && nCrit.TF[a.id] > 0);
  const P2 = { ...app.project, activities: app.project.activities.map(a => (a.id === nc.id ? { ...a, dur: a.dur + nCrit.TF[a.id] + 30 } : a)) };
  app.project = P2; app.baseline = E.solveCPM(P2);
  const after = await runMod(app, r0, 'watch', { ...O, point: 'band' });
  const said = after.kind === 'view' ? viewText(after.view) : '';
  ok(after.kind === 'view' && new RegExp('\\+ ' + nc.id + ' .* joined').test(said) && /The finish moved from \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d\./.test(said), 'after a recalculation the band says what joined the critical path and where the finish moved | ' + said.slice(0, 300));
  const again = await runMod(app, r0, 'watch', { ...O, point: 'band' });
  ok(again.kind === 'view' && viewText(again.view) === said, 'run again on the same schedule: the same text (Home re-renders do not lose the change)');
  ok(app.commits.length === 0 && app.replies.length === 0 && hash(app.project) === hash(P2) && h0 !== hash(P2), 'the watcher never proposes or commits');
  await registry.setEnabled('solvarium.cp-watcher', false);
  ok(modPoints(await registry.list()).bands.length === 0, 'disabled: no band');
  b.off();
}

// ---------- MOD-009: Make a mod (offline templates, validated, previewed, never run before install) ----------
{
  ok(wantsMakeMod('make a mod: show a band when the finish slips more than 5 days') && wantsMakeMod('Create a mod that lists the critical activities') && wantsMakeMod('buat mod: daftar aktivitas kritis'), 'make-a-mod wordings (EN, ID)');
  ok(!wantsMakeMod('what is a mod?') && !wantsMakeMod('make a model of the slab') && !wantsMakeMod('show the critical path'), 'other questions are not make-a-mod');
  const band = planFromText('make a mod: show a band when the finish slips more than 5 days');
  ok(band.ok && isDeepStrictEqual(band.plan, { template: 'band', metric: 'finish', threshold: 5 }), 'HM18: band, finish, more than 5 | ' + JSON.stringify(band));
  const d = draftOf(band.plan), chk = checkDraft(d);
  ok(chk.ok, 'the draft passes validateManifest, the package scan and the view-tree rules | ' + chk.errors.join('; '));
  ok(d.points.join() === 'band' && d.manifest.contributes.band[0].on.join() === 'cpm.solved' && d.tier === 'T0' && d.manifest.key === 'local.finish-band', 'a band on the cpm.solved hook, T0, local key');
  ok(d.flow.map(f => f.key).join() === 'ws.mods.mk_f_hook,ws.mods.mk_f_ref,ws.mods.mk_f_band_slip' && d.flow[2].vals.n === 5, 'the flow of HM18: hook, compare, band if over 5');
  const slash = planFromText('make a mod: a slash command /longest that lists the 8 longest activities');
  ok(slash.ok && slash.plan.template === 'slash' && slash.plan.name === 'longest' && slash.plan.filter === 'longest' && slash.plan.limit === 8, 'a slash command returning a table | ' + JSON.stringify(slash));
  const panel = planFromText('make a mod: a panel with a list of the activities with the least float');
  ok(panel.ok && panel.plan.template === 'panel' && panel.plan.filter === 'float' && panel.plan.limit === 10, 'a panel with a list | ' + JSON.stringify(panel));
  ok(planFromText('make a mod: /critical please').plan.name === 'critical-list', 'a built-in name is not taken');
  ok(planFromText('make a mod').code === 'kind' && planFromText('make a mod that shortens every critical activity by 2 days').code === 'writes' && planFromText('make a mod: add a link between A1 and A2').code === 'writes', 'no kind -> asks which; a change -> refused (a draft only reads)');
  ok(planFromText('hello').code === 'not_make', 'not a make wording');
  for (const t of ['band', 'slash', 'panel']) { const p = (t === 'band' ? band : t === 'slash' ? slash : panel).plan, x = draftOf(p); ok(checkDraft(x).ok && x.tier === 'T0' && x.manifest.scopes.every(s => READ_SCOPES.includes(s)), t + ': valid, T0 read only | ' + checkDraft(x).errors.join('; ')); }
  // the model may fill the template; its answer is coerced, code or extra keys refused
  ok(isDeepStrictEqual(planFromModel('Sure: {"template":"band","metric":"finish","threshold":8}'), { template: 'band', metric: 'finish', threshold: 8 }), 'a model plan is used');
  ok(planFromModel('{"template":"band","code":"sol.changes.transaction()"}') === null && planFromModel('{"template":"slash","name":"health"}') === null && planFromModel('{"template":"band","threshold":9999}') === null && planFromModel('no json') === null, 'a model plan with code, a built-in name, an out-of-range number or no JSON is refused');
  ok(!coercePlan({ template: 'html' }).ok && !coercePlan(null).ok && !coercePlan({ template: 'panel', limit: 2.5 }).ok, 'coercePlan refuses the rest');
  // a broken draft is caught by the checks
  const bad = draftOf(band.plan); bad.manifest = { ...bad.manifest, scopes: ['schedule:read', 'schedule:write'] };
  ok(!checkDraft({ ...bad, tier: modTier(bad.manifest) }).ok, 'a draft asking for a write is refused');
  const evil = draftOf(band.plan); evil.code = { 'mod.js': 'eval("1")' };
  ok(!checkDraft(evil).ok, 'a draft whose code fails the package scan is refused');
  // preview = what the installed worker shows (the draft code never runs before install)
  const app = stubApp(), host = createHost(app, { key: 'local.x', manifest: { key: 'local.x', version: '0.1.0', scopes: [] }, files: {} }, {});
  const data = { acts: host.methods['activities.list']({}), cpm: host.methods['cpm.current']() };
  for (const p of [slash.plan, panel.plan, { template: 'panel', filter: 'critical', limit: 5 }]) {
    const x = draftOf(p), pv = previewOf(x, data), rec = { key: x.manifest.key, version: '0.1.0', enabled: true, manifest: x.manifest, files: filesOf(x) };
    const run = await runMod(app, rec, 'run', { ...O, point: p.template === 'slash' ? 'slashCommand' : 'homePanel' });
    ok(run.kind === 'view' && JSON.stringify(run.view) === JSON.stringify(normalizeView(pv.view).view), p.template + ' ' + p.filter + ': the preview equals what the installed mod shows | ' + JSON.stringify(run).slice(0, 160));
  }
  const fx = draftOf(band.plan), frec = { key: fx.manifest.key, version: '0.1.0', enabled: true, manifest: fx.manifest, files: filesOf(fx) };
  const f0 = await runMod(app, frec, 'run', { ...O, point: 'band' });
  ok(f0.kind === 'empty', 'the finish band stays hidden at no slip');
  const fp = previewOf(fx, data), ref = data.cpm.finishDate, slipBy = 6;
  const crit = data.cpm.activities.find(a => a.critical && app.project.activities.find(x => x.id === a.id).dur > 0).id; // a critical activity 6 wd longer: the finish slips 6 wd
  app.project = { ...app.project, activities: app.project.activities.map(a => (a.id === crit ? { ...a, dur: a.dur + slipBy } : a)) }; app.baseline = E.solveCPM(app.project);
  const f1 = await runMod(app, frec, 'run', { ...O, point: 'band' });
  ok(fp.example && f1.kind === 'text' && f1.text === viewText(fp.view) && f1.text.includes(ref), 'a 6 wd slip shows the band exactly as the preview example | ' + JSON.stringify(f1) + ' vs ' + viewText(fp.view));
  ok(previewOf(fx, null).note.key === 'ws.mods.mk_pv_none', 'no open schedule: no preview, a note');
  // the chat turn: opens the draft in Mods, never runs it, never touches the schedule
  const chat = stubApp(); chat.opened = []; chat.wsOpen = (id, props) => { chat.opened.push([id, props]); return { ok: true }; };
  const h1 = hash(chat.project);
  const reply = await makeModTurn(chat, 'make a mod: show a band when the finish slips more than 5 days');
  ok(reply && reply.mode === 'rules' && reply.opens[0].feature === 'F184' && chat.opened[0][0] === 'F184' && chat.opened[0][1].make.template === 'band', 'the turn opens the draft in Mods (the work pane on Home) | ' + JSON.stringify(reply));
  ok(hash(chat.project) === h1 && chat.commits.length === 0 && chat.replies.length === 0, 'drafting changes nothing');
  ok((await makeModTurn(chat, 'what is the critical path?')) === null, 'another question goes on to the agent');
  const no = await makeModTurn(chat, 'make a mod that deletes the milestones');
  ok(no && no.warn && /only reads/.test(no.text) && chat.opened.length === 1, 'a change is refused in words, nothing opens');
  chat.state.agent = { model: { on: true, providerId: 'ollama', providers: { ollama: { connected: true } } } };
  chat.modelStore = { chat: async () => ({ text: '{"template":"slash","name":"top-float","filter":"float","limit":4}' }) };
  const viaModel = await makeModTurn(chat, 'make a mod: a command for the activities with little float');
  ok(viaModel && /^llm:ollama\//.test(viaModel.mode) && chat.opened.at(-1)[1].make.name === 'top-float' && chat.opened.at(-1)[1].make.limit === 4, 'with a model connected the model fills the template | ' + JSON.stringify(viaModel));
  chat.modelStore = { chat: async () => ({ text: '{"template":"band","code":"await sol.changes.transaction()"}' }) };
  const junk = await makeModTurn(chat, 'make a mod: show a band when the finish slips more than 5 days');
  ok(junk.mode === 'rules' && chat.opened.at(-1)[1].make.threshold === 5, 'a model answer that is not a valid plan: the offline template stays');
  chat.modelStore = { chat: async () => ({ text: '{"template":"band","threshold":1}' }) };
  ok((await makeModTurn(chat, 'make a mod that deletes the milestones')).warn, 'the model cannot lift the read-only refusal');
  for (const f of ['src/plugins/makeMod.ts', 'src/plugins/makeModChat.ts', 'src/views/mods/ModDraft.tsx']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    ok(!/modHost|jsCommand|skillSandbox|runMod|runSkill|changes\.propose|wsCommit|innerHTML/.test(s.replace(/^\/\/.*$/gm, '')), f + ': never runs a draft, never writes');
  }
  const agentChat = readFileSync(new URL('../src/state/agentChat.ts', import.meta.url), 'utf8') + readFileSync(new URL('../src/state/agentChatTurns.ts', import.meta.url), 'utf8');
  ok(agentChat.split('\n').length <= 1600 && /import\('\.\.\/plugins\/makeModChat\.(?:js|ts)'\)/.test(agentChat), 'agentChat loads the make-a-mod turn on demand, within the 1600-line cap of the chat pair');
}

// ---------- strings ----------
{
  const en = Object.keys(mods.en).sort().join(), id = Object.keys(mods.id).sort().join();
  ok(en === id, 'ws.mods: the same keys in EN and ID');
  const used = new Set();
  for (const f of ['src/views/mods/ModSlots.tsx', 'src/workspace/windows/ModPanelWindow.tsx', 'src/workspace/windows/F184Window.tsx', 'src/plugins/modsCore.ts', 'src/plugins/makeMod.ts', 'src/plugins/makeModChat.ts', 'src/views/mods/ModDraft.tsx']) {
    for (const m of readFileSync(new URL('../' + f, import.meta.url), 'utf8').matchAll(/'(ws\.mods\.[a-z_]*[a-z])'/g)) used.add(m[1]);
  }
  const missing = [...used].filter(k => !(k in mods.en));
  ok(!missing.length, 'every ws.mods key used exists | ' + missing.join());
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
