// GDS (Google Drive and Sheets, io/google/drive.js): config gate, request shapes against a fake fetch, Sheet diff and apply. No Google.
import * as G from '../src/io/google/drive.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const calls = [];
const fake = (answers) => async (url, init = {}) => {
  calls.push({ url, init });
  const a = answers.shift() || {};
  return { ok: a.status ? a.status < 300 : true, status: a.status || 200, json: async () => a.json || {}, arrayBuffer: async () => new Uint8Array(a.bytes || [1, 2, 3]).buffer };
};

console.log('config');
ok(!G.googleConfig({}).ready, 'no client id: not ready');
ok(!G.googleConfig({ VITE_GOOGLE_CLIENT_ID: 'abc' }).ready, 'a client id that is not a Google one: not ready');
ok(G.googleConfig({ VITE_GOOGLE_CLIENT_ID: '123-x.apps.googleusercontent.com', VITE_GOOGLE_API_KEY: 'k' }).ready, 'a Google client id: ready');
ok(/drive\.file/.test(G.SCOPES) && !/auth\/drive(\s|$)/.test(G.SCOPES), 'scope is drive.file, never the whole Drive');

console.log('drive');
const bytes = await G.download(fake([{ bytes: [7, 8] }]), 'T', 'abc_1-2');
ok(bytes.length === 2 && calls[0].url.endsWith('/files/abc_1-2?alt=media') && calls[0].init.headers.Authorization === 'Bearer T', 'download: alt=media with the bearer token');
let threw = false; try { await G.download(fake([]), 'T', '../x'); } catch { threw = true; }
ok(threw, 'download refuses an id that is not a Drive id');
calls.length = 0;
const up = await G.upload(fake([{ json: { id: 'n1', name: 'a.xer' } }]), 'T', { name: 'a.xer', blob: new Blob(['ERMHDR'], { type: 'application/octet-stream' }) });
const body = await calls[0].init.body.text();
ok(up.id === 'n1' && calls[0].init.method === 'POST' && /uploadType=multipart/.test(calls[0].url) && /"name":"a.xer"/.test(body) && /ERMHDR/.test(body), 'upload: a new file is a multipart POST with the name and the bytes');
calls.length = 0;
await G.upload(fake([{ json: { id: 'n1' } }]), 'T', { name: 'a.xer', blob: new Blob(['x']), fileId: 'n1' });
ok(calls[0].init.method === 'PATCH' && calls[0].url.includes('/files/n1?'), 'upload with a file id: a new revision (PATCH)');
threw = false; try { await G.download(fake([{ status: 403, json: { error: { message: 'insufficient scope' } } }]), 'T', 'a'); } catch (e) { threw = /403: insufficient scope/.test(e.message); }
ok(threw, 'a Google error says the status and its message');

console.log('sheets');
const P = { activities: [{ id: 'A1', name: 'Dig', dur: 3 }, { id: 'A2', name: 'Pour', dur: 2 }] };
const rows = G.tableOf(P);
ok(rows.length === 3 && rows[0].join() === G.SHEET_HEAD.join() && rows[1].join() === 'A1,Dig,3', 'tableOf: header then ID, Name, Duration');
calls.length = 0;
const sh = await G.sheetCreate(fake([{ json: { spreadsheetId: 'S1', spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/S1' } }, {}]), 'T', 'Road', rows);
ok(sh.id === 'S1' && calls.length === 2 && calls[1].init.method === 'PUT' && JSON.parse(calls[1].init.body).values.length === 3, 'sheetCreate: create, then write the rows');
const d = G.diffSheet(P, [G.SHEET_HEAD, ['A1', 'Dig trench', 3], ['A2', 'Pour', 5], ['A9', 'X', 1], ['A1', 'Dig', 'two'], ['', '', '']]);
ok(d.changes.length === 2 && d.changes[0].field === 'name' && d.changes[1].to === 5, 'diffSheet: a renamed and a longer activity');
ok(d.unknown.join() === 'A9' && d.bad.join() === 'A1', 'diffSheet: an unknown id and a bad duration are skipped and named');
ok(G.diffSheet(P, G.tableOf(P)).changes.length === 0, 'diffSheet: an untouched Sheet has no changes');
ok(G.diffSheet(P, [G.SHEET_HEAD, ['A1', 'Dig', -1], ['A2', 'Pour', 2.5]]).bad.length === 2, 'diffSheet: negative or fractional days are refused');
const after = G.applySheet(P, [d.changes[1]]);
ok(after.activities[1].dur === 5 && P.activities[1].dur === 2 && after.activities[0] === P.activities[0], 'applySheet: a new project, the source untouched, unchanged rows shared');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
