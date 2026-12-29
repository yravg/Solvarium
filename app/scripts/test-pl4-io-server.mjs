// PlanLab PRD wave 4 (pl4-io), COL-001: the push transport. The API server over real HTTP on a throwaway in-memory database; the event stream
// (GET /api/orgs/:org/stream, server-sent events) is read with fetch, and the window's client (workspace/logic/collab.js liveChannel) is driven
// with an EventSource that follows the browser's contract over the same fetch (the native one is exercised in scripts/test-pl4-io-ui.mjs).
// Usage: npm run test:pl4-io
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { openRemoteStorage } from '../src/projects/remoteStorage.ts';
import { orgRequest, collabClient, liveChannel, savedByOther, LIVE_EVENTS } from '../src/workspace/logic/collab.js';
import { ROUTES } from '../src/workspace/logic/hostedApi.js';
import pl3c from '../src/i18n/ws/pl3c.json' with { type: 'json' };

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(5)) { const v = fn(); if (v) return v; } return fn() || null; };
const quiet = () => sleep(120); // long enough for an event that should NOT come to have come

let skew = 0;
const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer, now: () => Date.now() + skew, collab: { pingMs: 60 } }));
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const bearer = (session) => (session ? { authorization: 'Bearer ' + session } : {});
const call = async (method, path, body, session) => {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...bearer(session) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find(x => x.to === email);
  return (/sm_session=([^;]+)/.exec((await call('POST', '/api/auth/signin', { token: /signin=([\w-]+)/.exec(m.text)[1], name: email.split('@')[0] })).cookie) || [])[1];
};
const as = (session) => (u, init = {}) => fetch(base + u, { ...init, headers: { ...(init.headers || {}), ...bearer(session) } });

// one "event: x / data: {...}" block per event; comment lines (the ping) are not events
const frames = async (res, onEvent, onText = () => {}) => {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of res.body) {
    const t = dec.decode(chunk, { stream: true }); onText(t); buf += t;
    for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) { const b = buf.slice(0, i), ev = /^event: (.*)$/m.exec(b), d = /^data: (.*)$/m.exec(b); if (ev && d) onEvent(ev[1], d[1]); }
  }
};
/** the raw stream of one person */
async function listen(path, session) {
  const ac = new AbortController(), res = await fetch(base + path, { headers: bearer(session), signal: ac.signal });
  const L = { status: res.status, type: res.headers.get('content-type'), events: [], raw: '', ended: false, close: () => ac.abort(), of: (t) => L.events.filter(e => e.type === t).map(e => e.data) };
  if (res.status !== 200) { L.body = await res.json().catch(() => null); return L; }
  frames(res, (type, data) => L.events.push({ type, data: JSON.parse(data) }), (t) => { L.raw += t; }).catch(() => {}).then(() => { L.ended = true; });
  return L;
}
/** EventSource as the browser gives it (onopen, onerror, addEventListener, close, reconnect after a drop, no reconnect after an HTTP refusal), for one session */
const eventSourceOf = (session, stats = { opens: 0 }) => class {
  constructor(url) { this.readyState = 0; this.on = {}; this.ac = new AbortController(); this.run(url); }
  addEventListener(t, f) { (this.on[t] ||= []).push(f); }
  close() { this.readyState = 2; this.ac.abort(); }
  async run(url) {
    while (this.readyState !== 2) {
      try {
        const res = await fetch(base + url, { headers: bearer(session), signal: this.ac.signal });
        if (res.status !== 200) { this.readyState = 2; if (this.onerror) this.onerror({}); return; }
        this.readyState = 1; stats.opens++; if (this.onopen) this.onopen({});
        await frames(res, (type, data) => (this.on[type] || []).forEach(f => f({ data })));
      } catch { /* dropped */ }
      if (this.readyState === 2) return;
      this.readyState = 0; if (this.onerror) this.onerror({});
      await sleep(30);
    }
  }
};

try {
  const ana = await signIn('ana@example.com'), ed = await signIn('ed@example.com'), vi = await signIn('vi@example.com'), bo = await signIn('bo@example.com');
  const A = (await call('POST', '/api/orgs', { name: 'Org A' }, ana)).body.id;
  const B = (await call('POST', '/api/orgs', { name: 'Org B' }, bo)).body.id;
  for (const [email, role, who] of [['ed@example.com', 'editor', ed], ['vi@example.com', 'viewer', vi]]) {
    const inv = await call('POST', `/api/orgs/${A}/invites`, { email, role }, ana);
    await call('POST', '/api/invites/accept', { token: inv.body.token }, who);
  }
  const idOf = async (s) => (await call('GET', '/api/auth/me', null, s)).body.user.id;
  const anaId = await idOf(ana), edId = await idOf(ed);
  const S = `/api/orgs/${A}/stream`;

  console.log('COL-001 the stream is a route like the others: sign-in, membership, the route list');
  {
    const none = await listen(S + '?project=RIV-1', null), stranger = await listen(S + '?project=RIV-1', bo);
    eq([none.status, none.body && none.body.error], [401, 'Sign in first.'], 'signed out: 401');
    eq([stranger.status, stranger.body && stranger.body.error], [404, 'Not found.'], 'a member of another organisation gets 404, as for a record: the organisation stays hidden');
    eq((await call('POST', S, {}, ana)).status, 405, 'the stream is read only');
    ok(ROUTES.some(r => r.method === 'GET' && r.path === '/api/orgs/:org/stream' && r.auth === 'session'), 'the route is in ROUTES (the OpenAPI listing)');
  }

  console.log('COL-001 push: presence, a saved revision, comments and audit rows reach the other editor without polling');
  const a = await listen(S + '?project=RIV-1', ana);
  {
    eq([a.status, /^text\/event-stream/.test(a.type)], [200, true], 'a member opens the stream: text/event-stream');
    ok(await until(() => a.of('hello')[0]), 'the stream starts with hello');
    eq([a.of('hello')[0].userId, a.of('hello')[0].project, /^retry: \d+/.test(a.raw)], [anaId, 'RIV-1', true], 'hello says who is listening and to which schedule; the reconnect delay is set');
    ok(await until(() => a.of('presence').some(p => p.present.length === 1)), 'opening the stream is being present: no heartbeat needed');
  }
  const e = await listen(S + '?project=RIV-1', ed), v = await listen(S + '?project=OTHER', vi), b = await listen(`/api/orgs/${B}/stream?project=RIV-1`, bo);
  {
    const both = await until(() => a.of('presence').find(p => p.present.length === 2));
    eq(both && both.present.map(x => x.name).sort(), ['ana', 'ed'], 'a colleague opens the same schedule: the first editor is told at once');
    await call('POST', `/api/orgs/${A}/presence`, { project: 'RIV-1', focus: 'activity:A3' }, ed);
    ok(await until(() => a.of('presence').some(p => p.present.some(x => x.name === 'ed' && x.focus === 'activity:A3'))), 'and where the colleague is working (the heartbeat sets the focus)');
    const before = a.of('presence').length;
    await call('POST', `/api/orgs/${A}/presence`, { project: 'RIV-1', focus: 'activity:A3' }, ed); await quiet();
    eq(a.of('presence').length, before, 'a heartbeat that changes nothing sends nothing');

    // the editor's own save path (projects/remoteStorage.js), not a hand-made request
    const s = await openRemoteStorage({ org: A, fetchImpl: as(ed) }), t0 = Date.now();
    s.setItem('airl.projects.v1.p.7', 'the schedule payload'); await s.flush();
    const rec = await until(() => a.of('record').find(r => r.kind === 'version' && r.id === '7'));
    const stored = (await call('GET', `/api/orgs/${A}/records/version/7`, null, ana)).body;
    ok(rec && Date.now() - t0 < 2000, 'a colleague saves the version: the event arrives as it happens (' + (Date.now() - t0) + ' ms, the old poll was every 20 s)');
    eq([rec.updatedAt, rec.updatedBy, rec.by], [stored.updatedAt, edId, 'ed'], 'it carries the new revision and who saved');
    ok(!('data' in rec) && !a.raw.includes('the schedule payload'), 'never the schedule itself: the data stays behind the GET, which checks membership and role');
    ok(savedByOther(rec, '7', anaId) && !savedByOther(rec, '7', edId) && !savedByOther(rec, '8', anaId), 'the Team panel shows the notice for someone else\'s save of the open version, not for your own or for another version');
    ok(await until(() => v.of('record').some(r => r.id === '7')), 'saved revisions go to every listener of the organisation, whatever schedule they have open');

    await call('POST', `/api/orgs/${A}/comments`, { project: 'RIV-1', target: 'activity:A3', body: 'Crane is late' }, vi);
    const cm = await until(() => a.of('comment')[0]);
    eq([cm && cm.project, cm && cm.target, cm && cm.id > 0], ['RIV-1', 'activity:A3', true], 'a comment on the schedule: its listeners are told which target to reload');
    await call('DELETE', `/api/orgs/${A}/comments/${cm.id}`, null, vi);
    ok(await until(() => a.of('comment').some(c => c.removed && c.id === cm.id)), 'and when it is deleted');
    await call('POST', `/api/orgs/${A}/audit`, { action: 'edit', project: 'RIV-1', subject: 'A3' }, ed);
    ok(await until(() => a.of('audit').some(x => x.added === 1)), 'the audit trail is live: appended rows are announced');
    await call('DELETE', `/api/orgs/${A}/records/version/7`, null, ed);
    ok(await until(() => a.of('record').some(r => r.id === '7' && r.deleted)), 'a deleted record is announced as deleted');
    await quiet();
    eq([v.of('comment').length, v.of('presence').every(p => p.project === 'OTHER')], [0, true], 'presence and comments go to the listeners of that schedule only');
  }

  console.log('COL-001 tenant isolation: nothing of an organisation reaches a listener of another one');
  {
    await quiet();
    eq(b.events.map(x => x.type).filter(t => t !== 'hello'), ['presence'], 'the other organisation heard only its own presence, with the same schedule name open');
    eq(b.of('presence')[0].present.map(x => x.name), ['bo'], 'and that presence lists only its own member');
    const nA = a.events.length;
    await call('PUT', `/api/orgs/${B}/records/session/all`, { data: 'secret of B' }, bo);
    await call('POST', `/api/orgs/${B}/comments`, { project: 'RIV-1', body: 'B only' }, bo);
    await call('POST', `/api/orgs/${B}/audit`, { action: 'edit', project: 'RIV-1' }, bo);
    ok(await until(() => b.of('record').length === 1 && b.of('comment').length === 1 && b.of('audit').length === 1), 'writes in organisation B reach B');
    await quiet();
    eq([a.events.length, e.raw.includes('secret'), a.raw.includes('B only')], [nA, false, false], 'and no listener of organisation A hears any of it');
  }

  console.log('COL-001 presence follows the connection');
  {
    await call('POST', `/api/orgs/${A}/presence`, { project: 'RIV-1', focus: 'schedule' }, vi); // vi: a heartbeat only, no stream on RIV-1
    skew += 60000;
    eq((await call('GET', `/api/orgs/${A}/presence?project=RIV-1`, null, ana)).body.present.map(x => x.name).sort(), ['ana', 'ed'], 'after a minute without heartbeats: the open streams are still present, the heartbeat-only visitor has expired');
    const before = a.of('presence').length;
    e.close();
    const left = await until(() => a.of('presence').length > before && a.of('presence').at(-1));
    eq(left && left.present.map(x => x.name), ['ana'], 'the colleague closes the tab: gone from the list at once, not after a timeout');
  }

  console.log('COL-001 the stream stops for someone who signed out or left the organisation');
  {
    ok(await until(() => / ping/.test(v.raw)), 'the server pings each open stream');
    await call('POST', '/api/auth/signout', {}, vi);
    ok(await until(() => v.ended), 'signed out: the stream is closed by the next ping, with no event in between');
    const e2 = await listen(S + '?project=RIV-1', ed);
    ok(await until(() => e2.of('hello')[0]), 'the editor listens again');
    const members = (await call('GET', `/api/orgs/${A}/members`, null, ana)).body, list = Array.isArray(members) ? members : members.members;
    await db.run('DELETE FROM members WHERE account_id = ? AND user_id = ?', A, list.find(m => m.email === 'ed@example.com').id ?? edId);
    const seen = e2.events.length;
    await call('PUT', `/api/orgs/${A}/records/version/9`, { data: 'after ed left' }, ana);
    ok(await until(() => a.of('record').some(r => r.id === '9')) && await until(() => e2.ended), 'removed from the organisation: the next event is not sent and the stream is closed');
    eq([e2.events.length, e2.raw.includes('"id":"9"')], [seen, false], 'nothing was written to it after the removal');
    ok(await until(() => a.of('presence').at(-1).present.length === 1), 'and the remaining editor sees them leave');
    const many = []; for (let i = 0; i < 6; i++) many.push(await listen(S, ana));
    eq([many.filter(x => x.status === 200).length, many.at(-1).status, many.at(-1).body && /close a tab/.test(many.at(-1).body.error)], [5, 429, true], 'one person holds at most six streams per organisation; the seventh is refused in words');
    many.forEach(x => x.close());
  }
  a.close(); b.close();

  console.log('COL-001 the window: push when the stream opens, polling as the fallback');
  {
    const cl = (who) => collabClient(orgRequest(as(who)), A);
    eq(cl(ana).streamUrl('RIV 1'), `/api/orgs/${A}/stream?project=RIV+1`, 'the client names the stream of the open schedule');
    // push: the poll runs once (the first read) and never again while the stream is open
    let polls = 0; const got = [], modes = [];
    const ch = liveChannel({ url: cl(ana).streamUrl('RIV-1'), poll: () => { polls++; }, pollMs: 25, on: (t, d) => got.push([t, d]), onMode: (m) => modes.push(m), EventSourceImpl: eventSourceOf(ana) });
    ok(await until(() => ch.mode() === 'push'), 'the stream opens: the channel is in push mode');
    const p0 = polls; await sleep(150);
    eq([p0 >= 1, polls - p0, modes.at(-1)], [true, 0, 'push'], 'it read once at the start and does not poll while the stream is open');
    const bo2 = await signIn('ed2@example.com'), inv = await call('POST', `/api/orgs/${A}/invites`, { email: 'ed2@example.com', role: 'editor' }, ana);
    await call('POST', '/api/invites/accept', { token: inv.body.token }, bo2);
    const s2 = await openRemoteStorage({ org: A, fetchImpl: as(bo2) }), me = (await until(() => got.find(g => g[0] === 'hello')))[1].userId;
    s2.setItem('airl.projects.v1.p.9', 'ed2 saved'); await s2.flush();
    const hit = await until(() => got.find(g => g[0] === 'record' && savedByOther(g[1], '9', me)));
    eq([!!hit, hit && hit[1].by, polls - p0], [true, 'ed2', 0], 'a colleague\'s save of the open version reaches the window as an event naming them, with no poll');
    ok(got.every(g => LIVE_EVENTS.includes(g[0])), 'only the listed event types are handed on');
    // a dropped connection: polling takes over until the browser has reconnected
    srv.closeAllConnections();
    ok(await until(() => modes.includes('poll') && modes.lastIndexOf('poll') > modes.indexOf('push')), 'the connection drops: polling takes over');
    const p1 = polls;
    ok(await until(() => ch.mode() === 'push') && await until(() => polls > p1), 'the stream is back: push again, after one read of what was missed');
    ch.close(); const p2 = polls; await sleep(80);
    eq(polls, p2, 'closing the panel stops both');
    // fallbacks: no EventSource in the browser; a server that refuses the stream (an older server answers 404)
    let n1 = 0; const c1 = liveChannel({ url: cl(ana).streamUrl('RIV-1'), poll: () => { n1++; }, pollMs: 20, on: () => {}, EventSourceImpl: undefined });
    let n2 = 0; const c2 = liveChannel({ url: '/api/orgs/' + A + '/no-such-stream', poll: () => { n2++; }, pollMs: 20, on: () => {}, EventSourceImpl: eventSourceOf(ana) });
    let n3 = 0; const c3 = liveChannel({ url: cl(ana).streamUrl('RIV-1'), poll: () => { n3++; }, pollMs: 20, on: () => {}, EventSourceImpl: class { constructor() { throw new Error('blocked'); } } });
    await sleep(160);
    ok(n1 >= 4 && c1.mode() === 'poll', 'a browser without EventSource keeps polling (' + n1 + ' reads)');
    ok(n2 >= 4 && c2.mode() === 'poll', 'a server without the stream route: polling goes on (' + n2 + ' reads)');
    ok(n3 >= 4 && c3.mode() === 'poll', 'an EventSource that cannot be created: polling goes on');
    c1.close(); c2.close(); c3.close();
  }

  console.log('COL-001 the Team panel is wired to the channel');
  {
    const team = readFileSync(new URL('../src/workspace/windows/F74Team.tsx', import.meta.url), 'utf8');
    ok(/liveChannel\(\{ url: client\.streamUrl\(schedule\), poll, pollMs: POLL_MS/.test(team), 'F74 Team opens the channel on the schedule\'s stream, with its old poll as the fallback');
    ok(/type === 'presence'\) setPresent\(d\.present\)/.test(team) && /savedByOther\(d, active\.cutoff\.id, me\)/.test(team) && /type === 'comment'\) \(cur\.current as any\)\.loadComments\(\)/.test(team), 'presence, the saved-again notice and comments come from the events');
    ok(!/setInterval/.test(team) && /data-testid="f74-live"/.test(team), 'the panel has no timer of its own and says whether it is live');
    ok(['changed_by', 'live_on', 'live_off'].every(k => pl3c.en['ws.pl3c.' + k] && pl3c.id['ws.pl3c.' + k]), 'the new sentences exist in English and Indonesian');
  }
} catch (err) { console.error(err); fails++; }

srv.closeAllConnections(); srv.close();
console.log(fails ? `\n${fails} of ${n} checks FAILED` : `\npl4-io server: ${n} checks passed`);
process.exit(fails ? 1 : 0);
