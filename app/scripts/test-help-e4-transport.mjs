// Wave E4 / Transport 615, 617-618, 661: one interface (put / list / get) over a practice mailbox, a shared folder and FTP / SFTP; FTP / SFTP can send but says "not connected" when asked
// to list or download. A distribution package written to a box reads back through the Receive logic unchanged. Synthetic data.   Usage: node scripts/test-help-e4-transport.mjs
import assert from 'node:assert/strict';
import * as T from '../src/workspace/logic/transport.js';
import * as DP from '../src/workspace/logic/distPack.js';
import * as AC from '../src/workspace/logic/access.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const rejects = async (p, code, m) => { try { await p; } catch (e) { eq(e.code, code, m); return e; } return assert.fail(m + ' (did not fail)'); };

// practice mailbox
const mb = T.memoryBox();
await mb.put('a.schedmate.json', '{"x":1}'); await mb.put('note.txt', 'hi');
eq(await mb.list(), ['a.schedmate.json', 'note.txt'], 'the mailbox lists what was put');
eq(await mb.get('a.schedmate.json'), '{"x":1}', 'and reads it back');
await rejects(mb.get('nope'), 'missing', 'a missing file is an error');
await rejects(mb.put('../evil', 'x'), 'badName', 'a path in the name is refused');
await rejects(mb.put('a/b', 'x'), 'badName', 'so is a slash');
eq((await T.inboxFiles(mb)).map(f => f.name), ['a.schedmate.json'], 'Receive sees package files only');

// shared folder with a fake directory handle
const store = new Map();
const dir = {
  getFileHandle: async (name, o) => { if (!store.has(name) && !(o && o.create)) throw new Error('nf'); return { createWritable: async () => ({ write: async (t) => store.set(name, t), close: async () => {} }), getFile: async () => ({ text: async () => store.get(name) }) }; },
  values: async function* () { for (const k of store.keys()) yield { kind: 'file', name: k }; yield { kind: 'directory', name: 'sub' }; },
};
const fb = T.folderBox(dir, dir);
await fb.put('p.schedmate.json', '{"y":2}');
eq(await fb.list(), ['p.schedmate.json'], 'folder: files only, not sub folders');
eq(await fb.get('p.schedmate.json'), '{"y":2}', 'folder: reads back');
await rejects(T.folderBox(null, dir).put('x', 'y'), 'noFolder', 'no Outbox chosen: a clear error');
await rejects(T.folderBox(dir, null).list(), 'noFolder', 'no Inbox chosen: a clear error');

// FTP / SFTP: send yes, receive says not connected
const sent = [];
for (const kind of ['ftp', 'sftp']) {
  const rb = T.remoteBox(kind, async (name, text) => { sent.push([kind, name, text]); });
  await rb.put('u.schedmate.json', 'body');
  const e = await rejects(rb.list(), 'notConnected', kind + ' list says not connected');
  ok(e instanceof T.NotConnected && e.message.includes(kind.toUpperCase()) && /not connected/.test(e.message), kind + ' message names the protocol and the state');
  await rejects(rb.get('u.schedmate.json'), 'notConnected', kind + ' download says not connected');
  await rejects(T.inboxFiles(rb), 'notConnected', kind + ' Inbox is never silently empty');
}
eq(sent.length, 2, 'both sends went to the server client');

// by hand
const got = []; const hb = T.handBox((nm, tx) => got.push([nm, tx]));
await hb.put('h.schedmate.json', 'z'); eq(got, [['h.schedmate.json', 'z']], 'by hand: put downloads');
eq(await hb.list(), [], 'by hand: nothing to read back');

// a real package through a box
const org = AC.demoOrg(), project = { name: 'P', calendars: {}, activities: [{ id: 'A1', name: 'One', dur: 3, preds: [], wbs: 'Envelope', req: {} }], resources: [] };
for (const u of org.users) if (u.id === 'u2') { u.addressOut = u.email; u.addressIn = u.email; }
const row = AC.distributionPreview(org, project).find(r => r.status === 'send');
ok(!!row, 'the demo organisation has a user the distribution would send to');
const pkg = DP.buildPackage(org, project, row.id), u = org.users.find(x => x.id === row.id), name = DP.fileName(project, u);
const box = T.memoryBox(); await box.put(name, JSON.stringify(pkg));
const files = await T.inboxFiles(box), r = DP.readPackage(await files[0].text());
ok(r.ok && r.pkg.user.id === row.id, 'a distribution package written to the box is read back by Receive');
console.log('help-e4-transport: ' + n + ' checks passed');
