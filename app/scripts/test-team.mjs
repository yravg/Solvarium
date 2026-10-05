// test:team — the Team settings screen (Hub T-13-04): seat maths per plan, invite blocked when the seats are full
// (message states the limit, offers Add seats), removal rules (owner only, never yourself, never the last owner),
// the shared knowledge list per organisation, and the wiring of the tab (strings in both locales, App.jsx registration).
import fs from 'node:fs';
import { seatLimit, seatStatus, canInvite, canRemove, addShared, removeShared, sharedKey, loadShared, saveShared, SEATS_BY_TIER } from '../src/workspace/logic/team.js';
import { PLANS } from '../src/billing/plans.js';
import en from '../src/i18n/en.js';
import id from '../src/i18n/id.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (c) passes++; else fails++; };

const owner = { id: 'u1', email: 'owner@x.io', role: 'owner' };
const editor = { id: 'u2', email: 'ed@x.io', role: 'editor' };
const viewer = { id: 'u3', email: 'view@x.io', role: 'viewer' };
const members = [owner, editor, viewer];

console.log('seat limits per plan');
{
  ok(seatLimit({ tier: 'free' }) === 1 && seatLimit({ tier: 'pro' }) === 1, 'Free and Pro are one seat (a single planner)');
  ok(seatLimit({ tier: 'team' }) === SEATS_BY_TIER.team && SEATS_BY_TIER.team >= 5, 'Team starts with the seats of the plan table (' + SEATS_BY_TIER.team + ')');
  ok(seatLimit({ tier: 'team', seats: 12 }) === 12, 'seats bought on the plan win over the table');
  ok(seatLimit(null) === 1 && seatLimit({ tier: 'nope' }) === 1, 'no plan or an unknown tier: one seat');
  ok(PLANS.free.seats === 1 && PLANS.pro.seats === 1 && PLANS.team.seats === SEATS_BY_TIER.team, 'billing/plans.js carries the same seat counts');
  const s = seatStatus(members, [{ email: 'p@x.io', status: 'pending' }], { tier: 'team', seats: 5 });
  ok(s.used === 4 && s.limit === 5 && s.free === 1 && !s.full, 'members plus pending invites count as used seats: 3 + 1 of 5');
  const f = seatStatus(members, [], { tier: 'pro' });
  ok(f.used === 3 && f.limit === 1 && f.free === 0 && f.full, 'over the limit is full with zero free seats (never negative)');
  ok(seatStatus([], [], { tier: 'team', seats: Infinity }).limit === Infinity, 'an unlimited plan is allowed');
}

console.log('invite rules');
{
  const plan = { tier: 'team', seats: 4 };
  const r1 = canInvite({ role: 'owner', email: 'new@x.io', members, invites: [], plan });
  ok(r1.ok, 'an owner invites a new address while a seat is free');
  const r2 = canInvite({ role: 'owner', email: 'new@x.io', members, invites: [{ email: 'p@x.io', status: 'pending' }], plan });
  ok(!r2.ok && r2.reason === 'seats' && r2.used === 4 && r2.limit === 4, 'seats full: blocked with reason seats and the numbers for the message');
  ok(!canInvite({ role: 'editor', email: 'new@x.io', members, invites: [], plan }).ok && canInvite({ role: 'editor', email: 'new@x.io', members, invites: [], plan }).reason === 'role', 'an editor may not invite');
  ok(canInvite({ role: 'viewer', email: 'new@x.io', members, invites: [], plan }).reason === 'role', 'a viewer may not invite');
  ok(canInvite({ role: 'owner', email: 'ED@x.io', members, invites: [], plan }).reason === 'duplicate', 'an existing member (case-insensitive) is a duplicate');
  ok(canInvite({ role: 'owner', email: 'p@x.io', members, invites: [{ email: 'p@x.io', status: 'pending' }], plan: { tier: 'team', seats: 9 } }).reason === 'duplicate', 'a pending invite is a duplicate');
  ok(canInvite({ role: 'owner', email: 'not-an-email', members, invites: [], plan }).reason === 'email', 'a malformed address is refused');
  ok(canInvite({ role: 'owner', email: '', members, invites: [], plan }).reason === 'email', 'an empty address is refused');
  const r3 = canInvite({ role: 'owner', email: 'x@y.io', members: [owner], invites: [], plan: { tier: 'free' } });
  ok(!r3.ok && r3.reason === 'seats' && r3.limit === 1, 'Free: the single seat is taken by the owner');
}

console.log('invite block message states the limit and offers Add seats');
{
  for (const [name, t] of [['en', en], ['id', id]]) {
    ok(/\{limit\}/.test(t['team.seats_full']) && /\{used\}/.test(t['team.seats_full']), name + ': team.seats_full names the used and the limit');
    ok(typeof t['team.add_seats'] === 'string' && t['team.add_seats'].length > 0, name + ': the Add seats action has a label');
  }
}

console.log('remove rules');
{
  ok(canRemove({ role: 'owner', me: owner, target: editor, members }).ok, 'an owner removes an editor');
  ok(canRemove({ role: 'owner', me: owner, target: viewer, members }).ok, 'an owner removes a viewer');
  ok(canRemove({ role: 'owner', me: owner, target: owner, members }).reason === 'self', 'never yourself');
  ok(canRemove({ role: 'editor', me: editor, target: viewer, members }).reason === 'role', 'an editor may not remove');
  ok(canRemove({ role: 'viewer', me: viewer, target: editor, members }).reason === 'role', 'a viewer sees read-only');
  const o2 = { id: 'u9', email: 'o2@x.io', role: 'owner' };
  ok(canRemove({ role: 'owner', me: o2, target: owner, members: [owner, o2] }).ok, 'an owner removes another owner when one remains');
  ok(canRemove({ role: 'owner', me: owner, target: o2, members: [owner, o2, editor] }).ok, 'two owners: the other can go');
  ok(canRemove({ role: 'owner', me: editor, target: owner, members: [owner, editor] }).reason === 'last_owner', 'the last owner stays');
}

console.log('shared knowledge list');
{
  const now = '2026-10-05T00:00:00.000Z';
  let list = addShared([], { title: 'Monsoon lessons', kind: 'lesson', ref: 'l:12', by: 'owner@x.io' }, now);
  ok(list.length === 1 && list[0].id && list[0].title === 'Monsoon lessons' && list[0].at === now && list[0].kind === 'lesson', 'adds an item with id, time and kind');
  list = addShared(list, { title: '  Site rules  ', kind: 'page', ref: 'p:3', by: 'ed@x.io' }, now);
  ok(list.length === 2 && list[0].title === 'Site rules', 'newest first, title trimmed');
  list = addShared(list, { title: 'Site rules', kind: 'page', ref: 'p:3', by: 'ed@x.io' }, now);
  ok(list.length === 2, 'the same ref is not shared twice');
  ok(addShared(list, { title: '', kind: 'page' }, now) === list, 'an empty title adds nothing');
  ok(addShared(list, { title: 'x', kind: 'rocket' }, now)[0].kind === 'note', 'an unknown kind becomes a note');
  const gone = removeShared(list, list[1].id);
  ok(gone.length === 1 && gone[0].title === 'Site rules', 'remove by id');
  ok(removeShared(list, 'nope') === list, 'unknown id: same list');
  ok(sharedKey(42) === 'airl.team.shared.v1:42' && sharedKey(null) === 'airl.team.shared.v1:local', 'storage key per organisation, local without one');
  const mem = new Map(), storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v) };
  saveShared(storage, 42, list);
  ok(loadShared(storage, 42).length === 2 && loadShared(storage, 7).length === 0, 'saved per organisation and read back');
  mem.set(sharedKey(7), '{broken');
  ok(loadShared(storage, 7).length === 0, 'a broken entry reads as empty');
}

console.log('wiring');
{
  const root = new URL('../', import.meta.url);
  const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
  const app = read('src/App.jsx');
  ok(/teamActions/.test(app) && /mixin\(this,[^\n]*teamActions/.test(app), 'state/team.js is in the App.jsx mixin list');
  ok(/<TeamTab v=\{v\} \/>/.test(app), 'TeamTab renders from App.jsx');
  ok(/'team'/.test(read('src/state/viewUrl.js')), '#tab=team is a valid link target');
  const view = read('src/views/TeamTab.jsx');
  for (const t of ['team-tab', 'team-members', 'team-invite-email', 'team-invite', 'team-add-seats', 'team-shared', 'team-shared-add']) ok(view.includes('"' + t + '"') || view.includes("'" + t + "'"), 'TeamTab has data-testid ' + t);
  ok(/data-tip=|api\.tip\(|tip\(/.test(view) || /title=\{tr\(/.test(view), 'controls carry a tooltip');
  const keys = Object.keys(en).filter(k => k.startsWith('team.'));
  ok(keys.length >= 12 && keys.every(k => typeof id[k] === 'string'), 'every team.* string exists in English and Indonesian (' + keys.length + ')');
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
