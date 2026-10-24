// Status from the board (COM-005, PRD 7.3 "Status from the board"): a feature request's status follows its board card and the What's
// new registry, never a hand edit. Pure; server/community.mjs runs it on POST /api/community/sync and feeds Release notes from it.
//   statusFor({ state, entry, switchOn })  the community status for a card state, its What's new entry (or null) and, when the feature
//                                           ships behind a switch, whether that switch is on by default; null = leave the post alone
//   nextStatus(current, computed)           what the post becomes: Closed is a hand decision the sync never undoes
//   releaseNotePosts(releases)              one Release notes post per What's new release: { ref, title, body (safe HTML), date }
import { RELEASES, findEntry } from '../workspace/logic/whatsNew.js';

const norm = (s) => String(s || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
const STATE = new Map([
  ...['open', 'todo', 'to do', 'backlog', 'new', 'planned', 'ready', 'queued', 'next'].map(s => [s, 'planned']),
  ...['doing', 'in progress', 'claimed', 'wip', 'review', 'in review', 'qa', 'blocked', 'partial', 'testing'].map(s => [s, 'progress']),
  ...['done', 'completed', 'complete', 'shipped', 'merged', 'landed', 'released'].map(s => [s, 'done']),
  ...['closed', 'cancelled', 'canceled', 'wontfix', 'won t fix', 'dropped', 'rejected', 'duplicate'].map(s => [s, 'closed']),
]);
export const boardPhase = (state) => STATE.get(norm(state)) || null;

export function statusFor({ state, entry = null, switchOn } = {}) {
  const phase = boardPhase(state);
  if (phase === 'closed') return 'Closed';
  const shipped = !!entry && entry.status !== 'soon';
  // shipped behind a switch whose default is still off: anyone can switch it on for themselves
  if (shipped && switchOn === false && phase !== 'planned') return 'Ready to test';
  if (phase === 'done') return switchOn === false ? 'Ready to test' : 'Completed';
  if (phase === 'progress') return 'In progress';
  if (phase === 'planned') return 'Planned';
  if (entry && entry.status === 'soon') return 'Planned';
  return null;
}

export const nextStatus = (current, computed) => (current === 'Closed' || !computed ? current : computed);

export const entryFor = (code, releases = RELEASES) => findEntry(code, releases);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const WORD = { new: 'New', improved: 'Improved', soon: 'Coming soon' };
export function releaseNotePosts(releases = RELEASES) {
  return releases.map(r => ({
    ref: 'release:' + r.id, date: r.date, title: r.title + ' (' + r.date + ')',
    body: '<ul>' + r.entries.map(e => '<li><strong>' + esc(WORD[e.status] || e.status) + ': ' + esc(e.title) + '</strong> (' + esc(e.id) + ') ' + esc(e.summary) + (e.gap ? ' <em>Still open: ' + esc(e.gap) + '</em>' : '') + '</li>').join('') + '</ul>',
  }));
}
