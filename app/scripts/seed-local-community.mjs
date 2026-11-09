import { DatabaseSync } from 'node:sqlite';
import { seedPosts, seedComments } from '../src/community/seed.js';
import { chOut, textHtml } from '../src/community/client.js';

const db = new DatabaseSync('E:/devSchedule/Solvarium/app/api.local.db');

const count = db.prepare('SELECT count(*) as n FROM community_posts').get().n;
console.log('Current community_posts count:', count);

if (count === 0) {
  // Ensure community_apps row exists
  const appRow = db.prepare("SELECT * FROM community_apps WHERE app = 'solvarium'").get();
  if (!appRow) {
    db.prepare("INSERT INTO community_apps (app, account_id) VALUES ('solvarium', 1)").run();
  }

  // Ensure author users exist
  const posts = seedPosts(Date.now());
  const comments = seedComments(Date.now());
  const usersMap = new Map();
  for (const p of posts) usersMap.set(p.author.id, p.author);
  for (const c of comments) usersMap.set(c.author.id, c.author);

  for (const [id, u] of usersMap) {
    const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    if (!existing) {
      db.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, 'dummy', ?)").run(
        id,
        `${id}@acme.test`,
        u.name,
        new Date().toISOString()
      );
    }
  }

  const idMap = {};
  const insertPost = db.prepare(`
    INSERT INTO community_posts (
      app, org_id, channel, type, title, body, status, author_id, author,
      company, card, repro, listing, attachment, created_at, updated_at
    ) VALUES (
      'solvarium', NULL, ?, ?, ?, ?, ?, ?, ?,
      NULL, ?, ?, ?, ?, ?, ?
    )
  `);

  const ST_OUT = {
    under_review: 'Under review',
    planned: 'Planned',
    in_progress: 'In progress',
    ready_to_test: 'Ready to test',
    completed: 'Completed',
    closed: 'Closed'
  };

  for (const p of posts) {
    const status = p.status ? (ST_OUT[p.status] || p.status) : '';
    const bodyHtml = textHtml(p.body);
    const repro = p.repro ? JSON.stringify(p.repro) : null;
    const attachment = p.attachment ? JSON.stringify(p.attachment) : null;
    const res = insertPost.run(
      chOut(p.channel),
      p.type,
      p.title,
      bodyHtml,
      status,
      p.author.id,
      p.author.name,
      p.card || null,
      repro,
      p.listing || null,
      attachment,
      p.createdAt,
      p.activityAt || p.createdAt
    );
    idMap[p.id] = Number(res.lastInsertRowid);
  }

  const insertComment = db.prepare(`
    INSERT INTO community_comments (
      post_id, parent_id, user_id, author, body, mentions, system, staff, hidden, created_at
    ) VALUES (
      ?, NULL, ?, ?, ?, '[]', 0, ?, 0, ?
    )
  `);

  for (const c of comments) {
    const serverPostId = idMap[c.postId];
    if (serverPostId) {
      insertComment.run(
        serverPostId,
        c.author.id,
        c.author.name,
        textHtml(c.body),
        c.staff ? 1 : 0,
        c.createdAt
      );
    }
  }

  // Update reply counts
  for (const [seedId, serverId] of Object.entries(idMap)) {
    const replyCount = db.prepare('SELECT count(*) as n FROM community_comments WHERE post_id = ?').get(serverId).n;
    db.prepare('UPDATE community_posts SET replies = ? WHERE id = ?').run(replyCount, serverId);
  }

  console.log('Seeded', Object.keys(idMap).length, 'posts and', comments.length, 'comments into api.local.db!');
} else {
  console.log('Already has', count, 'posts.');
}
