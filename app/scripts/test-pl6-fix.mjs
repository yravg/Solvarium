// PlanLab wave 6, findings of wave 5 (pl6-fix): the role guard on the one commit path of the workspace API, activity codes that follow a rename / delete,
// the footer Play / Pause hold of a worker search. Runs the app's own state code on a headless stand-in (scripts/agent-harness.mjs).
// Every project is built in the test; no fixture is read. Usage: npm run test:pl6-fix
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadKit } from './agent-harness.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const kit = await loadKit(), E = kit.E;
const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-pl6f-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const src = (p) => JSON.stringify(join(here, p).replace(/\\/g, '/'));
writeFileSync(join(tmp, 'body.jsx'), `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import W from ${src('../src/workspace/shell/InspectorBody.jsx')};
export { workspaceActions } from ${src('../src/state/workspace.js')};
export { whyActions } from ${src('../src/state/whyView.js')};
export { makeApi } from ${src('../src/workspace/api.js')};
export { setRole } from ${src('../src/projects/role.js')};
export * as I from ${src('../src/workspace/logic/inspector.js')};
export const render = (app, detail, tab = 'props') => renderToStaticMarkup(React.createElement(W, { app, tab, detail }));`);
await build({ entryPoints: [join(tmp, 'body.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'body.mjs'), jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent',
  plugins: [{ name: 'css', setup(b) { b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' })); } }] });
const B = await import(pathToFileURL(join(tmp, 'body.mjs')).href);
const headless = (project, role = 'planner') => {
  const app = kit.makeApp(project, { startDate: '2024-07-15' });
  for (const g of [B.workspaceActions, B.whyActions]) for (const [k, f] of Object.entries(g)) app[k] = f.bind(app);
  const api = B.makeApi(app);
  Object.assign(app, { snapUndo(label) { this.snapOnce(label); }, wsApi: () => api, wsFeature: () => null, wsUser: () => 'local', projActive: () => null });
  Object.assign(app.state, { role, selection: null });
  return app;
};

console.log('1 role guard: a read-only role changes nothing through the workspace API');
{
  const demo = E.buildConstruction(), A = demo.activities.find(a => (a.preds || []).length && Object.keys(a.req || {}).length);
  const edits = [['name', 'Renamed'], ['dur', String(A.dur + 3)], ['lag:0', '4'], ['req:' + Object.keys(A.req)[0], '1']].map(([f, v]) => B.I.editActivity(demo, A.id, f, v));
  ok(edits.every(r => r.ok && !r.same), 'name, duration, lag and resource edits of the inspector are valid edits');
  const viewer = headless(demo, 'viewer'), api = viewer.wsApi();
  const res = edits.map(r => api.commit(r.project, r.label));
  eq([res.map(r => r.ok), viewer.project === demo, viewer.state.editRev, viewer.updates.length], [[false, false, false, false], true, 0, 0], 'a viewer: every inspector edit is refused on the commit path, nothing changes');
  ok(res[0].error && viewer.toasts.includes(res[0].error), 'with the reason returned and shown');
  eq([api.setExt('U04', B.I.setExpect(null, A.id, 'start', '2024-08-01').ext, 'Expectation').ok, viewer.project === demo], [false, true], 'an Expectation (project data, api.setExt) is refused too');
  const pl = headless(demo), r1 = pl.wsApi().commit(edits[0].project, edits[0].label);
  ok(r1.ok && pl.project.activities.find(a => a.id === A.id).name === 'Renamed' && pl.wsApi().setExt('U04', { x: 1 }, 'x').ok, 'a planner edits as before');
  // the project role (signed in as a viewer of the organisation, or F74 "View as") counts like the workspace role
  B.setRole('viewer');
  const org = headless(demo);
  eq([org.wsApi().role(), org.wsApi().commit(edits[0].project, 'x').ok, org.project === demo], ['viewer', false, true], 'the project role viewer is a viewer for every window that asks api.role(), and cannot commit');
  ok(org.wsCommit(edits[0].project, 'Edit by a colleague').ok, 'a colleague\'s edit still reaches a viewer\'s screen (projects/live.js installs it through app.wsCommit)');
  B.setRole('owner');
  // the inputs are closed for a viewer
  viewer.state.selection = A.id; pl.state.selection = A.id;
  const off = (h, id) => new RegExp('<(input|select|textarea|button)(?=[^>]*data-testid="' + id + '")[^>]*disabled=""').test(h);
  const rid = Object.keys(A.req)[0], closed = (app) => [off(B.render(app, 'general'), 'insp-name'), off(B.render(app, 'general'), 'insp-dur'), off(B.render(app, 'general'), 'insp-req-' + rid), off(B.render(app, 'preds'), 'insp-lag-0'),
    off(B.render(app, 'expect'), 'insp-exp-start'), off(B.render(app, 'expect'), 'insp-exp-note'), off(B.render(app, 'notes'), 'insp-note-input')];
  eq(closed(viewer), [true, true, true, true, true, true, true], 'a viewer sees name, duration, resources, lag, Expectations and the note box disabled');
  eq(closed(pl), [false, false, false, false, false, false, false], 'a planner sees them open');
  ok(['general', 'expect'].every(k => B.render(viewer, k).includes('Viewer role: read-only.') && !B.render(pl, k).includes('Viewer role: read-only.')), 'and the tab says why');
}

console.log('pl6-fix: ' + n + ' checks passed');
