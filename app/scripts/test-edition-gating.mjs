// W-58 edition gating of windows, menus, ribbon, launcher and palette: the registry's canOpen asks the installed edition. Opt-in: no edition (open), free and viewer gate nothing.
// Flags per window are the ASSUMED mapping in logic/editions.js FEATURE_FLAG; the per-edition truth comes from the F37 matrix (EDITION_MATRIX). Run from app/: node scripts/test-edition-gating.mjs
import assert from 'node:assert/strict';
// no import of i18n/ws/register.js (the lazy window strings): the reason must read from the bundled shell strings, as in the browser menus built before the lazy chunk loads
import { loadFeatures } from './lib-workspace.mjs';
import { CATALOG } from '../src/workspace/catalog.js';
import { canOpen } from '../src/workspace/registry.js';
import * as E from '../src/workspace/logic/editions.js';
import { EDITION_MATRIX } from '../src/workspace/logic/plansView.js';
import { buildEntries } from '../src/workspace/logic/projectWindow.js';
import { buildMenuBar } from '../src/workspace/logic/menuBar.js';
import { ribbonModel } from '../src/workspace/logic/ribbon.js';
import { GROUPS } from '../src/workspace/logic/headerNav.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const features = (await loadFeatures()).map(x => x.d);
const byId = new Map(features.map(f => [f.id, f]));
const use = (edition) => { globalThis.localStorage = { getItem: (k) => (k === E.KEY ? JSON.stringify({ edition }) : null), setItem() {} }; };
const none = () => { delete globalThis.localStorage; };

// every mapped window exists and every flag is a matrix row
for (const [id, flag] of Object.entries(E.FEATURE_FLAG)) { ok(byId.has(id), id + ' is a registered window'); ok(EDITION_MATRIX.some(r => r.id === flag), id + ' flag ' + flag); }

// default and every non-flag edition: nothing gated, the reasons are empty
none();
for (const f of features) eq(canOpen(f, 'admin'), { ok: true, reason: '' }, 'no storage ' + f.id);
for (const ed of ['open', 'free', 'viewer']) { use(ed); for (const f of features) eq(canOpen(f, 'admin').ok, true, ed + ' ' + f.id); }

// pro / standard / lite: a mapped window is closed exactly when the matrix column lacks its flag; every other window stays open
const col = { pro: 0, standard: 1, lite: 3 };
for (const [ed, i] of Object.entries(col)) {
  use(ed);
  for (const f of features) {
    const flag = E.FEATURE_FLAG[f.id], row = EDITION_MATRIX.find(r => r.id === flag);
    const want = !flag || row.flags[i];
    const g = canOpen(f, 'admin');
    eq(g.ok, want, ed + ' ' + f.id);
    if (!want) ok(g.edition === true && /edition/i.test(g.reason) && !g.reason.startsWith('ws.'), 'visible reason ' + g.reason);
  }
}
for (const id of Object.keys(E.FEATURE_FLAG)) ok(E.editionBlock(E.clean({ edition: 'pro' }), id) === null, 'pro has crews/risk/portfolio/web/optimisation');
use('lite'); ok(!canOpen(byId.get('F51'), 'admin').ok && !canOpen(byId.get('F66'), 'admin').ok && !canOpen(byId.get('F75'), 'admin').ok);
ok(canOpen(byId.get('F12'), 'admin').ok && canOpen(byId.get('F18'), 'admin').ok, 'exchange and basic levelling stay open in Lite');

// the surfaces: launcher entry, menu bar entry, ribbon entry all carry the disabled state and the reason
const standardGated = Object.keys(E.FEATURE_FLAG).filter(id => !EDITION_MATRIX.find(r => r.id === E.FEATURE_FLAG[id]).flags[1]);
ok(standardGated.length > 0, 'Standard lacks something');
use('standard');
const entries = buildEntries(CATALOG, features, 'admin');
for (const id of standardGated) { const e = entries.find(x => x.id === id); ok(e && !e.openable && /edition/i.test(e.reason), 'launcher ' + id); }
ok(entries.find(x => x.id === 'F12').openable, 'launcher keeps F12');
const ctx = { t: (k) => k, features: byId, nameOf: (id) => (byId.get(id) || {}).name || id, role: 'admin', canUndo: false, canRedo: false, windows: [], panels: {}, tab: 'gantt', focusKey: null };
const items = buildMenuBar(ctx).flatMap(g => g.items || []);
const menuHit = items.filter(it => it.key && it.key.startsWith('f:') && standardGated.includes(it.key.slice(2)));
for (const it of menuHit) ok(it.disabled !== true && it.locked && /edition/i.test(it.reason), 'menu ' + it.key);
const rctx = { ...ctx, t: (k) => k };
let ribbonHits = 0;
for (const g of GROUPS) {
  for (const r of ribbonModel(g.id, rctx, {}).featItem.rows) if (/^f:/.test(r.key) && standardGated.includes(r.key.slice(2))) { ok(r.disabled !== true && r.locked && /edition/i.test(r.reason), 'ribbon ' + r.key); ribbonHits++; }
}
ok(ribbonHits === standardGated.length, 'every gated window is listed once in a ribbon Features submenu');
use('lite');
const liteRisk = buildMenuBar(ctx).find(g => g.id === 'risk').items.flatMap(it => [it, ...(it.sub || [])]).filter(it => /^f:F(43|60|63|66)$/.test(it.key));
eq(liteRisk.length, 4, 'Risk menu lists the four risk windows');
for (const it of liteRisk) ok(it.disabled !== true && it.locked && /edition/i.test(it.reason), 'Lite menu ' + it.key);
ok(buildMenuBar(ctx).find(g => g.id === 'risk').items.flatMap(it => [it, ...(it.sub || [])]).find(it => it.key === 'f:F61').disabled !== true, 'F61 (switches) is not a risk-simulation flag');
const rk = () => buildMenuBar(ctx).find(g => g.id === 'risk').items.flatMap(it => [it, ...(it.sub || [])]);
for (const k of ['rk:import', 'rk:export', 'rk:setopt', 'rk:setpes', 'rk:setvals', 'rk:delmc', 'rk:delall']) { const it = rk().find(x => x.key === k); ok(it && it.disabled !== true && it.locked && /edition/i.test(it.reason), 'Lite locks ' + k); }
use('pro'); ok(rk().every(it => !it.locked), 'Pro locks no risk entry');
use('lite');
use('pro'); ok(buildMenuBar(ctx).find(g => g.id === 'risk').items.flatMap(it => [it, ...(it.sub || [])]).filter(it => /^f:F(43|60|63|66)$/.test(it.key)).every(it => !it.disabled), 'Pro keeps them');
console.log('ribbon entries gated: ' + ribbonHits);

// E-01: lockOf names the lowest edition that has the window; an available window has no lock; includedIn / lockedFlags follow the matrix
use('standard');
const lk = E.lockOf('F64', 'Optimisation');
ok(lk && lk.flag === 'optimisation' && lk.inc.join() === 'pro' && /Optimisation/.test(lk.tip) && /Pro/.test(lk.tip) && /Standard/.test(lk.tip), 'lockOf F64 on Standard: ' + (lk && lk.tip));
ok(E.lockOf('F51', 'Crews') === null && E.lockOf('F12', 'x') === null, 'lockOf: available or unmapped = null');
eq(E.includedIn('crews').join(), 'standard,pro', 'crews in Standard and Pro'); eq(E.lockedFlags('lite').length, 6, 'Lite leaves six flags locked (the five Spider rows and the assumed bim row, I-09)');
ok(canOpen(byId.get('F64'), 'admin').edition === true, 'canOpen flags edition blocks so wsOpen can tell them apart');
use('open'); ok(E.lockOf('F64', 'Optimisation') === null, 'open edition locks nothing');
// E-01 round 1: a locked palette row stays enabled and opens the locked screen (carries the lock word); a blocked storage keeps the edition for the session and says so
{
  const { buildCommands } = await import('../src/workspace/logic/commands.js');
  const { stateOf } = await import('../src/workspace/logic/tips.js');
  const build = () => buildCommands({ app: {}, features, role: 'admin', views: [], projects: [] });
  use('standard');
  const cmds = build(), row = cmds.find(c => c.id === 'open:F64');
  ok(row && stateOf(row, {}).ok === true, 'palette: the locked Funding row is enabled (Enter opens the locked screen)');
  ok(row.lock && /Pro/.test(row.lock.tip), 'palette: the row carries its lock (word and tip)');
  ok(!cmds.find(c => c.id === 'open:F12').lock, 'palette: an available window has no lock');
  use('open'); ok(!build().find(c => c.id === 'open:F64').lock, 'palette: open edition locks nothing');
  none();
  let blocked = true, raw = null;
  const st = { getItem: () => raw, setItem: (k, v) => { if (blocked) throw new Error('blocked'); raw = v; } };
  eq(E.writeEdition(st, { edition: 'lite' }).edition, 'lite', 'blocked storage: the new edition is returned');
  eq(E.readEdition(st).edition, 'lite', 'blocked storage: kept for this session');
  ok(E.editionHeld(st) === true, 'blocked storage: editionHeld says it was not saved');
  blocked = false; E.writeEdition(st, { edition: 'standard' });
  ok(E.editionHeld(st) === false && E.readEdition(st).edition === 'standard' && raw, 'a working write clears the held value');
}
// the locked-screen rule: wsOpen lets an edition block through (the window shows the screen), any other refusal still refuses
none();
console.log('test-edition-gating: ' + n + ' checks passed');
