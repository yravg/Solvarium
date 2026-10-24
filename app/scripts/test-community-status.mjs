// COM-005 (pure part): app/src/community/statusSync.js turns a board card state, its What's new entry and its switch into the
// community status, never reopens a Closed post, and builds one Release notes post per What's new release.
// The server side (POST /api/community/sync, release notes, Test It) is in test-server-community.mjs.
// Usage: node scripts/test-community-status.mjs
import { boardPhase, statusFor, nextStatus, entryFor, releaseNotePosts } from '../src/community/statusSync.js';
import { RELEASES, allEntries } from '../src/workspace/logic/whatsNew.js';

let fails = 0, n = 0;
const ok = (c, m) => { n++; console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

console.log('board states');
ok(['todo', 'To Do', 'backlog', 'open'].every(s => boardPhase(s) === 'planned'), 'todo / backlog / open are planned');
ok(['doing', 'In Progress', 'in_progress', 'review', 'blocked'].every(s => boardPhase(s) === 'progress'), 'doing / in progress / review / blocked are in progress');
ok(['done', 'Completed', 'merged'].every(s => boardPhase(s) === 'done') && boardPhase('wontfix') === 'closed' && boardPhase('weird') === null, 'done / closed / unknown');

console.log('status rules');
const shipped = { id: 'X-1', status: 'new' }, soon = { id: 'X-2', status: 'soon' };
ok(statusFor({ state: 'todo' }) === 'Planned' && statusFor({ state: 'doing' }) === 'In progress', 'card todo -> Planned, doing -> In progress');
ok(statusFor({ state: 'done' }) === 'Completed', 'card done, no switch -> Completed');
ok(statusFor({ state: 'done', switchOn: false }) === 'Ready to test', 'card done, switch default off -> Ready to test');
ok(statusFor({ state: 'done', entry: shipped, switchOn: true }) === 'Completed', 'switch default flipped on -> Completed');
ok(statusFor({ state: 'review', entry: shipped, switchOn: false }) === 'Ready to test', 'shipped in What\'s new behind an off switch while the card is in review -> Ready to test');
ok(statusFor({ state: 'todo', entry: shipped, switchOn: false }) === 'Planned', 'a card back in todo stays Planned');
ok(statusFor({ entry: soon }) === 'Planned' && statusFor({ state: 'doing', entry: soon }) === 'In progress', 'Coming soon in What\'s new -> Planned unless the card is moving');
ok(statusFor({ state: 'cancelled', entry: shipped }) === 'Closed', 'a cancelled card -> Closed');
ok(statusFor({ state: 'weird' }) === null && statusFor({}) === null, 'nothing known -> leave the post alone');
ok(nextStatus('Closed', 'In progress') === 'Closed' && nextStatus('Planned', null) === 'Planned' && nextStatus('', 'Planned') === 'Planned', 'Closed is never reopened; null keeps the status');

console.log('What\'s new');
const first = allEntries()[0];
ok(entryFor(first.id) && entryFor(first.id).id === first.id && entryFor('NOPE-0') === null, 'entryFor finds a registry entry by id');
const posts = releaseNotePosts();
ok(posts.length === RELEASES.length && new Set(posts.map(p => p.ref)).size === posts.length, 'one Release notes post per release, unique refs (' + posts.length + ')');
ok(posts[0].ref === 'release:' + RELEASES[0].id && posts[0].title.includes(RELEASES[0].date) && RELEASES[0].entries.every(e => posts[0].body.includes('(' + e.id + ')')), 'title carries the date, body lists every entry id');
const evil = releaseNotePosts([{ id: 'r', date: '2026-10-24', title: 'T', entries: [{ id: 'E-1', status: 'new', title: '<script>x</script>', summary: 'a & b < c', gap: '"q"' }] }])[0];
ok(!evil.body.includes('<script') && evil.body.includes('&lt;script&gt;') && evil.body.includes('a &amp; b &lt; c') && evil.body.includes('&quot;q&quot;'), 'entry text is escaped');

console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`);
process.exit(fails ? 1 : 0);
