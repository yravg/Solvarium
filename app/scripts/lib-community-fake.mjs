// A fake of the /api/community contract (src/community/client.js header) on the seeded community, for test:community-model (fetch) and the
// Playwright walk scripts/test-community-ui.mjs (page.route). It holds the state in memory and answers like the server would: staff-only
// channels refuse a member (403), only the poster marks an answer, moderation needs an admin. Not the server: that is server/community.mjs.
import { seedPosts, seedComments, SEED_ME, SEED_REPORTS } from '../src/community/seed.js';
import { filterPosts, tabCounts } from '../src/community/model.js';
import { CHANNEL_IDS, STAFF_ONLY } from '../src/community/channels.js';

export function fakeCommunity({ now = () => Date.now(), me = { ...SEED_ME, admin: true } } = {}) {
  const posts = seedPosts(now()), comments = seedComments(now()), follows = new Set(), reports = SEED_REPORTS.map(r => ({ postId: r.postId, reason: r.reason, by: r.by, at: new Date(now() - r.minutes * 60000).toISOString() }));
  let n = 100, tick = 0;
  const stamp = () => new Date(now() + (++tick) * 1000).toISOString(); // each write a second later, so a fixed test clock still orders them
  const json = (status, body) => ({ ok: status < 400, status, headers: { get: (k) => (/content-type/i.test(k) ? 'application/json' : null) }, json: async () => structuredClone(body) }); // a copy, like the wire
  const find = (id) => posts.find(p => p.id === id);
  function handle(method, path, body) {
    const [p, qs] = path.split('?'), q = new URLSearchParams(qs || ''), seg = p.replace(/^\/api\/community/, '').split('/').filter(Boolean);
    if (method === 'GET' && seg[0] === 'me') return json(200, { user: me });
    if (method === 'GET' && seg[0] === 'channels') return json(200, { channels: CHANNEL_IDS.map(id => ({ id, unread: id === 'cpm-qa' ? 3 : id === 'feature-requests' ? 1 : 0, following: follows.has('channel:' + id) })) });
    if (method === 'GET' && seg[0] === 'reports') return json(200, { reports });
    if (seg[0] === 'subscriptions' && method === 'PUT') {
      const k = String(body.target); if (body.on) follows.add(k); else follows.delete(k);
      const post = k.startsWith('post:') && find(k.slice(5)); if (post) { post.following = !!body.on; post.followers += body.on ? 1 : -1; }
      return json(200, { on: !!body.on, followers: post ? post.followers : null });
    }
    if (seg[0] !== 'posts') return json(404, { error: 'Not found.' });
    if (method === 'GET' && seg.length === 1) {
      const f = { ch: q.get('channel') || 'all', tab: q.get('status') || 'all', q: q.get('q') || '' };
      return json(200, { posts: filterPosts(posts, f), counts: tabCounts(posts, f) });
    }
    if (method === 'POST' && seg.length === 1) {
      if (STAFF_ONLY.has(body.channel) && !me.staff) return json(403, { error: 'Only the Solvarium team posts in this channel.' });
      if (!body.title || !body.body) return json(400, { error: 'A post needs a title and a text.' });
      const at = stamp();
      const post = { id: 'n' + (++n), channel: body.channel, type: body.type || 'question', title: body.title, body: body.body, status: null, author: { id: me.id, name: me.name }, participants: [], createdAt: at, activityAt: at, replies: 0, staffReplied: false, views: 0, same: 0, mineSame: false, followers: 1, following: true, answerId: null, locked: false, hidden: false, repro: body.repro || null, card: null, attachment: body.attachment || null, listing: body.listing || null, from: (body.context && body.context.from) || null, visibility: body.visibility || 'community', context: body.context || null };
      posts.push(post);
      return json(200, { post });
    }
    const post = find(seg[1]);
    if (!post || (post.hidden && !me.admin)) return json(404, { error: 'Not found.' });
    if (method === 'GET' && seg.length === 2) return json(200, { post, comments: comments.filter(c => c.postId === post.id) });
    if (method === 'POST' && seg[2] === 'comments') {
      if (post.locked) return json(409, { error: 'This thread is locked.' });
      const c = { id: 'c' + (++n), postId: post.id, parentId: body.parentId || null, author: { id: me.id, name: me.name, staff: !!me.staff }, body: body.body, createdAt: stamp(), helpful: 0, diff: null, staff: !!me.staff, repro: body.repro || null };
      comments.push(c); post.replies++; post.activityAt = c.createdAt;
      return json(200, { comment: c });
    }
    if (method === 'POST' && seg[2] === 'reactions') {
      if (body.kind === 'same') { const was = post.mineSame; post.mineSame = !!body.on; post.same += (post.mineSame ? 1 : 0) - (was ? 1 : 0); return json(200, { count: post.same, mine: post.mineSame }); }
      const c = comments.find(x => x.id === body.commentId); if (!c) return json(404, { error: 'Not found.' });
      const was = !!c.mineHelpful; c.mineHelpful = !!body.on; c.helpful += (c.mineHelpful ? 1 : 0) - (was ? 1 : 0); return json(200, { count: c.helpful, mine: c.mineHelpful });
    }
    if (method === 'POST' && seg[2] === 'answer') {
      if (post.author.id !== me.id) return json(403, { error: 'Only the poster marks an answer.' });
      post.answerId = body.commentId; return json(200, { post });
    }
    if (method === 'POST' && seg[2] === 'report') { reports.push({ postId: post.id, reason: body.reason, by: me.name, at: new Date(now()).toISOString() }); return json(200, { ok: true }); }
    if (method === 'POST' && seg[2] === 'moderate') {
      if (!me.admin) return json(403, { error: 'Moderators only.' });
      const a = body.action;
      if (a === 'hide' || a === 'unhide') post.hidden = a === 'hide';
      else if (a === 'lock' || a === 'unlock') post.locked = a === 'lock';
      else if (a === 'move' && CHANNEL_IDS.includes(body.channel)) post.channel = body.channel;
      else if (a === 'merge' && find(body.into)) { post.hidden = true; post.mergedInto = body.into; }
      else if (a === 'status') post.status = body.status || null;
      else return json(400, { error: 'Unknown action.' });
      return json(200, { post });
    }
    return json(404, { error: 'Not found.' });
  }
  return {
    posts, comments, reports, handle,
    fetch: async (url, init = {}) => handle(init.method || 'GET', String(url).replace(/^https?:\/\/[^/]+/, ''), init.body ? JSON.parse(init.body) : null),
  };
}
