// PLG-012: install and uninstall for the Installed list (workspace/logic/extInstall.js). The consent model (scopes by tier, "will not", the Adds list,
// an update asks only for the new scopes), a bad file is refused with the reason, an install writes the registry record, the browser assets
// and the open project's assets as ONE commit, and an uninstall gives the stores and the project back byte for byte. Uses the first-party
// packs of app/public/extensions/ on the 1km road #5 demo.
//   node scripts/test-plg-install.mjs
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.js';
import { inspectPackage, consentModel, installPackage, uninstallPackage, installFromPost } from '../src/workspace/logic/extInstall.js';
import { makeApi } from '../src/workspace/api.js';
import { setRole } from '../src/projects/role.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; }, dump: () => JSON.stringify(Object.keys(m).sort().map(k => [k, m[k]])) }; };
globalThis.localStorage = memStore();
const pack = (key) => new Uint8Array(readFileSync(new URL('../public/extensions/' + key + '.solx', import.meta.url)));
const road = () => spiderToProject(readFileSync(new URL('../public/uploads/solvarium-demo/corridor_5.json', import.meta.url), 'utf8')).project;

// ---------- the consent model ----------
{
  const lk = inspectPackage(pack('solvarium.lookahead'));
  ok(lk.ok, 'a first-party package reads: ' + (lk.errors || []).join('; '));
  const m = consentModel(lk.manifest, { files: lk.files });
  ok(m.name === 'Three-week look-ahead' && m.verified && m.author === 'Solvarium' && !m.update, 'name, verified author, a first install');
  ok(m.tiers.map(g => g.tier).join() === 'T0,T1' && m.tiers[0].rows[0].scope === 'schedule:read' && /Read the schedule/.test(m.tiers[0].rows[0].text), 'the scopes by tier in plain words: ' + JSON.stringify(m.tiers));
  ok(m.willNot.includes('wn_network') && m.willNot.includes('wn_write') && m.willNot.includes('wn_files'), 'it will not reach the network, write without Accept or touch files');
  ok(m.adds.some(a => a.kind === 'commands' && a.n === 1) && m.adds.some(a => a.kind === 'layouts' && a.n === 1), 'it adds one command and one layout: ' + JSON.stringify(m.adds));
  ok(consentModel(lk.manifest, { files: lk.files, lang: 'id' }).tiers[0].rows[0].text !== m.tiers[0].rows[0].text, 'the scope text is in the language of the app');
  const up = consentModel({ ...lk.manifest, version: '1.1.0', scopes: [...lk.manifest.scopes, 'engine:run'] }, { files: lk.files, previous: lk.manifest });
  ok(up.update && up.update.from === '1.0.0' && up.newScopes.join() === 'engine:run' && up.tiers.length === 1 && up.tiers[0].rows.length === 1, 'an update asks only for the new scope');
  ok(consentModel(lk.manifest, { files: lk.files, previous: lk.manifest }).tiers.length === 0, 'an update with no new scope asks for nothing');
  const cal = inspectPackage(pack('solvarium.offshore-calendars')), cm = consentModel(cal.manifest, { files: cal.files });
  ok(cm.tiers.length === 0 && cm.adds.some(a => a.kind === 'calendars' && a.n === 3), 'a data pack asks for no scope and lists its three calendars');
  const bad = inspectPackage(new Uint8Array([1, 2, 3]));
  ok(!bad.ok && bad.errors.length, 'a file that is not a package is refused with the reason: ' + bad.errors.join('; '));
}

// ---------- install / uninstall on the road demo ----------
const app = {
  E, project: road(), state: { startDate: '2024-07-15', role: 'planner' }, commits: [], toasts: [],
  setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
  toastUndo(t) { this.toasts.push(t); },
  wsCommit(p, label) { this.project = p; this.commits.push(label); return { ok: true }; },
};
const api = makeApi(app), registry = openRegistry({ backend: memoryBackend() }), storage = memStore();
const ctx = { registry, storage, api, E, startDate: '2024-07-15', user: 'u1', project: 'ROAD', now: 1 };
const frozenP = JSON.stringify(app.project), frozenS = storage.dump();
{
  const cal = inspectPackage(pack('solvarium.offshore-calendars'));
  const r = await installPackage(ctx, cal);
  ok(r.ok && r.committed && app.commits.length === 1 && /Install Offshore calendars 1\.0\.0/.test(app.commits[0]), 'installing the calendar pack is one commit on the open project: ' + app.commits);
  ok(app.project.calendars['off-7d'] && (await registry.get('solvarium.offshore-calendars')).enabled, 'the calendars are on the project and the record is installed');
  const st = inspectPackage(pack('solvarium.dcma-strict'));
  const r2 = await installPackage(ctx, st);
  ok(r2.ok && !r2.committed && app.commits.length === 1, 'the check-set pack writes only the browser store, no commit');
  ok(JSON.parse(storage.getItem('schedmate.schemes')).attach.ROAD === 'x:solvarium.dcma-strict:strict', 'the strict set is attached to the open project');
  const lk = inspectPackage(pack('solvarium.lookahead'));
  ok((await installPackage(ctx, lk)).ok && (await registry.list()).length === 3, 'three packs installed');
  // an update of the calendar pack: one more commit, still one copy of each calendar
  const v2 = { ...cal, manifest: { ...cal.manifest, version: '1.0.1' } };
  const r3 = await installPackage(ctx, v2);
  ok(r3.ok && r3.previous === '1.0.0' && app.commits.length === 2 && /Update Offshore calendars 1\.0\.1/.test(app.commits[1]), 'an update re-installs the project part as one commit');
  ok(Object.keys(app.project.calendars).filter(k => k.startsWith('off-')).length === 3, 'the update leaves one copy of each calendar');
  for (const key of ['solvarium.lookahead', 'solvarium.dcma-strict', 'solvarium.offshore-calendars']) ok((await uninstallPackage(ctx, key)).ok, 'uninstall ' + key);
  ok(JSON.stringify(app.project) === frozenP, 'after uninstall the road project is byte for byte as before');
  ok(storage.dump() === frozenS, 'and every browser store too');
  ok((await registry.list()).length === 0, 'and nothing is installed');
  ok(!(await uninstallPackage(ctx, 'solvarium.lookahead')).ok, 'uninstalling what is not installed says so');
}
{ // a viewer: the project part is refused and the install says it
  const P0 = JSON.stringify(app.project), S0 = storage.dump(), n0 = app.commits.length;
  setRole('viewer');
  const r = await installPackage(ctx, inspectPackage(pack('solvarium.offshore-calendars')));
  ok(!r.ok && !r.committed && r.errors.some(s => /not added/.test(s)), 'for a viewer the install is refused, with the reason: ' + (r.errors || []).join(' | '));
  ok(!(await registry.get('solvarium.offshore-calendars')) && storage.dump() === S0 && JSON.stringify(app.project) === P0 && app.commits.length === n0, 'and nothing stays half installed: no record, stores and project unchanged');
  setRole('planner');
  ok((await installPackage(ctx, inspectPackage(pack('solvarium.offshore-calendars')))).committed, 'a planner installs it');
  const P1 = JSON.stringify(app.project), S1 = storage.dump();
  setRole('viewer');
  const u = await uninstallPackage(ctx, 'solvarium.offshore-calendars');
  ok(!u.ok && u.errors.some(s => /could not be removed/.test(s)), 'a viewer cannot uninstall the project part: ' + (u.errors || []).join(' | '));
  ok(!!(await registry.get('solvarium.offshore-calendars')) && storage.dump() === S1 && JSON.stringify(app.project) === P1, 'and the pack stays installed, so the uninstall can be retried');
  setRole('planner');
  ok((await uninstallPackage(ctx, 'solvarium.offshore-calendars')).ok && JSON.stringify(app.project) === P0 && storage.dump() === S0, 'the retry as a planner removes it all');
}
{ // a browser store that throws (quota): the install rolls back
  const before = storage.dump(), P0 = JSON.stringify(app.project);
  const real = storage.setItem; storage.setItem = () => { throw new Error('quota'); };
  const r = await installPackage(ctx, inspectPackage(pack('solvarium.dcma-strict')));
  storage.setItem = real;
  ok(!r.ok && /could not be written/.test(r.errors[0]) && !(await registry.get('solvarium.dcma-strict')) && storage.dump() === before && JSON.stringify(app.project) === P0, 'a failing browser store refuses the install and leaves nothing behind: ' + (r.errors || []).join(' | '));
}

{ // COM-006: a community post's .solx goes through installPackage after the store's policy checks
  const pkg = inspectPackage(pack('solvarium.dcma-strict'));
  const killed = await installFromPost(ctx, pkg, { killList: [{ key: 'solvarium.dcma-strict', reason: 'test' }] });
  ok(!killed.ok && /kill list/.test(killed.errors[0]) && !(await registry.get('solvarium.dcma-strict')), 'a killed package from a post is refused');
  const appr = await installFromPost(ctx, pkg, { policy: { approval: true }, role: 'planner' });
  ok(!appr.ok && /approves every install/.test(appr.errors[0]), 'approval on: a planner cannot install from a post');
  const r = await installFromPost(ctx, pkg, {});
  ok(r.ok && (await registry.get('solvarium.dcma-strict')) && (await uninstallPackage(ctx, 'solvarium.dcma-strict')).ok, 'a post package installs and uninstalls like a store package');
}

console.log(fail ? 'FAIL ' + fail + ' of ' + (pass + fail) : 'ok ' + pass + ' pass, 0 fail');
process.exit(fail ? 1 : 0);
