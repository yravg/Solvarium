// Unit & hosted API integration tests for Warp #3 Simple Workbench Live Collab (Item 188).
// Usage: node scripts/test-simple-collab.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openTestDb } from '../../server/db/index.mjs';
import { createApp } from '../../server/index.mjs';
import { memoryMailer } from '../../server/auth.mjs';
import { collabClient, orgRequest, savedByOther, targetOf, threads } from '../src/workspace/logic/collab.js';
import {
  buildInboxItems,
  buildMentionToken,
  clashTargetId,
  decisionsRecordId,
  extractMentionHandles,
  filterMentionCandidates,
  inboxRecordId,
  inboxStats,
  insertMention,
  loadLocalAcks,
  loadLocalComments,
  loadLocalDecisions,
  memberHandle,
  mergeAcks,
  mergeDecisions,
  safeRecordSlug,
  saveLocalAcks,
  saveLocalComments,
  saveLocalDecisions,
} from '../src/views/simple/simpleCollabStore.ts';

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log('  PASS', name);
};

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

console.log('1. Pure TypeScript store & mention helpers');

check('slug and target helpers sanitize IDs cleanly', () => {
  assert.equal(safeRecordSlug('FPSO / Phase 2 #1'), 'FPSO_Phase_2_1');
  assert.equal(inboxRecordId('RIV-1'), 'simple.inbox.RIV-1');
  assert.equal(decisionsRecordId('RIV-1'), 'simple.coord.RIV-1');
  assert.equal(clashTargetId('Zone 1', 'A10', 'B20'), 'thread:clash-Zone_1-A10-B20');
});

check('persistent inbox acks round-trip and merge latest timestamp wins', () => {
  const st = memStorage();
  const initial = {
    'alert:1': { id: 'alert:1', status: 'reviewed', at: '2026-12-28T08:00:00.000Z', by: 'ana' },
  };
  assert.equal(saveLocalAcks('PRJ-1', initial, st), true);
  assert.deepEqual(loadLocalAcks('PRJ-1', st), initial);

  const merged = mergeAcks(initial, {
    'alert:1': { id: 'alert:1', status: 'approved', at: '2026-12-28T09:00:00.000Z', by: 'elena' },
    'check:2': { id: 'check:2', status: 'reviewed', at: '2026-12-28T07:30:00.000Z', by: 'elena' },
  });
  assert.equal(merged['alert:1'].status, 'approved');
  assert.equal(merged['check:2'].status, 'reviewed');
});

check('persistent coordination decisions round-trip, deduplicate, and sort newest first', () => {
  const st = memStorage();
  const d1 = {
    id: 'dec-1',
    projectKey: 'ROAD-1',
    projectName: 'Road',
    savedAt: '2026-12-28T08:00:00.000Z',
    savedBy: 'ana',
    start: '2026-01-01',
    hold: true,
    ends: ['2026-06-01', '2026-06-05', '2026-06-05'],
    beforeCount: 12,
    afterCount: 1,
    linksCount: 5,
    changesCount: 2,
    exceptionsCount: 0,
    summary: 'Protected dates',
    changes: [],
    links: [],
    conflicts: [],
  };
  const d2 = { ...d1, id: 'dec-2', savedAt: '2026-12-28T10:00:00.000Z', afterCount: 0, note: 'Approved by site lead' };
  saveLocalDecisions('ROAD-1', [d1], st);
  assert.equal(loadLocalDecisions('ROAD-1', st).length, 1);

  const merged = mergeDecisions([d1], [d2, { ...d1, savedAt: '2026-12-28T08:30:00.000Z', note: 'Updated' }]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'dec-2');
  assert.equal(merged[1].note, 'Updated');
});

check('local comments persistence and @mention token helpers work accurately', () => {
  const st = memStorage();
  saveLocalComments('ROAD-1', [
    { id: 1, project: 'ROAD-1', target: 'schedule', parentId: null, author: 'local', body: 'Check @elena on Zone 1', mentions: ['elena'], at: '2026-12-28T09:00:00.000Z', localOnly: true },
  ], st);
  assert.equal(loadLocalComments('ROAD-1', st).length, 1);
  assert.deepEqual(extractMentionHandles('Hi @Ana, please loop in @elena@acme.com.'), ['ana', 'elena@acme.com']);

  const members = [
    { id: 1, email: 'ana@acme.com', name: 'Ana Silva', active: true },
    { id: 2, email: 'elena@acme.com', name: 'Elena Chen', active: true },
    { id: 3, email: 'inactive@acme.com', name: 'Gone', active: false },
  ];
  assert.equal(memberHandle(members[1]), 'elena');
  assert.equal(filterMentionCandidates(members, 'el').length, 1);
  assert.equal(filterMentionCandidates(members, '').length, 2);

  const tok = buildMentionToken('Please check @el', 16);
  assert.deepEqual(tok, { start: 13, query: 'el' });
  const inserted = insertMention('Please check @el', 16, 'elena');
  assert.equal(inserted.nextText, 'Please check @elena ');
  assert.equal(inserted.nextCursor, 20);
});

check('buildInboxItems and inboxStats surface mentions, alerts, reviews, proposals, and checks', () => {
  const project = {
    name: 'FPSO',
    ext: {
      F76: { alerts: [{ id: 'al-1', title: 'Crane delay', status: 'open' }, { id: 'al-2', title: 'Closed item', status: 'closed' }] },
      F200: {
        items: [{
          id: 'doc-1',
          title: 'Monthly Baseline Rev 2',
          due: '2026-12-30',
          cycles: [{ rev: 'A1', status: 'open', steps: [{ label: 'Planner sign-off', state: 'todo' }] }],
        }],
      },
    },
  };
  const health = [{ id: 'h-1', title: 'Open ends', status: 'warn', text: '3 tasks missing successors' }];
  const msgs = [{ id: 'm-1', title: 'Level crane crew', text: 'Resolves 2 overloads', status: 'pending', proposal: { applyPlan: { kind: 'level' } } }];
  const feed = [
    { kind: 'comment', id: 11, at: '2026-12-28T09:10:00Z', who: 'Elena', text: '@ana please check clash M030', target: 'thread:clash-Z1-M030-S1E', mentionsYou: true },
    { kind: 'comment', id: 12, at: '2026-12-28T09:05:00Z', who: 'Bob', text: 'Uploaded civil CSV', target: 'schedule', mentionsYou: false },
    { kind: 'audit', id: 13, at: '2026-12-28T09:00:00Z', who: 'Elena', text: 'save version 7' },
  ];

  const items = buildInboxItems({ project, health, msgs, feed });
  assert.equal(items[0].kind, 'Mention');
  assert.equal(items[0].mentionsYou, true);
  assert.equal(items[0].to, 'coord');
  assert.equal(items[0].target, 'thread:clash-Z1-M030-S1E');

  const s0 = inboxStats(items, {});
  assert.equal(s0.mentionCount, 1);
  assert.equal(s0.approvalCount, 2);
  assert.equal(s0.alertCount, 2);
  assert.equal(s0.openCount, 7);

  const s1 = inboxStats(items, {
    'feed:comment:11': { id: 'feed:comment:11', status: 'reviewed', at: '2026-12-28T10:00:00Z' },
    'proposal:m-1': { id: 'proposal:m-1', status: 'approved', at: '2026-12-28T10:01:00Z' },
  });
  assert.equal(s1.openCount, 5);
  assert.equal(s1.reviewedCount, 2);
  assert.equal(s1.mentionCount, 0);
  assert.equal(s1.approvalCount, 1);
});

console.log('2. Hosted API contract (optional=1 org records, comments, @mentions in feed, presence, savedByOther)');
const mailer = memoryMailer();
const db = await openTestDb();
const srv = createServer(createApp({ db, mailer }));
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;

const call = async (method, path, body, session) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(session ? { authorization: 'Bearer ' + session } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie') || '' };
};
const signIn = async (email) => {
  await call('POST', '/api/auth/link', { email });
  const m = [...mailer.outbox].reverse().find((x) => x.to === email);
  const token = /signin=([\w-]+)/.exec(m.text)[1];
  const resp = await call('POST', '/api/auth/signin', { token, name: email.split('@')[0] });
  return (/sm_session=([^;]+)/.exec(resp.cookie) || [])[1];
};
const as = (session) => (u, init = {}) =>
  fetch(base + u, { ...init, headers: { ...(init.headers || {}), ...(session ? { authorization: 'Bearer ' + session } : {}) } });

try {
  const ana = await signIn('ana@example.com');
  const elena = await signIn('elena@example.com');
  const orgId = (await call('POST', '/api/orgs', { name: 'Warp3 Team' }, ana)).body.id;
  const inv = await call('POST', `/api/orgs/${orgId}/invites`, { email: 'elena@example.com', role: 'editor' }, ana);
  await call('POST', '/api/invites/accept', { token: inv.body.token }, elena);

  const reqAna = orgRequest(as(ana));
  const reqElena = orgRequest(as(elena));
  const clAna = collabClient(reqAna, orgId);
  const clElena = collabClient(reqElena, orgId);

  const recId = inboxRecordId('ROAD-1');
  const emptyRead = await reqAna('GET', `/api/orgs/${orgId}/records/setting/${encodeURIComponent(recId)}?optional=1`);
  assert.equal(emptyRead.status, 200);
  assert.equal(emptyRead.body.missing, true);
  passed++;
  console.log('  PASS optional=1 setting read returns 200 missing:true (zero 404 console noise)');

  const ackPayload = { acks: { 'alert:1': { id: 'alert:1', status: 'approved', at: '2026-12-28T11:00:00Z', by: 'ana' } } };
  const putAck = await reqAna('PUT', `/api/orgs/${orgId}/records/setting/${encodeURIComponent(recId)}`, { project: 'ROAD-1', data: ackPayload });
  assert.equal(putAck.status, 200);
  const getAck = await reqElena('GET', `/api/orgs/${orgId}/records/setting/${encodeURIComponent(recId)}?optional=1`);
  assert.equal(getAck.status, 200);
  assert.equal(getAck.body.data.acks['alert:1'].status, 'approved');
  passed++;
  console.log('  PASS persisted inbox acks sync across org members via records/setting');

  const decId = decisionsRecordId('ROAD-1');
  const putDec = await reqAna('PUT', `/api/orgs/${orgId}/records/setting/${encodeURIComponent(decId)}`, {
    project: 'ROAD-1',
    data: { decisions: [{ id: 'dec-9', ends: ['2026-06-01', '2026-06-05', '2026-06-05'], afterCount: 0 }] },
  });
  assert.equal(putDec.status, 200);
  const getDec = await reqElena('GET', `/api/orgs/${orgId}/records/setting/${encodeURIComponent(decId)}?optional=1`);
  assert.equal(getDec.body.data.decisions[0].id, 'dec-9');
  passed++;
  console.log('  PASS persisted coordination decisions sync via records/setting');

  const clashTarget = clashTargetId('Zone1', 'M030', 'S1E');
  const posted = await clElena.post({ project: 'ROAD-1', target: clashTarget, body: 'Hold civil start 2d @ana please verify' });
  assert.equal(posted.ok, true);
  assert.equal(posted.comment.mentions.length, 1);
  const reply = await clAna.post({ project: 'ROAD-1', target: clashTarget, body: 'Verified, proceeding with FS link', parentId: posted.comment.id });
  assert.equal(reply.ok, true);
  const list = await clAna.comments('ROAD-1', clashTarget);
  assert.equal(threads(list.rows).length, 1);
  assert.equal(threads(list.rows)[0].replies.length, 1);
  passed++;
  console.log('  PASS threaded clash comments & @mentions round-trip via /comments');

  const feedRes = await reqAna('GET', `/api/orgs/${orgId}/feed?project=ROAD-1&limit=20`);
  assert.equal(feedRes.status, 200);
  const mentionRow = feedRes.body.items.find((x) => x.kind === 'comment' && x.id === posted.comment.id);
  assert.ok(mentionRow && mentionRow.mentionsYou === true);
  passed++;
  console.log('  PASS /feed flags mentionsYou=true for tagged collaborator');

  const b1 = await clElena.beat('ROAD-1', clashTarget);
  const b2 = await clAna.beat('ROAD-1', targetOf('activity', 'M030'));
  assert.equal(b1.ok, true);
  assert.equal(b2.present.length, 2);
  assert.equal(savedByOther({ kind: 'version', id: '42', updatedBy: 2, deleted: false }, '42', 1), true);
  assert.equal(savedByOther({ kind: 'version', id: '42', updatedBy: 1, deleted: false }, '42', 1), false);
  passed++;
  console.log('  PASS presence heartbeat and savedByOther detection verified');
} finally {
  srv.close();
  await db.close();
}

console.log(`ALL PASS (${passed} checks)`);
