// COM-010 Solver challenge (F178): the leaderboard service. An entry is the activity order a priority.rule produced on one of the
// challenge instances (app/src/community/challenge.js CHALLENGES) and the finish the poster claims. The server replays the order through
// plain airl, refuses an order that does not schedule (400) or a claim that differs from the replay (422), and ranks the board by
// replaying every stored order again, so the ranking is the same on every read and on every machine. It never runs extension code.
// Signed-in people post (30 an hour, one entry per identical order and person); anyone signed in reads. The author shown is the profile
// name, never the e-mail address.
//
//   GET  /api/challenge                     -> { challenges: [{ id, label, activities, refOptimal, refCPM, baseline, entries }] }
//   GET  /api/challenge/:id/board           -> { challenge, rows: [{ rank, id, label, ruleRef, makespan, at, author }], hash }
//   POST /api/challenge/:id/entries         { label, ruleRef?, order, makespan } -> { entry, rank, hash }
import { randomUUID } from 'node:crypto';
import { HttpError } from './auth.mjs';
import { CHALLENGES, challengeInfo, replay, rankBoard, orderHash } from '../app/src/community/challenge.js';

const RATE = [30, 3600e3], BOARD_MAX = 500;
const REF = /^x:[a-z0-9.-]{1,120}\/[\w.-]{1,60}@[\w.+-]{1,40}#[0-9a-f]{8}$/;

export function createChallenge({ db, now = () => Date.now() }) {
  const info = new Map();
  const infoOf = (id) => { if (!info.has(id)) { const i = challengeInfo(id); if (!i) throw new HttpError(404, 'Not found.'); info.set(id, i); } return info.get(id); };
  const signedIn = (user) => { if (!user) throw new HttpError(401, 'Sign in first.'); };
  // every stored order is replayed (the makespan column is never trusted); replay is pure, so it is memoized by challenge + order hash
  // shortcut: the memo is unbounded per process (one small object per stored entry), bound it when boards reach ~1e5 entries
  const memo = new Map();
  const replayed = (id, order) => { const k = id + '|' + orderHash(order); let r = memo.get(k); if (!r) memo.set(k, r = replay(id, order)); return r; };
  const entries = async (id) => (await db.all(
    'SELECT e.id, e.label, e.rule_ref, e.order_json, e.created_at, u.name FROM challenge_entries e LEFT JOIN users u ON u.id = e.user_id WHERE e.challenge = ?', id))
    .map(r => ({ id: r.id, label: r.label, ruleRef: r.rule_ref || '', order: JSON.parse(r.order_json), at: r.created_at, author: r.name || '' }));
  const board = async (id) => { const b = rankBoard(id, await entries(id), replayed); return { ...b, rows: b.rows.slice(0, BOARD_MAX) }; };
  return {
    async list(user) {
      signedIn(user);
      const counts = new Map((await db.all('SELECT challenge, COUNT(*) AS n FROM challenge_entries GROUP BY challenge')).map(r => [r.challenge, Number(r.n)]));
      return { challenges: CHALLENGES.map(c => ({ ...infoOf(c.id), entries: counts.get(c.id) || 0 })) };
    },
    async board(user, id) {
      signedIn(user); const challenge = infoOf(id);
      const b = await board(id);
      return { challenge, rows: b.rows, hash: b.hash };
    },
    async submit(user, id, body = {}) {
      signedIn(user); infoOf(id);
      const label = typeof body.label === 'string' ? body.label.trim() : '';
      if (!label || label.length > 80) throw new HttpError(400, 'Give the entry a name of at most 80 characters.');
      const ref = body.ruleRef == null || body.ruleRef === '' ? '' : String(body.ruleRef);
      if (ref && !REF.test(ref)) throw new HttpError(400, 'ruleRef must look like x:<key>/<rule>@<version>#<hash>.');
      if (!Number.isInteger(body.makespan)) throw new HttpError(400, 'makespan must be the finish you got, in whole working days.');
      const r = replay(id, Array.isArray(body.order) ? body.order.map(String) : null);
      if (!r.ok) throw new HttpError(400, r.error);
      if (r.makespan !== body.makespan) throw new HttpError(422, 'The order replays to ' + r.makespan + ' days, not ' + body.makespan + '.', { code: 'MISMATCH', makespan: r.makespan });
      const at = new Date(now()).toISOString(), since = new Date(now() - RATE[1]).toISOString();
      const n = Number((await db.get('SELECT COUNT(*) AS n FROM challenge_entries WHERE user_id = ? AND created_at > ?', user.id, since)).n);
      if (n >= RATE[0]) throw new HttpError(429, 'You can post ' + RATE[0] + ' entries an hour.');
      const order = body.order.map(String), hash = orderHash(order);
      if (await db.get('SELECT 1 FROM challenge_entries WHERE challenge = ? AND user_id = ? AND order_hash = ?', id, user.id, hash)) throw new HttpError(409, 'You posted this order already.');
      const entryId = randomUUID();
      await db.run('INSERT INTO challenge_entries (id, challenge, user_id, label, rule_ref, order_json, order_hash, makespan, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        entryId, id, user.id, label, ref || null, JSON.stringify(order), hash, r.makespan, at);
      const b = await board(id), row = b.rows.find(x => x.id === entryId);
      return { entry: row || { id: entryId, makespan: r.makespan }, rank: row ? row.rank : null, hash: b.hash };
    },
  };
}

export function challengeRoutes(c) {
  const re = (s) => new RegExp('^\\/api\\/challenge' + s + '$');
  return [
    ['GET', re(''), ({ user }) => c.list(user), true],
    ['GET', re('\\/([a-z0-9]{1,20})\\/board'), ({ user, m }) => c.board(user, m[1]), true],
    ['POST', re('\\/([a-z0-9]{1,20})\\/entries'), ({ user, m, body }) => c.submit(user, m[1], body), true],
  ];
}
