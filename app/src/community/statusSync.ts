// Status from the board (COM-005, PRD 7.3 "Status from the board"): a feature request's status follows its board card and the What's new registry.
import { RELEASES, findEntry } from '../workspace/logic/whatsNew.js';

export type BoardPhase = 'planned' | 'progress' | 'done' | 'closed';
export type CommunitySyncStatus = 'Closed' | 'Ready to test' | 'Completed' | 'In progress' | 'Planned';

export interface WhatsNewEntryLike {
  id: string;
  status: string;
  title: string;
  summary: string;
  gap?: string;
}

export interface WhatsNewReleaseLike {
  id: string;
  date: string;
  title: string;
  entries: WhatsNewEntryLike[];
}

export interface StatusForInput {
  state?: string | null;
  entry?: WhatsNewEntryLike | null;
  switchOn?: boolean;
}

export interface ReleaseNotePost {
  ref: string;
  date: string;
  title: string;
  body: string;
}

const norm = (s: unknown): string => String(s || '').trim().toLowerCase().replace(/[\s_-]+/g, ' ');
const STATE = new Map<string, BoardPhase>([
  ...['open', 'todo', 'to do', 'backlog', 'new', 'planned', 'ready', 'queued', 'next'].map((s): [string, BoardPhase] => [s, 'planned']),
  ...['doing', 'in progress', 'claimed', 'wip', 'review', 'in review', 'qa', 'blocked', 'partial', 'testing'].map((s): [string, BoardPhase] => [s, 'progress']),
  ...['done', 'completed', 'complete', 'shipped', 'merged', 'landed', 'released'].map((s): [string, BoardPhase] => [s, 'done']),
  ...['closed', 'cancelled', 'canceled', 'wontfix', 'won t fix', 'dropped', 'rejected', 'duplicate'].map((s): [string, BoardPhase] => [s, 'closed']),
]);
export const boardPhase = (state: unknown): BoardPhase | null => STATE.get(norm(state)) || null;

export function statusFor({ state, entry = null, switchOn }: StatusForInput = {}): CommunitySyncStatus | null {
  const phase = boardPhase(state);
  if (phase === 'closed') return 'Closed';
  const shipped = !!entry && entry.status !== 'soon';
  if (shipped && switchOn === false && phase !== 'planned') return 'Ready to test';
  if (phase === 'done') return switchOn === false ? 'Ready to test' : 'Completed';
  if (phase === 'progress') return 'In progress';
  if (phase === 'planned') return 'Planned';
  if (entry && entry.status === 'soon') return 'Planned';
  return null;
}

export const nextStatus = <T extends string | null | undefined>(current: T, computed: CommunitySyncStatus | null | undefined): T | CommunitySyncStatus =>
  (current === 'Closed' || !computed ? current : computed);

export const entryFor = (code: string, releases: WhatsNewReleaseLike[] = RELEASES as WhatsNewReleaseLike[]): WhatsNewEntryLike | null =>
  findEntry(code, releases);

const esc = (s: unknown): string => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const WORD: Record<string, string> = { new: 'New', improved: 'Improved', soon: 'Coming soon' };
export function releaseNotePosts(releases: WhatsNewReleaseLike[] = RELEASES as WhatsNewReleaseLike[]): ReleaseNotePost[] {
  return releases.map(r => ({
    ref: 'release:' + r.id, date: r.date, title: r.title + ' (' + r.date + ')',
    body: '<ul>' + r.entries.map(e => '<li><strong>' + esc(WORD[e.status] || e.status) + ': ' + esc(e.title) + '</strong> (' + esc(e.id) + ') ' + esc(e.summary) + (e.gap ? ' <em>Still open: ' + esc(e.gap) + '</em>' : '') + '</li>').join('') + '</ul>',
  }));
}
