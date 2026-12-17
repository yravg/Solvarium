// FEAT-21 comments on an activity in the inspector (Notebooks tab): workspace/shell/ActivityComments.jsx over the F74 collab client. Rendered with
// react-dom/server through esbuild (no DOM); the client calls are checked against a fake request. Usage: npm run test:activity-comments
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collabClient, targetOf, scheduleKey, threads } from '../src/workspace/logic/collab.js';
import ws from '../src/i18n/ws/pl4g.json' with { type: 'json' };

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), tmp = mkdtempSync(join(here, '../node_modules/.sm-acom-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const p = (x) => JSON.stringify(join(here, x).replace(/\\/g, '/'));
writeFileSync(join(tmp, 'c.jsx'), `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import C from ${p('../src/workspace/shell/ActivityComments.jsx')};
import { addStrings } from ${p('../src/i18n/index.js')}; import s from ${p('../src/i18n/ws/pl4g.json')} with { type: 'json' }; addStrings(s);
export const render = (props) => renderToStaticMarkup(React.createElement(C, props));`);
await build({ entryPoints: [join(tmp, 'c.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'c.mjs'), jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'silent' });
const C = await import(pathToFileURL(join(tmp, 'c.mjs')).href);

const project = { name: 'Riverside', activities: [{ id: 'A1', name: 'Dig' }] };
const app = (role = 'planner', code = 'RIV') => ({ project, projActive: () => (code ? { project: { code } } : null), wsApi: () => ({ role: () => role }) });

// signed out: says where comments live; signed in: the list heading and the composer
ok(C.render({ app: app(), id: 'A1', org: null }).includes('data-testid="insp-com-off"'), 'no organisation: a note, no composer');
const fake = { comments: async () => ({ ok: true, rows: [] }), post: async () => ({ ok: true }), removeComment: async () => ({ ok: true }) };
const h = C.render({ app: app(), id: 'A1', client: fake, org: 5 });
ok(h.includes('data-testid="insp-comments"') && h.includes('data-testid="insp-com-input"') && h.includes('data-testid="insp-com-post"'), 'a planner gets the list and the composer');
ok(!C.render({ app: app('viewer'), id: 'A1', client: fake, org: 5 }).includes('insp-com-input'), 'a viewer reads only');

// the target and schedule are the ones F74 Team uses, so both screens show the same thread
eq(targetOf('activity', 'A1'), 'activity:A1', 'target of an activity');
eq([scheduleKey(app()), scheduleKey(app('planner', null))], ['RIV', 'Riverside'], 'schedule key: the stored project code, else the schedule name');
const f74 = readFileSync(new URL('../src/workspace/windows/F74Team.jsx', import.meta.url), 'utf8');
ok(f74.includes("(active && active.project.code) || api.project().name || 'schedule'") && f74.includes("targetOf(kind, ref)"), 'F74 files comments under the same schedule key and target rule');

// the client the component calls: list, post with parent, delete
const calls = [], req = async (method, path, body) => { calls.push([method, path, body]); return { status: 200, body: method === 'GET' ? { comments: [{ id: 1, target: 'activity:A1', parentId: null, author: 'ana', body: 'hi', mentions: [] }, { id: 2, target: 'activity:A1', parentId: 1, author: 'bo', body: 'ok', mentions: [] }] } : { id: 3 } }; };
const cl = collabClient(req, 5);
const got = await cl.comments('RIV', 'activity:A1');
eq(calls[0].slice(0, 2), ['GET', '/api/orgs/5/comments?project=RIV&target=activity%3AA1'], 'the list is read for this schedule and activity');
eq(threads(got.rows).map(t => [t.id, t.replies.map(r => r.id)]), [[1, [2]]], 'replies thread under their comment');
await cl.post({ project: 'RIV', target: 'activity:A1', body: 'hello @ana', parentId: 1 });
eq(calls[1], ['POST', '/api/orgs/5/comments', { project: 'RIV', target: 'activity:A1', body: 'hello @ana', parentId: 1 }], 'post carries the target and the parent');

// wiring: the Notebooks tab of the inspector holds it; strings EN + ID
const insp = readFileSync(new URL('../src/workspace/shell/InspectorBody.jsx', import.meta.url), 'utf8');
ok(insp.includes("import ActivityComments from './ActivityComments.jsx'") && insp.includes('<ActivityComments app={app} id={id} />'), 'the Notebooks tab shows the team comments under the local notes');
for (const k of ['com_title', 'com_off', 'com_none', 'com_ph', 'com_post', 'com_reply', 'com_delete', 'com_replying']) ok(ws.en['ws.insp.' + k] && ws.id['ws.insp.' + k] && ws.en['ws.insp.' + k] !== ws.id['ws.insp.' + k], k + ' in EN and ID');
console.log('activity-comments: ' + n + ' checks passed');
